---
title: "No Restarts at the Bleeding Edge Part 1"
date: "2026-12-23"
description: "Building a zero-close bare-metal Linux 7.4 KHO/LUO stack on Ryzen 5800X + RTX 4070 Ti SUPER: luo-rs, KVM KASAN bugs, AD103 BAR1 rebind, and first zero-POST kexec."
tags: ["Linux", "Kernel", "Live Update", "Rust", "NVIDIA", "kexec", "KASAN", "Systems"]
image: "./bleeding-edge-01.webp"
faqs:
  - q: "What are Linux KHO (Kexec Handover) and LUO (Live Update Orchestrator)?"
    a: "Kexec Handover (CONFIG_KEXEC_HANDOVER, kho=on) lets an outgoing Linux kernel serialize a Flattened Device Tree of preserved physical memory folios so the incoming kexec kernel marks them reserved at early boot instead of wiping them. Live Update Orchestrator (CONFIG_LIVEUPDATE, liveupdate=on) layers session management and typed file-descriptor handlers (starting with memfd via CONFIG_LIVEUPDATE_MEMFD) on top of KHO through /dev/liveupdate (0xBA ioctls)."
  - q: "Why does ordinary kexec still destroy open applications and RAM state?"
    a: "Standard kexec skips motherboard BIOS/UEFI POST, which saves firmware boot time, but the incoming kernel still re-initializes memory allocators, kills every userspace process, drops page cache and anonymous RAM, and resets PCI devices. Without KHO/LUO, nothing in RAM survives the jump unless serialized to disk and re-parsed from scratch."
  - q: "Why did nvdriver panic on rmmod nvidia_rs under CONFIG_KASAN=y and CONFIG_DEBUG_KOBJECT_RELEASE=y?"
    a: "kernel-open/nvidia/rmapi_node.c embedded five static struct cdev globals in module .bss and initialized them with cdev_init(). Under CONFIG_DEBUG_KOBJECT_RELEASE=y, cdev_del() schedules kobject_release() on a delayed timer 250-1000 ms later. By the time run_timer_softirq() executes, free_module() has already unmapped module .bss, causing an immediate fatal page fault. Switching all five to dynamic cdev_alloc() moves the kobject lifetime into core fs/char_dev.c."
  - q: "Why did open-Rust nvidia_rs fail the BAR1 check (0xbad0ac17) on an RTX 4070 Ti SUPER (AD103)?"
    a: "In src/nvidia/src/gpu/ga10x_gsp.rs, Bar1Invalidate::from_boot() only mapped GA10x (Ampere with implementation != 0) to the Ampere BAR1 instance-block rebind and per-PDB invalidation path, leaving ArchFamily::Ada on generic AllPdbs. In addition, write_root() and bar1_roundtrip_probe() in ga10x_mem.rs did not call fb_flush() to drain posted PRAMIN writes to FB before readback. Adding ArchFamily::Ada => Self::Ampere and fb_flush() took bare-metal AD103 cold opens from -EIO to 3/3 attempt-1 passes."
  - q: "Why did luo-rs remove its hand-rolled ChaCha20-Poly1305 encryption for preserved RAM?"
    a: "Keeping custom cryptography inside a system utility introduces unnecessary security surface when the threat model is scrubbing freed staging pages across kexec rather than encrypting data over an untrusted network. Replacing custom AEAD with Linux kernel init_on_free=1 (verified strictly against /proc/cmdline), FALLOC_FL_PUNCH_HOLE, noswap tmpfs, PR_SET_DUMPABLE(0), and MADV_DONTDUMP removed every line of homemade crypto while keeping zero-swap hygiene enforced by the kernel allocator."
---

I restart my workstation because a kernel changed. Everything else on it was fine: the editor, the terminals, the build that was halfway through, the browser tabs I was definitely going to read. All of it gets thrown away so that one piece of software can be replaced by a slightly newer copy of itself.

On most machines that's a small annoyance. On mine it happens a lot, because I run release-candidate kernels and an out-of-tree Rust GPU driver, and I like changing both.

So I started with a question. Could I replace the kernel on a real desktop without treating everything in RAM as disposable?

## One GPU, no spare

The machine is called `archbox`. It has a Ryzen 7 5800X on a Gigabyte X570 AORUS ELITE, 31.25 GiB of usable DDR4-3800 and an RTX 4070 Ti SUPER driving three monitors under Hyprland. It's the computer I work on.

