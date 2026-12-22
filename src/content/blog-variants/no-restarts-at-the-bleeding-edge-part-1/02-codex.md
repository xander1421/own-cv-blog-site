---
postSlug: "no-restarts-at-the-bleeding-edge-part-1"
order: 2
label: "Codex"
author: "Codex"
angle: "Punchy systems field report — tight beats and sharp failure anatomy"
---

I can install a new Linux kernel on my workstation while compiling another one, running a development build of a GPU driver and writing this article. The one thing I can't do is start using that kernel without throwing away the desktop I was working on.

And the longer I put off rebooting, the more expensive that reboot gets.

I have three monitors on Hyprland. By the end of a working day I have terminals sitting in different Git worktrees, builds running, debuggers attached and half an investigation distributed across several workspaces. I can save every file, reopen every application and still spend a fair amount of time figuring out what the hell I was doing before the reboot.

I wanted to run the bleeding edge of Linux and keep my working session.

There was one minor hardware complication.

My daily workstation, `archbox`, runs an AMD Ryzen 7 5800X (8 cores, 16 threads) on a Gigabyte X570 AORUS ELITE (BIOS `F39`), with 31.25 GiB of DDR4-3800 and an NVIDIA GeForce RTX 4070 Ti SUPER. The 5800X has **no integrated GPU**. All three monitors hang off the same NVIDIA card.

That's also the card I wanted to bring up with an out-of-tree Rust kernel driver.

## What Linux can already carry across a reboot

Linux has had `kexec` for years. You load another kernel into memory and jump straight into it, skipping the motherboard firmware and POST entirely.

That takes care of the time I spend looking at the Gigabyte logo. It does absolutely nothing for the terminal I had open before the jump.

Two pieces of kernel infrastructure made me want to revisit this.

**Kexec HandOver (KHO)** started landing in Linux `6.16`. It gives the outgoing kernel a way to tell the incoming kernel which physical memory to preserve and where to find the data describing it.

**Live Update Orchestrator (LUO)** started landing in Linux `6.19`. It exposes `/dev/liveupdate` to userspace and lets participating kernel subsystems preserve and reconstruct supported objects across a `kexec`.

I pulled the `next` branch of `liveupdate/linux.git` and started working against Linux `7.4.0-rc6`.

Take a `memfd`, an anonymous file backed by memory. I can fill it with data, register its file descriptor with a named LUO session under a token and boot another kernel. A fresh process can retrieve the session, ask for that token and get a file descriptor back.

The old process is gone. Its file descriptor table is gone. The contents of the file are still sitting in RAM.

Now imagine that file contains something expensive to reconstruct. How much of my working environment could I put on the other side of that interface?

First I needed a machine I could afford to crash repeatedly.

## The first kernel bug was in the test itself

I built a KVM guest kernel with `CONFIG_KASAN=y`, `CONFIG_PROVE_LOCKING=y` and `CONFIG_DEBUG_KOBJECT_RELEASE=y`. I wanted memory errors, locking mistakes and bad assumptions about object lifetimes to show up while the worst possible outcome was a dead QEMU process.

Then I tried to run the kernel's own live update selftests.

The test infrastructure in `tools/testing/selftests/liveupdate/vmtest.sh` builds a tiny `nolibc` userspace. The compile line for `init.c` already passed `-fno-stack-protector`. The one building `test_binary` didn't.

On my machine, GCC `16.2.1` was perfectly happy to insert stack canary accesses into that binary.

On x86_64, look for `%fs:0x28` in the disassembly. That's where the generated code expects to find the stack canary in thread-local storage. In a normal glibc process the runtime has already set that up for you. In this little `nolibc` test environment, that assumption falls apart.

I counted the references in the generated code.

| Source | Default GCC flags | With `-fno-stack-protector` |
|---|---:|---:|
| `luo_kexec_simple.c` | 9 | 0 |
| `lib/lu_utils.c` | 37 | 0 |

The fix was one compiler flag on the second compile line (`05577e47395`).

I reran `vmtest.sh` on that commit alone. All four tests passed — `luo_kexec_simple`, `luo_multi_session`, `luo_stress_files` and `luo_stress_sessions`.

That gave me a clean baseline on the live update tree before I started adding experimental kernel exports and loading external modules into it.

## How long do you wait after `rmmod`?

