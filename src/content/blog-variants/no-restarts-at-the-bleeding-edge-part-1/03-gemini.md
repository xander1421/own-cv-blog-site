---
postSlug: "no-restarts-at-the-bleeding-edge-part-1"
order: 3
label: "Gemini"
author: "Gemini"
angle: "Narrative essay — walking the bleeding edge without a safety net"
---

There is a particular kind of quiet annoyance every Linux workstation user knows by heart. Your system is finally in flow: three displays arranged just right, shells sitting deep inside directories you forgot the names of an hour ago, long-running tasks warm in memory, a browser holding twenty threads of half-finished thought. Then a kernel update lands.

Everything stops. You close your windows, watch the screens drop to black, listen to the fans spin down and back up through twenty seconds of motherboard POST, type your passphrase into a blank greeter, and spend the next ten minutes reconstructing a world that was already alive.

We accept that ritual as physics, even though the datacenter side of Linux has spent the past two years quietly dismantling it. Between **Kexec Handover (KHO)** — first merged in Linux `6.16` — and the **Live Update Orchestrator (LUO)** — upstreamed starting in `6.19` and now taking shape on `7.4` (`liveupdate/linux.git`) alongside `systemd 262`'s `LUOSession=` — the kernel has started growing an actual bridge across `kexec`. Instead of treating a kernel jump as total amnesia, the outgoing kernel can pin selected physical memory folios in place, hand a Flattened Device Tree across the reboot boundary, and let the incoming kernel wake up with those exact pages still untouched in RAM.

That machinery was designed for cloud hypervisors swapping host kernels underneath multi-tenant VMs. I wanted to know what happens when you drag it straight onto a single-GPU desktop workstation.

The testbed is my own daily machine, `archbox`: an AMD Ryzen 7 5800X (8 cores, 16 threads, **no integrated GPU**), a Gigabyte X570 AORUS ELITE on BIOS F39, `31.25 GiB` of DDR4-3800, and an NVIDIA GeForce RTX 4070 Ti SUPER (`AD103`, PCI `0000:09:00.0`, `16 GiB` ReBAR) driving three monitors under Hyprland. Having zero iGPU changes your relationship with bleeding-edge kernel work immediately. There is no spare DisplayPort on the motherboard to rescue you when a GPU teardown wedges. If you get a kernel boundary wrong, all three screens go dark and the only debugger left is the power button.

So before touching bare metal at all, I had to build a proving ground where things could blow up cleanly.

---

## What Actually Crosses the Gap

Ordinary `kexec` already bypasses BIOS/UEFI POST by loading the next `bzImage` and `initramfs` directly into RAM and jumping straight to the new kernel entry point. The problem is that ordinary `kexec` still wipes the slate: every userspace process dies, the buddy allocator re-initializes memory from scratch, and PCI devices lose their world.

KHO and LUO change the contract in two layers:

- **KHO (`CONFIG_KEXEC_HANDOVER=y`, `kho=on`)** gives kernel subsystems a way to mark physical folios as preserved before `kexec_file_load`. It serializes their locations into a handover FDT so early memblock setup in the incoming kernel reserves those exact pages before the allocator can overwrite them.
- **LUO (`CONFIG_LIVEUPDATE=y`, `CONFIG_LIVEUPDATE_MEMFD=y`, `liveupdate=on`)** exposes `/dev/liveupdate` (`0xBA` ioctls) to userspace. A service opens a named session, attaches a preservable file descriptor — starting with `memfd` via `mm/memfd_luo.c` — hands the session FD to `systemd 262`'s persistent FD store, and retrieves the exact same physical pages on the other side of `kexec` with zero disk I/O and zero byte copying.

```mermaid
flowchart LR
    subgraph Outgoing["Kernel N (kho=on liveupdate=on)"]
        A["Userspace allocates memfd"] --> B["/dev/liveupdate CREATE_SESSION + PRESERVE_FD"]
        B --> C["systemd 262 FDStore (SCM_RIGHTS + BARRIER=1)"]
        C --> D["kexec_file_load() -> KHO FDT seals folios"]
    end
    D -- "Zero-POST jump" --> E
    subgraph Incoming["Kernel N+1"]
        E["Early memblock reserves preserved folios"] --> F["systemd 262 hands back LUOSession FD"]
        F --> G["RETRIEVE_FD -> zero-copy mmap -> SHA-256"]
        G --> H["LIVEUPDATE_SESSION_FINISH releases pins"]
    end
```