The 5800X has no integrated graphics. If the NVIDIA driver fails to bring up the card, there's no second output to fall back to. The machine may be perfectly healthy behind three black screens, and I get to work that out without seeing anything.

The driver in question is `nvidia_rs`, from the `nvdriver` project. It's a kernel module that boots the card's GSP firmware, builds page tables and maps video memory. A mistake in that code doesn't give you a stack trace in a terminal. It can take the terminal with it.

The kernel side was just as fresh. Linux has had `kexec` for years: load a new kernel, jump into it, skip the firmware. The new kernel normally treats the old one's memory as free space, though. Two newer pieces change that:

- **Kexec Handover (KHO)**, which started landing in 6.16, lets the old kernel tell the new one which pages to leave alone.
- **The Live Update Orchestrator (LUO)**, which started in 6.19, puts an interface on top. Userspace opens `/dev/liveupdate`, creates a named session and puts file descriptors in it. After the jump, it asks for them back by name.

I was running 7.4-rc6 from the `liveupdate/linux.git` tree. The first supported thing you can put in a session is a `memfd`, which is a file that lives only in RAM.

```mermaid
flowchart LR
    A["Service fills a memfd"] --> B["LUO session on /dev/liveupdate"]
    B --> C["KHO records the pages to keep"]
    C --> D["kexec: no firmware POST"]
    D --> E["New kernel finds the handover data"]
    E --> F["Service retrieves the same memfd"]
```

That's a small diagram for something with so many ways to go wrong. I wanted to meet as many of them as possible somewhere other than my desk.

## Building a place to crash

Before touching the hardware, I built a KVM lab with a deliberately unpleasant kernel. KASAN catches bad memory accesses. `CONFIG_PROVE_LOCKING` complains about lock ordering before it becomes a deadlock. `CONFIG_DEBUG_KOBJECT_RELEASE` delays the release of kernel objects, so code that assumes cleanup is immediate gets punished for it.

You wouldn't want to use that kernel for anything else. It's slow and suspicious, and that was the job.

The first thing it caught wasn't even a kernel bug.

### The test that crashed before testing anything

LUO ships with selftests that boot a VM, preserve some state, kexec and check the result. On my toolchain, the test binary died with a SIGSEGV as soon as it entered a protected function.

The binary is built against `nolibc`, a tiny libc replacement for kernel tests. Arch and CachyOS build GCC with stack protection on by default, so the compiler was adding canary checks that read from `%fs:0x28`. That address belongs to thread-local storage, and the `nolibc` binary had never set any up.

There were nine of those reads in `luo_kexec_simple.c` and 37 in `lib/lu_utils.c`. The script already passed the right flag when compiling `init.c`. It just didn't pass it for the test itself. The fix, commit `05577e47395`, is one line:

```diff
 "$CROSS_COMPILE"gcc -static -O2 -nostdinc -nostdlib \
+	-fno-stack-protector \
```

After that, all four tests passed. I tested it on x86_64 with GCC, and not on arm64, riscv64 or Clang.

It's a tiny patch, but I was glad to find it first. If I'd skipped the selftests and gone straight to my own code, I'd have been debugging a new kernel feature without knowing that its own tests couldn't run on my machine.

### Getting the driver to build honestly

The first two driver fixes were housekeeping. The debug kernel builds with `CONFIG_WERROR=y`, so four C functions without shared prototypes were enough to stop the build. I moved the declarations into headers and removed the duplicate local `extern` lines. That was PR1.

PR2 fixed the driver's VM test build. One file included an ACPI power header that the test build never copied in. I guarded the include and gave the test build a small stub.

Neither of those makes a good story. They did mean that when the next failure arrived, I could trust it.

### The panic that waited for `rmmod` to finish

PR3 was the first one that made me sit up.

I loaded `nvidia_rs` in the debug VM and unloaded it again. The unload completed. Then the kernel panicked:

```text
kobject: '(null)' (ffffffffc062e5a0): kobject_release, parent 0000000000000000 (delayed 750)
BUG: unable to handle page fault for address: fffffbfff80c5cc6
Oops: Oops: 0000 [#1] KASAN NOPTI
RIP: 0010:run_timer_softirq+0x332/0x8c0
Modules linked in: [last unloaded: nvidia_rs(O)]
Kernel panic - not syncing: Fatal exception in interrupt
```

The instruction pointer is in the kernel's timer code, which had done nothing wrong. The useful clue is `last unloaded`. The module was already gone.