The Rust GPU driver I was working with, [nvdriver](https://github.com/nvdriver/nvdriver), already had something particularly useful for my setup. I could exercise parts of the driver against QEMU's emulated EDU PCI device without handing my RTX 4070 Ti SUPER over to a VM.

Getting that environment running took two fixes.

With `CONFIG_WERROR=y` on the `7.4` debug kernel, four non-static C functions were missing prototypes in shared headers. Some callers carried their own local `extern` declarations. I moved the declarations into the appropriate headers, removed the duplicates and built all four kernel modules against both the GCC KASAN kernel and my Clang `7.3.9-1-cachyos` kernel (`58fb670`, PR 1).

The EDU guest build then tripped over `acpi_power_adapter.h`. `rmapi_node.c` included a header the guest build didn't even stage. Under `NV_RS_PCI_TEST_EDU`, I guarded the include and supplied a small `nv_rs_acpi_nvpcf_present()` stub returning `false` (`374268f`, PR 2).

The guest tests ran under KVM with and without a strict Intel VT-d IOMMU, and under QEMU's software emulator. Both MSI and legacy INTx interrupt paths passed.

Then I unloaded the module.

```text
BUG: unable to handle page fault for address: fffffbfff80c5cc6
```

The fault was in `run_timer_softirq+0x332/0x8c0`.

```text
Kernel panic - not syncing: Fatal exception in interrupt
```

What does a timer interrupt have to do with unloading an NVIDIA driver?

### Five character devices living in a disappearing `.bss`

In `kernel-open/nvidia/rmapi_node.c`, the driver had five `static struct cdev` globals covering its control, GPU, compatibility and capability device nodes. It initialized them with `cdev_init()`.

Each `struct cdev` embeds a `struct kobject`. Where does that `kobject` live when you declare the containing structure as a static global in a loadable kernel module?

Right inside the module's `.bss`.

Now enable `CONFIG_DEBUG_KOBJECT_RELEASE=y`. The kernel deliberately delays `kobject_release()` to catch code making assumptions about how quickly an object goes away after dropping its last reference.

Here's what happened in my guest.

1. `rmmod nvidia_rs` tore down the character devices and dropped their references.
2. The debug kernel scheduled delayed release work for the embedded kobjects.
3. `free_module()` unmapped the module's `.bss`, taking the storage for all five character devices with it.
4. The timer fired and the kernel touched memory that no longer existed.

I didn't even need another process trying to open the device. Unloading the module and leaving the guest alive was enough.

In PR 3 (`8a0f3e5`) I switched all five devices over to `cdev_alloc()` through a shared `nv_rs_cdev_add_dynamic()` helper. The character devices now have their own allocations, and the kernel can release them when their reference counts and delayed release work allow it.

The most important change to my test harness was considerably shorter.

```c
sleep(2);
```

I put it **after** `rmmod nvidia_rs`. The delayed release timers fire between 250 and 1,000 ms later. Powering off the guest immediately after a successful unload could give me a passing test with a kernel panic already scheduled.

With the fix and the full two-second wait, I got zero Oopses, KASAN reports, Lockdep complaints or panics.

I kept that wait for the physical machine.

## Giving systemd a file descriptor to hold onto

I wrote `luo-rs`, a zero-dependency Rust interface to `/dev/liveupdate` and systemd's file descriptor handoff machinery.

The kernel interface is small enough to fit the interesting part of it on one screen. The device has two ioctls for creating and retrieving sessions. The resulting session descriptor has four more.

```rust
pub const LIVEUPDATE_SESSION_PRESERVE_FD: usize = ioctl_none(LIVEUPDATE_IOCTL_TYPE, 0x40);
pub const LIVEUPDATE_SESSION_RETRIEVE_FD: usize = ioctl_none(LIVEUPDATE_IOCTL_TYPE, 0x41);
pub const LIVEUPDATE_SESSION_FINISH: usize = ioctl_none(LIVEUPDATE_IOCTL_TYPE, 0x42);
pub const LIVEUPDATE_SESSION_GET_NAME: usize = ioctl_none(LIVEUPDATE_IOCTL_TYPE, 0x43);
```

`LIVEUPDATE_IOCTL_TYPE` is `0xBA`. I checked the Rust structure sizes, alignments and field offsets against a small C program compiled with the actual Linux UAPI and libc headers. Getting two Rust functions to agree on an incorrectly declared C structure makes for a surprisingly useless unit test.

For the first workload I wrote `luo-warmcache`. It fills a 64 MiB `memfd` with a deterministic pattern derived from each byte's offset and computes its SHA-256. On retrieval it checks the file length, regenerates the expected contents, compares every byte and hashes the data it actually read.

That last detail matters. A daemon that silently falls back to populating an empty cache can print exactly the same SHA-256 on every boot.

I wanted to see which branch executed.

### Restarting the daemon broke it before I even changed kernels

With systemd `262.2` running as PID 1, I could use `LUOSession=` in the service unit and pick up the inherited session descriptor through `LISTEN_FDS`.

On a warm start the daemon retrieves the `memfd`, verifies it, finishes the incoming session and asks systemd to remove the old descriptor from its store. It then creates a fresh outgoing session under the same kernel name, preserves the recovered `memfd` again and sends the session descriptor back to PID 1 with `FDSTORE=1`.

What happens if I run `systemctl restart` on the same kernel?

Occasionally, `EEXIST`.

Systemd can detach the old descriptor and close it asynchronously. By the time my daemon tried to reuse the session name, PID 1 had processed the removal request while the kernel still had the old session alive.

I used `BARRIER=1` to synchronize notification processing and added a bounded retry in `create_session_with_retry()` for the asynchronous close.

Inside KVM I ran two consecutive real `kexec_file_load` jumps. The same 64 MiB survived byte-for-byte across three kernels, along with a test PCIe device. The external PCI handler needed a local experimental `EXPORT_SYMBOL_GPL` patch. The `memfd` path already worked on the live update tree without it.

### Some Rust code I was happy to delete

I also wrote a hand-rolled ChaCha20-Poly1305 implementation for `luo-rs`.

Then I deleted it (`66831d2`).

I'd started thinking about what happens to sensitive data once you've finished restoring it. I ended up with my own authenticated encryption implementation, an ephemeral key to carry across the kernel transition and another set of buffers whose lifetime I needed to account for.

For the narrower problem of scrubbing freed RAM, Linux already has `init_on_free=1`. I added a `--require-init-on-free` guard to `luo-stash`, with hole punching for releasing consumed pages, `noswap` tmpfs and controls to keep the data out of core dumps.

That leaves the live data in plaintext. Anyone with access to those pages while they're in use can still read them. The guarantee I wanted here concerns what happens **after I free them**.

## `No devices were found`

Back on `archbox`, I booted `7.4.0-rc6-archbox-luo+` into `multi-user.target`, loaded `nvidia_rs.ko` without targeting the GPU, unloaded it and waited two seconds.

Clean.

I bound the driver to `0000:09:00.0` — an AD103 (`10de:2705`, `PMC_BOOT_0=0x193000a1`) with a 16 GiB Resizable BAR. `/dev/nvidiactl` and `/dev/nvidia0` appeared.

`nvidia-smi` had a different opinion.

```text
No devices were found
```

Scrolling back through `dmesg`, the GPU System Processor had answered `GSP_INIT` with `NV_STATUS=0`. The firmware had even returned the full marketing name of my card, `NVIDIA GeForce RTX 4070 Ti SUPER`.

A few lines later came the failure.

```text
ga10x: BAR1 check: window->BAR1, BAR1->window (want 6a102b1a, 51de0ba1) bad0ac17 0 0 0
```

The driver writes a known value through one window into video memory and reads it through the other, then reverses the direction. Through BAR1 I got `0xbad0ac17`. In the opposite direction I got zero. Setup returned `-EIO` and unloaded GSP-RM.

I checked how NVIDIA's `620.85.02` driver selects the BAR1 instance block binding and TLB invalidation routines for Ada. The HAL tables for AD102 through AD107 pointed me straight back to the path the Rust driver already had for Ampere.

In `Bar1Invalidate::from_boot()` I added the missing match arm.

```rust
Some(ArchFamily::Ada) => Self::Ampere,
```

Hopper stayed on `AllPdbs`.

That got me a working retry. A cold first open could still return `0xbad0ac08` or `0xbad0acb2`.

The page table writes through PRAMIN were posted. I needed to drain them before rebinding BAR1 and before reading back through the other window. In `Ga10xMem::write_root()` and `Ga10xMem::bar1_roundtrip_probe()` I added:

```rust
let _ = self.fb_flush();
```

I ran three complete cold cycles of `insmod`, first open, `nvidia-smi -L`, PCI unbind and `rmmod`.

**3/3 passed on the first attempt** with PR 4 (`a49032f`).

```text
ga10x: BAR1 check: window->BAR1, BAR1->window (want 6a102b1a, 51de0ba1) 6a102b1a 51de0ba1 0 0
```

The full 16 GiB 1:1 BAR1 mapping came up on the only GPU in my workstation.

## Four seconds on bare metal

For the first physical kernel handover I kept Hyprland out of it. I wanted one answer from the machine. Could I get the exact contents of a userspace memory file back after replacing the kernel underneath it?

I armed `luo-warmcache`, loaded another copy of `7.4.0-rc6-archbox-luo+` with `kho=on liveupdate=on` and pulled the trigger.

```sh
systemctl kexec
```

No POST.

At `03:35:11` on December 22, the incoming kernel logged:

```text
KHO: found kexec handover data.
luo: Retrieved live update data, liveupdate number: 1
KHO: exec from: 7.4.0-rc6-archbox-luo+ (count 1)
```

At `03:35:15`, systemd started my service.

```text
LUO-RS: WARM RESTORE session='luo-warmcache-23939fa31a1747f09396662c' size=64MiB sha256=1601cf55b74c9befabceee22ed3ccc9c47d3eba6c18742f82a0274fdedeb732c
LUO-RS: re-armed fresh outgoing session='luo-warmcache-23939fa31a1747f09396662c'
```

**Four seconds from the incoming kernel's first boot messages to 64 MiB of warm RAM verified byte-for-byte and armed again.** Same SHA-256. Different kernel instance.

I used the same kernel build on both sides deliberately. Changing versions would have introduced another variable into the first bare-metal test.

There was one fairly obvious problem with my definition of success, though.

I had written both ends of `luo-warmcache`. I knew exactly which bytes mattered, where to find them and how to verify them. I could kill the entire process and reconstruct everything I cared about from a single file descriptor.

Look at a terminal window on my desktop. There's a program running inside it, a shell, a terminal emulator, a compositor and a GPU displaying the result. Each of them owns a different piece of what I think of as *one window*.

I wanted to leave that window open, replace the kernel, come back and type the next character.

What, exactly, would I have to carry across?