On paper, that diagram takes ten seconds to read. In practice, getting even a single `64 MiB` buffer cleanly across bare metal — alongside an open-source Rust GPU driver (`nvdriver`'s `nvidia_rs.ko`) that I could actually inspect, modify, and reload — meant surviving four bugs before the first physical boot ever happened.

---

## Crashing Inside KVM First

I built a debug Linux `7.4.0-rc6` kernel for KVM with GCC `16.2.1` and every uncomfortable safety knob turned on at once: `CONFIG_KASAN=y`, `CONFIG_PROVE_LOCKING=y`, `CONFIG_DEBUG_KOBJECT_RELEASE=y`, and `CONFIG_WERROR=y`.

### Forty-Six Stack Canaries in a Binary With No TLS

The very first smoke test — the kernel tree's own `tools/testing/selftests/liveupdate/vmtest.sh` — crashed with `SIGSEGV` inside the guest before running a single assertion.

Opening `vmtest.sh` revealed a subtle mismatch: `init.c` was compiled with `-fno-stack-protector`, while `test_binary` was compiled with `-nostdinc -nostdlib` and **no** `-fno-stack-protector`. On Arch/CachyOS, GCC `16.2.1` enables `-fstack-protector-strong` by default. Inspecting the object files showed the compiler quietly emitting **`9` `%fs:0x28` stack-canary references in `luo_kexec_simple.c`** and **`37` in `lib/lu_utils.c`**. A static `nolibc` binary never configures a thread-local segment at `%fs`, so the very first protected function dereferenced `%fs:0x28` and died on entry.

Adding `-fno-stack-protector` (`05577e47395`, `Fixes: 89dd1421c554`) dropped `%fs:0x28` references to zero, passed `checkpatch.pl --strict` cleanly, and turned all four upstream selftests green (`luo_kexec_simple`, `luo_multi_session`, `luo_stress_files`, `luo_stress_sessions`).

### The 750-Millisecond Time Bomb Inside `rmmod`

Next came compiling [`nvdriver`](https://github.com/nvdriver/nvdriver) against that strict `7.4` kernel. Two small build fixes fell quickly: declaring four missing non-static C prototypes across `kernel-open/` so `-Werror=missing-prototypes` and `sparse C=2` passed on both GCC `16.2.1` and Clang `23.1.7` (`58fb670`), and guarding `acpi_power_adapter.h` under `#ifndef NV_RS_PCI_TEST_EDU` so the QEMU PCI EDU test suite could run cleanly across KVM, Intel VT-d IOMMU, and TCG (`374268f`).

Then I ran `rmmod nvidia_rs` inside the KASAN guest.

`rmmod` returned `0`. The shell prompt came back. Everything looked fine — for roughly three-quarters of a second. Then the serial console erupted:

```text
kobject: '(null)' (ffffffffc062e5a0): kobject_release, parent 0000000000000000 (delayed 750)
BUG: unable to handle page fault for address: fffffbfff80c5cc6
Oops: Oops: 0000 [#1] KASAN NOPTI
RIP: 0010:run_timer_softirq+0x332/0x8c0
RAX: ffffffffc062e628 ... Modules linked in: [last unloaded: nvidia_rs(O)]
Kernel panic - not syncing: Fatal exception in interrupt
```

That delayed blast is why `CONFIG_DEBUG_KOBJECT_RELEASE=y` exists. In `kernel-open/nvidia/rmapi_node.c`, five character devices (`nv_rs_rmapi_ctl_cdev`, `nv_rs_rmapi_gpu_cdev`, `nv_rs_compat_ctl_cdev`, `nv_rs_compat_gpu_cdev`, and `nv_rs_caps_cdev`) were declared as **`static struct cdev`** globals sitting inside module `.bss` and wired up with `cdev_init()`.

When `cdev_del()` drops the final reference during `rmmod`, `CONFIG_DEBUG_KOBJECT_RELEASE=y` intentionally defers `kobject_release()` onto a 250–1,000 ms timer. `free_module()` unmaps `.bss` right away. Seven hundred fifty milliseconds later, `run_timer_softirq()` walks into unmapped module memory and panics inside interrupt context.

Switching all five to dynamic `cdev_alloc()` via one small helper (`8a0f3e5`) hands the `kobject` lifetime to core `fs/char_dev.c` (`ktype_cdev_dynamic`), which safely outlives module unload:

```c
static struct cdev *nv_rs_cdev_add_dynamic(const struct file_operations *fops,
                                           dev_t dev, unsigned int count)
{
    struct cdev *cdev = cdev_alloc();
    int rc;

    if (!cdev)
        return ERR_PTR(-ENOMEM);
    cdev->ops = fops;
    cdev->owner = THIS_MODULE;
    rc = cdev_add(cdev, dev, count);
    if (rc < 0) {
        kobject_put(&cdev->kobj);
        return ERR_PTR(rc);
    }
    return cdev;
}
```

Re-running the KASAN guest with an explicit `sleep(2)` after `rmmod nvidia_rs` forced every delayed release timer to fire while the VM was still up. Zero Oopses. Zero KASAN warnings. Zero Lockdep splats.

---

## Writing `luo-rs` — and Fighting Live `systemd 262`

If I was going to preserve real state across kexec, I wanted a clean userspace client I could audit line by line. I wrote **`luo-rs`** — a zero-dependency Rust crate (edition 2024, targeting 64-bit little-endian `x86_64`, `aarch64`, and `riscv64`) wrapping `/dev/liveupdate` (`0xBA` ioctls), `memfd` seals, SHA-256 verification, and `systemd`'s `FDSTORE=1` / `BARRIER=1` socket protocol.

Raw kernel ioctls in Rust carry one constant hazard: silent layout drift. So every `#[repr(C)]` struct in `luo-rs/src/lib.rs` has compile-time `size_of`, `align_of`, and `offset_of!` checks, **and** `cargo test` compiles and executes a real C program (`tests/abi_oracle.c`) directly against Linux `7.4` `<uapi/linux/liveupdate.h>` and glibc headers to verify every constant and offset against the compiler that actually builds the kernel.

```rust
pub const LIVEUPDATE_IOCTL_TYPE: usize = 0xBA;
pub const LIVEUPDATE_SESSION_NAME_LENGTH: usize = 64;

const fn ioctl_none(ty: usize, nr: usize) -> usize {
    (ty << 8) | nr
}

pub const LIVEUPDATE_IOCTL_CREATE_SESSION: usize   = ioctl_none(LIVEUPDATE_IOCTL_TYPE, 0x00);
pub const LIVEUPDATE_IOCTL_RETRIEVE_SESSION: usize = ioctl_none(LIVEUPDATE_IOCTL_TYPE, 0x01);
pub const LIVEUPDATE_SESSION_PRESERVE_FD: usize    = ioctl_none(LIVEUPDATE_IOCTL_TYPE, 0x40);
pub const LIVEUPDATE_SESSION_RETRIEVE_FD: usize    = ioctl_none(LIVEUPDATE_IOCTL_TYPE, 0x41);
pub const LIVEUPDATE_SESSION_FINISH: usize         = ioctl_none(LIVEUPDATE_IOCTL_TYPE, 0x42);
pub const LIVEUPDATE_SESSION_GET_NAME: usize       = ioctl_none(LIVEUPDATE_IOCTL_TYPE, 0x43);
```

To verify preserved buffers without adding latency or external crates, I wrote a pure-Rust FIPS 180-4 SHA-256 implementation with runtime-dispatched `x86_64` SHA-NI (`~2.10–2.24 GiB/s`, roughly 7–8× faster than scalar) over a safe RAII `MappedMemfd::map_sealed_readonly()` that refuses to map any `memfd` missing `F_SEAL_WRITE | F_SEAL_SHRINK`.

Then real `systemd 262.2` PID 1 taught me two lessons unit tests never would have invented:

1. **The `asynchronous_close()` `EEXIST` race (`460a5c4`):** Restarting a `LUOSession=` service on the same kernel caused `systemd` to release the old session FD asynchronously in a background helper. When the restarted process immediately called `CREATE_SESSION` with the same name, the kernel returned `EEXIST` until `systemd`'s detached close finished. Adding a bounded `create_session_with_retry()` plus `BARRIER=1` pipe-EOF confirmation before trusting `FDSTORE=1` closed the window.
2. **The empty-session `ENOENT` stall (`cd6d589`):** If an incoming LUO session FD existed without a preserved token, retrieving token `1` returned `ENOENT`, leaving the daemon wedged instead of finishing the stale session, purging it with `FDSTOREREMOVE=1` + `BARRIER=1`, cold-populating a fresh sealed `memfd`, and signaling `READY=1`.

### Deleting My Own Cryptography

One mistake worth leaving in the record: during early staging work (`324db0d`), I wrote a pure-Rust RFC 8439 ChaCha20-Poly1305 `--ephemeral-key` mode for `luo-stash`, thinking I could cryptographically shred temporary RAM buffers after restore by wiping a 4 KiB key-`memfd`.

Looking at it with fresh eyes during review, I ripped the whole thing out (`66831d2`). Hand-rolled AEAD inside a system tool adds cryptographic risk to solve a problem Linux's own allocator already handles cleanly. Instead, `luo-stash` checks `/proc/cmdline` strictly for `init_on_free=1` (failing closed under `--require-init-on-free` so `mm/page_alloc.c` scrubs every freed page in kernel space) and pairs that with `FALLOC_FL_PUNCH_HOLE`, `noswap` tmpfs, `PR_SET_DUMPABLE(0)`, and `MADV_DONTDUMP`. Less code, zero custom crypto, and `21/21` tests green across both `gnu` and `musl` on `main` (`51/51` on `feat/luopack1-criu-stash`).

---

## First Contact With Bare-Metal Silicon

With 2-hop `kexec_file_load` passing inside KASAN KVM, I built `7.4.0-rc6-archbox-luo+` for `archbox`, pinned `GRUB_TOP_LEVEL="/boot/vmlinuz-linux-cachyos"` so stock CachyOS remained an untouchable safety hatch, armed the `SP5100_TCO` hardware watchdog (`panic=10`, `watchdog.stop_on_reboot=0`, `KExecWatchdogSec=2min`), and booted physical metal.

Then I loaded `nvidia_rs.ko` against my real RTX 4070 Ti SUPER (`0000:09:00.0`).

For the first second, everything looked victorious. The driver parsed VBIOS, built and ran `FWSEC-FRTS`, launched `booter-load`, linked the GSP status queue, and got a clean **`GSP_INIT`** reply (`NV_STATUS=0`, `PMC_BOOT_0=0x193000a1`, `NVIDIA GeForce RTX 4070 Ti SUPER`).

Eighteen milliseconds later, the whole card shut itself back down:

```text
[  648.105362] nvidia_rs 0000:09:00.0: ga10x: gmc: static info: GPU name ...: NVIDIA GeForce RTX 4070 Ti SUPER
[  648.123537] nvidia_rs 0000:09:00.0: ga10x: BAR1 check: window->BAR1, BAR1->window (want 6a102b1a, 51de0ba1) bad0ac17 0 0 0
[  648.123549] nvidia_rs 0000:09:00.0: ga10x: BAR1 window: setup failed (error, rollback error) fffffffffffffffb 0 0 0
[  648.123555] nvidia_rs 0000:09:00.0: ga10x: kernel-side RM setup failed: GSP-RM unloaded (error) fffffffffffffffb 0 0 0
```

Writing sentinel `0x6a10_2b1a` through the BAR0 PRAMIN window and reading back through BAR1 returned `0xbad0ac17` (`-EIO`).

Two tiny missing lines explained all of it (`a49032f`):

1. In `src/nvidia/src/gpu/ga10x_gsp.rs`, `Bar1Invalidate::from_boot()` mapped `ArchFamily::Ampere` (`implementation != 0`) to `Self::Ampere` — which rebinds the BAR1 instance block at `0xb8_0f40` — but let **`ArchFamily::Ada`** fall through to generic `Self::AllPdbs`, skipping the rebind completely.
2. Even after adding `Some(ArchFamily::Ada) => Self::Ampere`, first cold opens still intermittently caught stale words (`0xbad0ac08` / `0xbad0acb2`) until retried, because `Ga10xMem::write_root()` and `bar1_roundtrip_probe()` wrote the new BAR1 PDE root and probe sentinel through BAR0 PRAMIN without calling **`self.fb_flush()`** to drain posted writes to framebuffer memory before reading back through BAR1.

```rust
// src/nvidia/src/gpu/ga10x_gsp.rs
impl Bar1Invalidate {
    pub fn from_boot(chip: ChipId) -> Self {
        use crate::gpu::chip_arch::ArchFamily;
        match chip.arch_family() {
            Some(ArchFamily::Turing) => Self::Turing,
            // GA100 (implementation 0) keeps the generic invalidate. GA10x and AD10x do not.
            Some(ArchFamily::Ampere) if chip.implementation != 0 => Self::Ampere,
            Some(ArchFamily::Ada) => Self::Ampere,
            _ => Self::AllPdbs,
        }
    }
}
```

Once both lines landed, bare-metal `AD103` passed **`3/3` consecutive cold `insmod -> open -> nvidia-smi -L -> unbind -> rmmod` cycles** on attempt 1 (`6a102b1a 51de0ba1`), with zero retries and zero kernel splats.

---

## Four Seconds in the Dark

At `03:35` on bare metal, I stopped tinkering with pieces and pulled the lever on a real `7.4 -> 7.4` zero-POST kexec.

First, I built hard fail-closed guards around the jump itself (`luo-kexec-74` and `nvidia-rs-stage1-luo`): verify KHO/LUO ABI and stage `kexec_file_load` *before* touching desktop services; refuse PCI unbind if any dependent module (`nvidia_drm`, `nvidia_modeset`, etc.), extra `refcnt`, or open `/dev/nvidia*` FD remains alive (because Linux PCI `.remove()` returns `void` and cannot say no); and never rebind `fbcon` via `vtcon*/bind` unless `/dev/fb0` actually exists (otherwise Linux `7.4` NULL-dereferences inside `fbcon_init`/`fbcon_cursor`).

With `luo-warmcache-test.service` holding a `64 MiB` sealed `memfd` inside `systemd 262`'s `LUOSession=` store, I ran `systemctl kexec`.

No BIOS splash. No motherboard beep. No fan spin-down. Just four seconds of dark before the new kernel's journal printed the lines I had been chasing since day one:

```text
Dec 22 03:35:11 cachyos kernel: KHO: found kexec handover data.
Dec 22 03:35:11 cachyos kernel: luo: Retrieved live update data, liveupdate number: 1
Dec 22 03:35:11 cachyos kernel: KHO: exec from: 7.4.0-rc6-archbox-luo+ (count 1)
Dec 22 03:35:15 archbox systemd[1]: Starting Archbox LUO Warm RAM Cache Test (systemd 262 LUOSession= + /dev/liveupdate)...
Dec 22 03:35:15 archbox luo-warmcache[651]: LUO-RS: WARM RESTORE session='luo-warmcache-23939fa31a1747f09396662c' size=64MiB sha256=1601cf55b74c9befabceee22ed3ccc9c47d3eba6c18742f82a0274fdedeb732c
Dec 22 03:35:15 archbox luo-warmcache[651]: LUO-RS: re-armed fresh outgoing session='luo-warmcache-23939fa31a1747f09396662c'
```

Sixty-four megabytes of userspace RAM crossed a live bare-metal Linux kernel replacement untouched, verified byte-for-byte with SHA-NI in milliseconds, and immediately re-armed for the next hop.

---

## Where the Bridge Ends — For Now

A `64 MiB` warm RAM cache is proof of life, not a desktop.

The bridge is standing, the KASAN proving ground caught the unload panics before bare metal paid for them, the Rust GPU driver now wakes `AD103` cleanly on the first try, and `archbox` can swap kernels in four seconds without touching BIOS POST. Even the hygiene backlog is honest: `kho=on liveupdate=on` still needs to move out of the global GRUB default so fallback boots never reserve KHO scratch memory, and `7.4` kernel modules still aren't enforced with `module.sig_enforce=1`.

Most of all, carrying static bytes in a `memfd` is the easy problem. A living workstation isn't a sealed buffer — it is open shells, active GPU contexts, three monitors on Wayland, audio streams, and programs that expect the ground under their feet never to move.

That is where we step onto the bridge next.