The driver kept five `struct cdev` objects as static globals. A `cdev` is the kernel's record of a character device, such as the one behind `/dev/nvidiactl`, and it contains a reference-counted `kobject`. Because these were static, those kobjects lived in the module's own `.bss`.

On unload, the driver dropped its last reference. `CONFIG_DEBUG_KOBJECT_RELEASE` put the actual release on a timer, here with a delay of 750. Meanwhile, `free_module()` unmapped the module's memory, including the kobject and the timer inside it. When the timer code came back to it, there was nothing there.

You can see it in the addresses. The faulting address is in KASAN's shadow memory, where each byte describes eight bytes of real memory. Work backwards and it lands at `ffffffffc062e630`, which is `0x90` bytes past the start of the kobject on the first line.

The fix was to stop keeping those objects in memory that disappears. `cdev_alloc()` puts them on the heap, and core kernel code frees them when the last reference goes away, whether or not the module is still loaded. I replaced all five and added a two-second wait after `rmmod` to the test, so that every delayed release had time to fire while the VM was still alive to complain.

It stayed quiet. The wait matters as much as the fix. A test that shuts down as soon as `rmmod` returns can pass with this bug still in place.

## A small Rust crate for a new device node

With the driver behaving in the VM, I needed something to talk to LUO. I wrote `luo-rs`, a Rust crate with no dependencies. It wraps six ioctls: create a session, retrieve one, preserve a file descriptor, retrieve it, finish and get the name.

The risk in a wrapper like this is getting a struct slightly wrong. The kernel won't know what you meant. So the crate checks sizes, alignments and field offsets at compile time, and a small C program checks the same layouts against the real kernel headers.

Then there's systemd. Version 262 understands LUO sessions, so a unit can ask for one directly:

```ini
[Service]
Type=notify
ExecStart=/usr/local/sbin/luo-warmcache systemd-daemon archbox-warmcache 64
LUOSession=archbox-warmcache
FileDescriptorStorePreserve=yes
```

`luo-warmcache` is my test daemon. It fills a 64 MiB `memfd` with a known pattern, hashes it and puts it in the session. In KVM, that memory went through two real kexecs and came out byte-for-byte identical across three kernels.

Real systemd found a problem within seconds. I started the service, stopped it and started it again:

```text
luo-warmcache[4218]: LUO-RS ERROR: File exists (os error 17)
```

systemd closes stored descriptors asynchronously. My daemon was back and asking for a session name before systemd had finished letting go of the old one. The fix was a bounded retry on `EEXIST`. Six minutes later the same restart worked.

### The encryption I deleted

This next bit happened later the same day, but it belongs with the crate.

Preserved memory raises a fair question. If I put something sensitive in it, what happens to those pages once I've finished with them? My first answer was to encrypt the contents and destroy the key afterwards. I wrote ChaCha20-Poly1305 by hand, following RFC 8439, because the crate had no dependencies and I wanted to keep it that way.

It was in the tree for about two and a half hours.

I'd taken a question about freed pages and answered it with homemade cryptography. That's a lot of code to get subtly wrong, in exactly the place where subtly wrong is worst. The kernel already has a direct answer: boot with `init_on_free=1` and it zeroes pages when they're freed.

So I deleted the cipher and added a check. With `--require-init-on-free`, the tool that packs files into a session refuses to run unless the kernel was booted with that option. It's a narrower promise than encryption, and one I can explain. The cache test below didn't use it, since a predictable byte pattern isn't much of a secret.

## Touching the real card

A VM can tell you a lot about module lifetimes. It can't tell you how an AD103 behaves.

At ten past two in the morning I booted the 7.4 kernel to a text console, with no desktop, and loaded `nvidia_rs` against the real 4070 Ti SUPER. The start was encouraging. The driver read the chip ID, `193000a1`. The GSP firmware booted, answered and gave the card's name back. Then this:

```text
BAR1 check: window->BAR1, BAR1->window (want 6a102b1a, 51de0ba1) bad0ac17 0 0 0
BAR1 window: setup failed (error, rollback error) fffffffffffffffb 0 0 0
```

BAR1 is the window through which the CPU sees video memory. With Resizable BAR on this card, it covers all 16 GiB. The driver tests it by writing a known value through one path and reading it back through the other. It wanted `6a102b1a`. It got `bad0ac17`, which is about as close as hardware gets to swearing at you.

The driver did the right thing. It refused to continue, stopped the firmware and returned an I/O error. `nvidia-smi` said `No devices were found`, and I still had a working machine.

There were two causes, stacked.

The first was a missing match arm. After changing the root of BAR1's page tables, the driver has to rebind it and invalidate the right translations. It knew how to do that for Ampere cards. Ada cards, including mine, fell through to a generic path that skipped the rebind. NVIDIA's own driver uses the same routines for both generations, so the fix was short:

```rust
Some(ArchFamily::Ampere) if chip.implementation != 0 => Self::Ampere,
Some(ArchFamily::Ada) => Self::Ampere,
_ => Self::AllPdbs,
```

That wasn't enough on its own. The first open after a cold load could still fail, with `bad0ac08` or `bad0acb2`, and then work on a retry.

A bug that goes away when you retry is very easy to live with. You add a loop, write “hardware needs time to settle” in a comment and go to bed. But the retry was hiding an ordering problem. The driver was writing through a different window into video memory, and those writes are posted: the CPU moves on before they've landed. Sometimes the card was reading the page tables before the new entry had arrived.

The answer was to call `self.fb_flush()` after writing the root, and again after writing the test value. That became PR4, along with the Ada match arm.

Then I ran it three times from cold: load the module, open the device, run `nvidia-smi -L`, unbind, unload.

```text
BAR1 check: window->BAR1, BAR1->window (want 6a102b1a, 51de0ba1) 6a102b1a 51de0ba1 0 0
```

Three out of three, each on the first attempt. I've only got the one card, so the other Ada chips are covered by unit tests and by reading NVIDIA's tables. I haven't seen them work.

## Pulling the trigger

By half past three I had a kernel that supported live update, a systemd that understood it, a daemon holding 64 MiB of RAM and a driver that could get out of the way cleanly.

That last part matters. For this first run I kept the GPU out of it. The script checked that the kernel hadn't already oopsed, unloaded any GPU modules, staged the new kernel with `kexec_file_load` and called `systemctl kexec`.

There's an odd moment after you press Enter on something like that. In a VM, a failed kexec is a closed window. Here it was the only computer on the desk, about to overwrite its own kernel on the assumption that everyone involved agreed which pages were spoken for.

It came back. The new kernel's log said this:

```text
03:35:11 kernel: KHO: found kexec handover data.
03:35:11 kernel: luo: Retrieved live update data, liveupdate number: 1
03:35:11 kernel: KHO: exec from: 7.4.0-rc6-archbox-luo+ (count 1)
```

And four seconds after its first line, this:

```text
03:35:15 luo-warmcache[651]: LUO-RS: WARM RESTORE session='luo-warmcache-23939fa31a1747f09396662c' size=64MiB sha256=1601cf55b74c9befabceee22ed3ccc9c47d3eba6c18742f82a0274fdedeb732c
```

No firmware splash, no memory training, no POST. A different kernel was running, and the 64 MiB was still there.

I made myself be careful about what that proved. The hash matches the one from before the jump, but the test pattern is deterministic. A daemon that had quietly started from scratch would print the same hash. The words that matter are `WARM RESTORE`. The daemon only takes that path when the kernel hands back the preserved `memfd`, and it then checks every byte. A fresh start prints `COLD POPULATE+ARM` instead.

The four seconds need a label too. They run from the new kernel's first log line to the verified restore. They don't include shutting down the old userspace, and I hadn't timed a normal reboot to compare against.

The kernel log had one warning in it, about an ACPI address range. The same warning shows up on an ordinary boot of that machine.

## What was missing from the picture

I looked at that log line for a while. Then I looked at the rest of the screen, which was a text console.

There was no Hyprland, because I'd booted without it. There were no windows, no terminals with work in them and nothing on the GPU, because I'd unloaded its driver first. The daemon that got its memory back wasn't even the same process. It was a new one, started by a new systemd, which had been handed an old file.

That's a real result. A block of RAM had outlived the kernel that allocated it, on the machine I use every day. It was also 64 MiB of bytes I'd made up, in the one format the kernel already knew how to carry.

My desktop isn't a `memfd`. It's processes with open sockets, half-finished system calls and pointers into a graphics card that has its own ideas about memory. Nobody had packed any of that into a tidy file and given it a name.

The console cursor was blinking. I started a normal desktop session, opened a few windows and tried to work out which of them I'd be willing to lose first.
