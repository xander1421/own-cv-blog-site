---
title: "No Restarts at the Bleeding Edge Part 1"
date: "2026-12-23"
description: "Bare-metal Linux 7.4 KHO/LUO on Ryzen 5800X + RTX 4070 Ti SUPER: 4 live sessions across kexec, 1.52x faster Rust CUDA checkpoint, VFIO 5/5, and 411 ms GSP-SR."
tags: ["Linux", "Kernel", "Live Update", "Rust", "NVIDIA", "kexec", "CRIU", "Systems"]
image: "./bleeding-edge-01.webp"
faqs:
  - q: "What are Linux KHO (Kexec Handover) and LUO (Live Update Orchestrator)?"
    a: "Kexec Handover (CONFIG_KEXEC_HANDOVER, first merged in Linux 6.16) lets an outgoing Linux kernel serialize a Flattened Device Tree of preserved physical memory folios so the incoming kexec kernel reserves them at early boot instead of wiping them. Live Update Orchestrator (CONFIG_LIVEUPDATE, starting in 6.19 and maturing on 7.4) layers named sessions and preservable file descriptors (starting with memfd) on top of KHO via /dev/liveupdate (0xBA ioctls) and systemd 262 LUOSession=."
  - q: "What survived a single zero-POST bare-metal kexec on archbox?"
    a: "Four simultaneous /dev/liveupdate sessions survived one bare-metal Linux 7.4 kexec first try: a live 512 MiB KVM Linux guest via QEMU 11.1.4 cpr-reboot + LUO memfd with 0 bytes of guest RAM copied (2 ms outgoing downtime, 54.84 ms restore), a 64 MiB AD103 CUDA VRAM process via CRIU 4.3.1 + cuda_plugin.so on open-Rust nvidia_rs, an isolated PrivatePIDs tmux + shells session (later carrying live claude and agy across kexec), and a 64 MiB systemd 262 warm RAM cache."
  - q: "How did open-Rust nvidia_rs compare to stock nvidia-open 620.85.02 on live CUDA checkpoint/restore?"
    a: "In a head-to-head CUDA-F1 benchmark on the same RTX 4070 Ti SUPER (AD103), open-Rust nvidia_rs (PR1..PR13 on Linux 7.4) completed the full 64 MiB Lock+Checkpoint+Restore+Unlock cycle in 129.5 ms median versus 197.4 ms on stock 7.3.9 + nvidia-open 620.85.02 (1.52x faster overall, 1.78x faster checkpoint). nvidia_rs was driving a live 3-monitor desktop while stock ran headless, on different kernels. At 1 GiB the overall lead narrows to 1.11x and stock restores faster. nvidia_rs scaled linearly to 2048 MiB at 10.42 GB/s freeze and 11.71 GB/s thaw with 0/0 GPU FDs/VMAs while checkpointed, and leaked 0 MiB VRAM."
  - q: "Why can't bare-metal browsers and Proton games survive bare-metal CRIU across kexec today?"
    a: "Disassembly of the installed binaries and an audit of the kernel source found multiple independent walls: libGLX_nvidia and libnvidia-glcore carry DF_STATIC_TLS (preventing dlclose), egl-wayland2's global_remove handler is a literal endbr64; ret no-op, Linux 7.4-rc6 disabled DRM_IOCTL_GEM_CHANGE_HANDLE, Zen/Chromium hold /dev/dri/renderD* in parent processes and spawn nested namespaces rejected by CRIU, and Proton adds /dev/ntsync, PR_SET_SYSCALL_USER_DISPATCH, and 32-bit modify_ldt. Moving the GPU desktop into a VFIO KVM guest (P2A-F3) passed 5/5 cycles of S3 + zero-copy QEMU cpr-reboot + PCIe FLR + CUDA."
  - q: "How fast did open-Rust nvidia_rs suspend and resume closed NVIDIA GSP firmware on AD103?"
    a: "After implementing NV2080_CTRL_CMD_INTERNAL_FBSR_INIT (0x2080_0ac2), FIFO scheduling toggle (0x2080_0ac3), suspend_gen refresh on SR_RESUME, and pin_module=false runtime IRQ reprepare (commits 88a65b3 and f414a86), M1 GSP-SR passed 6/6 falsifiers on bare-metal RTX 4070 Ti SUPER in 411.0 ms median (139 ms suspend, 281 ms resume skipping cold FWSEC-FRTS and GSP_INIT) across 5 in-place cycles and 3 real PCI PM D3hot cycles with 0 Xids, 0 IOMMU faults, 0 kernel splats, and 0 quarantines."
---

Every kernel upgrade on a Linux workstation still runs on a twenty-year-old assumption: tear everything down, drop your displays to black, sit through motherboard POST, log into an empty screen, and rebuild the state you were already in the middle of.

Meanwhile, datacenter Linux has been quietly dismantling that assumption. **Kexec Handover (KHO)** started landing in Linux `6.16`; **Live Update Orchestrator (LUO)** started in `6.19` and is maturing on `7.4` (`liveupdate/linux.git`) alongside `systemd 262`'s `LUOSession=` and `FileDescriptorStorePreserve=yes`. Together they let an outgoing kernel pin selected physical RAM folios across `kexec_file_load`, hand a Flattened Device Tree across the jump, and let the incoming kernel wake up with those exact pages still alive in RAM — zero BIOS POST, zero disk serialization.

That stack was built for cloud hypervisors swapping host kernels underneath multi-tenant VMs. I wanted to find out how far it goes on a **single bare-metal desktop workstation** — my own daily machine, `archbox`:

- **CPU / Board:** AMD Ryzen 7 5800X (8c/16t, **no integrated GPU**), Gigabyte X570 AORUS ELITE (BIOS F39), `31.25 GiB` DDR4-3800
- **GPU:** NVIDIA GeForce RTX 4070 Ti SUPER (`AD103`, PCI `0000:09:00.0`, `10de:2705`, `PMC_BOOT_0=0x193000a1`, `16 GiB` ReBAR, isolated IOMMU Group 23 with `09:00.1`)
- **Displays:** Three monitors on Hyprland — `DP-1` (`5120×1440@240Hz` 10-bit `XB30` DSC + VRR + HDR10+), `HDMI-A-1` (`4K@30`), and `DP-2` (`1080p@60`)

Having zero iGPU changes how you work. There is no spare motherboard video output to save you if a driver unload wedges. So the rule from hour one was strict: **every claim gets a pre-registered falsifier on real silicon, crashes happen inside KVM+KASAN before touching metal, and dead ends get documented honestly instead of papered over.**

This is everything we built, broke, disproved, and proved on bare-metal silicon as of December 23, 2026.

---

## All the Moving Parts (System Map)

Before zooming into individual bugs and silicon logs, here is how every piece on `archbox` fits together — what crosses a real bare-metal kexec today, what runs on one kernel or inside VFIO, where bare-metal desktops hit a wall, and where Part 1 stops.

<div class="arch-scheme" role="region" aria-label="archbox Live Update full-stack system architecture">
<div class="arch-head">
<span class="arch-title">archbox // Live Update Stack</span>
<div class="arch-legend">
<span class="arch-dot-item"><span class="arch-dot arch-dot--teal"></span>Kexec proven</span>
<span class="arch-dot-item"><span class="arch-dot arch-dot--sand"></span>Same-kernel / VFIO</span>
<span class="arch-dot-item"><span class="arch-dot arch-dot--coral"></span>Blocked wall</span>
<span class="arch-dot-item"><span class="arch-dot arch-dot--plum"></span>Part 2</span>
</div>
</div>
<div class="arch-band">
<div class="arch-kicker">01 · Crosses Bare-Metal Kexec (4 Simultaneous /dev/liveupdate Sessions)</div>
<div class="arch-grid arch-grid--4">
<div class="arch-node arch-node--teal">
<div class="arch-node-name">luo-warmcache</div>
<span class="arch-node-stat">64 MiB memfd · 4 s</span>
</div>
<div class="arch-node arch-node--teal">
<div class="arch-node-name">CRIU + luo-tmux</div>
<span class="arch-node-stat">873 MiB live shells</span>
</div>
<div class="arch-node arch-node--teal">
<div class="arch-node-name">CRIU + cuda_plugin</div>
<span class="arch-node-stat">2 GiB VRAM · 1.52×</span>
</div>
<div class="arch-node arch-node--teal">
<div class="arch-node-name">QEMU cpr-reboot</div>
<span class="arch-node-stat">512 MiB VM · 0 B copy</span>
</div>
</div>
</div>
<div class="arch-band">
<div class="arch-kicker">02 · Desktop Boundary</div>
<div class="arch-grid arch-grid--2">
<div class="arch-node arch-node--sand">
<div class="arch-node-name">Same-Kernel &amp; VFIO Escape Hatch</div>
<div class="arch-node-desc"><code>pipewire-luo-0</code> + <code>wl-luo-proxy</code> (2/2) · Path 2A VFIO AD103 guest (5/5 S3 + FLR)</div>
</div>
<div class="arch-node arch-node--coral">
<div class="arch-node-name">Bare-Metal Desktop Walls (Binary Audit)</div>
<div class="arch-node-desc">GL/Vulkan/Wayland static TLS &amp; missing remove · Zen, Chromium, Proton render/ns FDs</div>
</div>
</div>
</div>
<div class="arch-band">
<div class="arch-kicker">03 · Kernel Handover &amp; GPU Driver Plane</div>
<div class="arch-split-plane">
<div class="arch-node arch-node--teal">
<div class="arch-node-name">Linux 7.4-rc6 + systemd 262.2</div>
<div class="arch-node-desc">KHO FDT · LUO <code>/dev/liveupdate</code> · <code>LUOSession=</code> · <code>luo-stash</code></div>
</div>
<div class="arch-bridge">
<span class="arch-bridge-tag">Part 2 Gap</span>
<span class="arch-bridge-text">M2 PCI-LUO<br/>+ M3 Scanout</span>
</div>
<div class="arch-node arch-node--teal">
<div class="arch-node-name">nvidia_rs.ko + Closed GSP-RM</div>
<div class="arch-node-desc">Stage 1 Rust (PR1–13, <code>f414a86</code>) · M1 SR 411 ms median (6/6 PASS)</div>
</div>
</div>
</div>
<div class="arch-band">
<div class="arch-kicker">04 · Bare-Metal Foundation — archbox (Zero iGPU)</div>
<div class="arch-grid arch-grid--3">
<div class="arch-node arch-node--muted">
<div class="arch-node-name">Ryzen 7 5800X</div>
<div class="arch-node-desc">8c/16t · X570 · 31.25 GiB DDR4</div>
</div>
<div class="arch-node arch-node--muted">
<div class="arch-node-name">RTX 4070 Ti SUPER</div>
<div class="arch-node-desc">AD103 · 16 GiB ReBAR · Group 23</div>
</div>
<div class="arch-node arch-node--muted">
<div class="arch-node-name">3 Hyprland Monitors</div>
<div class="arch-node-desc">240 Hz DSC + 4K@30 + 1080p@60</div>
</div>
</div>
</div>
</div>

---

## Act I — Crashing Inside KVM First

Before booting `7.4.0-rc6` on physical hardware, I built a deliberately hostile KVM debug kernel (GCC `16.2.1`) with `CONFIG_KASAN=y`, `CONFIG_PROVE_LOCKING=y`, `CONFIG_DEBUG_KOBJECT_RELEASE=y`, and `CONFIG_WERROR=y`.

The very first smoke test — the kernel's own `tools/testing/selftests/liveupdate/vmtest.sh` — died with `SIGSEGV` before asserting anything. `vmtest.sh` passed `-fno-stack-protector` for `init.c`, but omitted it when compiling `test_binary` against `nolibc`. Arch/CachyOS GCC `16.2.1` enables `-fstack-protector-strong` by default, emitting **`9` `%fs:0x28` stack-canary loads in `luo_kexec_simple.c`** and **`37` in `lib/lu_utils.c`**. Because a `nolibc` binary configures no TLS segment at `%fs`, the first protected function crashed on entry. One flag (`05577e47395`, `Fixes: 89dd1421c554`) dropped `%fs:0x28` refs to zero and turned all four upstream selftests green (`luo_kexec_simple`, `luo_multi_session`, `luo_stress_files`, `luo_stress_sessions`).

Next came bringing in [`nvdriver`](https://github.com/nvdriver/nvdriver) — the open-source Rust rewrite of NVIDIA's kernel driver (`nvidia_rs.ko`) — so I could actually inspect, patch, and eventually teach the GPU driver to survive live updates. Two quick build fixes (`58fb670` declaring four missing C prototypes for `CONFIG_WERROR=y`; `374268f` guarding `acpi_power_adapter.h` under `NV_RS_PCI_TEST_EDU`) unblocked clean builds and standalone QEMU EDU runs across KVM, Intel VT-d IOMMU, and TCG.

Then I ran `rmmod nvidia_rs` inside the KASAN VM.

`rmmod` returned `0`. The shell came back. About three seconds later (`delayed 750` is in jiffies, at `CONFIG_HZ=250`), the kernel panicked inside interrupt context:

```text
kobject: '(null)' (ffffffffc062e5a0): kobject_release, parent 0000000000000000 (delayed 750)
BUG: unable to handle page fault for address: fffffbfff80c5cc6
Oops: Oops: 0000 [#1] KASAN NOPTI
RIP: 0010:run_timer_softirq+0x332/0x8c0
RAX: ffffffffc062e628 ... Modules linked in: [last unloaded: nvidia_rs(O)]
Kernel panic - not syncing: Fatal exception in interrupt
```

`kernel-open/nvidia/rmapi_node.c` declared five **`static struct cdev`** globals directly inside module `.bss` and initialized them with `cdev_init()`. Under `CONFIG_DEBUG_KOBJECT_RELEASE=y`, `cdev_del()` delays the actual release by a random 1–4 seconds — long after `free_module()` has unmapped `.bss`. Switching all five to dynamic `cdev_alloc()` (`8a0f3e5`, moving lifetime ownership into core `fs/char_dev.c`) and adding an explicit `sleep(5)` after `rmmod` in the test harness eliminated the panic completely. My first version waited only two seconds, which is shorter than the longest delay, so I raised it and re-ran the KASAN suite: still clean.

---

## Act II — `luo-rs`, Bare-Metal `AD103`, and the First Four-Second Jump

To talk to `/dev/liveupdate` (`0xBA` ioctls) cleanly, I wrote **`luo-rs`** — a zero-dependency Rust crate (edition 2024, 64-bit little-endian `x86_64`/`aarch64`/`riscv64`) wrapping `CREATE_SESSION`, `RETRIEVE_SESSION`, `PRESERVE_FD`, `RETRIEVE_FD`, `FINISH`, and `GET_NAME`. Every `#[repr(C)]` layout is verified at compile time with `size_of`/`align_of`/`offset_of!` **and** cross-checked inside `cargo test` by compiling and executing a real C oracle (`tests/abi_oracle.c`) against Linux `7.4` `<uapi/linux/liveupdate.h>` and glibc headers. A pure-Rust FIPS 180-4 SHA-256 engine with runtime `x86_64` SHA-NI (`~2.10–2.24 GiB/s`) verifies preserved buffers via a zero-copy `MappedMemfd::map_sealed_readonly()` that refuses to map unsealed `memfd`s.

Live `systemd 262.2` PID 1 surfaced two edge cases unit tests never showed:
- **`asynchronous_close()` `EEXIST` (`460a5c4`):** Restarting a `LUOSession=` service on the same kernel raced `systemd`'s detached FD close; fixed with `create_session_with_retry()` and `BARRIER=1` pipe-EOF confirmation.
- **Empty incoming session `ENOENT` (`cd6d589`):** Recovering cleanly via `FINISH` + `FDSTOREREMOVE=1` + `BARRIER=1` + cold populate instead of wedging.

I also deleted a piece of my own code I shouldn't have written: an early pure-Rust RFC 8439 ChaCha20-Poly1305 `--ephemeral-key` mode for scrubbing stashed RAM (`324db0d`). Two and a half hours later (`66831d2`), I ripped out every line of homemade crypto and replaced it with `--require-init-on-free` (failing closed unless `/proc/cmdline` enables kernel `init_on_free=1`), `FALLOC_FL_PUNCH_HOLE`, `noswap` tmpfs, `PR_SET_DUMPABLE(0)`, and `MADV_DONTDUMP`.

<div class="arch-scheme" role="region" aria-label="Linux 7.4 KHO and LUO zero-POST kexec memory handover">
<div class="arch-head">
<span class="arch-title">KHO + LUO // Zero-POST Handover Flow</span>
<span class="arch-meta-note">0 Disk I/O · 0 Byte Copy</span>
</div>
<div class="arch-steps arch-steps--4">
<div class="arch-step">
<div class="arch-step-num">01 · PRESERVE</div>
<div class="arch-node-name">Session + memfd</div>
<div class="arch-node-desc">Write <code>memfd</code>, register via <code>/dev/liveupdate</code> (<code>0xBA</code>)</div>
</div>
<div class="arch-step arch-step--sand">
<div class="arch-step-num">02 · STASH</div>
<div class="arch-node-name">systemd FDStore</div>
<div class="arch-node-desc">Pass FD to PID 1 via <code>SCM_RIGHTS</code> + <code>BARRIER=1</code></div>
</div>
<div class="arch-step arch-step--coral">
<div class="arch-step-num">03 · JUMP</div>
<div class="arch-node-name">Zero-POST kexec</div>
<div class="arch-node-desc"><code>kexec_file_load</code> passes KHO FDT; reserves folios</div>
</div>
<div class="arch-step">
<div class="arch-step-num">04 · RESTORE</div>
<div class="arch-node-name">Warm Map</div>
<div class="arch-node-desc"><code>RETRIEVE_FD</code> → mmap → SHA-NI → <code>FINISH</code></div>
</div>
</div>
</div>

### First Contact With `AD103` (`0xbad0ac17`) and Zero-POST Kexec

Booting `7.4.0-rc6-archbox-luo+` on `archbox` (with `SP5100_TCO` hardware watchdog armed and `GRUB_TOP_LEVEL="/boot/vmlinuz-linux-cachyos"` pinned as an untouchable fallback), I loaded `nvidia_rs.ko` against my real RTX 4070 Ti SUPER.

`GSP_INIT` answered `NV_STATUS=0` and identified `NVIDIA GeForce RTX 4070 Ti SUPER`. Eighteen milliseconds later, `BAR1` setup exploded and unloaded GSP-RM:

```text
[  648.123537] nvidia_rs 0000:09:00.0: ga10x: BAR1 check: window->BAR1, BAR1->window (want 6a102b1a, 51de0ba1) bad0ac17 0 0 0
[  648.123555] nvidia_rs 0000:09:00.0: ga10x: kernel-side RM setup failed: GSP-RM unloaded (error) fffffffffffffffb 0 0 0
```

Two fixes (`a49032f`, PR4) resolved it completely: adding `Some(ArchFamily::Ada) => Self::Ampere` in `Bar1Invalidate::from_boot()` so Ada rebinds its BAR1 instance block instead of falling through to generic `AllPdbs`, and adding `self.fb_flush()` in `Ga10xMem::write_root()` and `bar1_roundtrip_probe()` to drain posted BAR0 PRAMIN writes before readback (which otherwise caused intermittent `0xbad0ac08`/`0xbad0acb2` misses on first open). Bare-metal `AD103` immediately passed **3/3 consecutive cold `insmod -> open -> nvidia-smi -> unbind -> rmmod` cycles** on attempt 1 (`6a102b1a 51de0ba1`).

At `03:35:11`, I armed `luo-warmcache` (`64 MiB` sealed `memfd`) and ran `systemctl kexec`. Zero POST, zero BIOS splash, and four seconds later:

```text
Dec 22 03:35:11 cachyos kernel: KHO: found kexec handover data.
Dec 22 03:35:11 cachyos kernel: luo: Retrieved live update data, liveupdate number: 1
Dec 22 03:35:11 cachyos kernel: KHO: exec from: 7.4.0-rc6-archbox-luo+ (count 1)
Dec 22 03:35:15 archbox luo-warmcache[651]: LUO-RS: WARM RESTORE session='luo-warmcache-23939fa31a1747f09396662c' size=64MiB sha256=1601cf55b74c9befabceee22ed3ccc9c47d3eba6c18742f82a0274fdedeb732c
Dec 22 03:35:15 archbox luo-warmcache[651]: LUO-RS: re-armed fresh outgoing session='luo-warmcache-23939fa31a1747f09396662c'
```

Around that jump, we locked down operational guardrails in `/usr/local/sbin/luo-kexec-74` and `nvidia-rs-stage1-luo`: verify KHO/LUO ABI and stage `kexec_file_load` *before* stopping any desktop service, hard-refuse PCI unbind if any dependent module (`nvidia_drm`, `nvidia_modeset`), extra `refcnt`, or open `/dev/nvidia*` FD exists (Linux PCI `.remove()` returns `void` and cannot refuse), and guard `rebind_fbcon()` with `[ -c /dev/fb0 ] || return 0` because Linux `7.4` NULL-dereferences inside `fbcon_init`/`fbcon_cursor` if you bind `fbcon` with zero registered framebuffers.

---

## Act III — 13 Rust GPU Patches, Beating Stock `nvidia-open` 1.52×, and Four Live Sessions Across One Kexec

A `64 MiB` synthetic cache proved the pipe. Next came making real workloads cross it — on a Clang `23.1.7` + ThinLTO `7.4.0-rc6-archbox-luo-lto+ #8` kernel with `CONFIG_UNIX_DIAG=y`, `CONFIG_INET_DIAG=y`, `CONFIG_AMD_IOMMU_IOMMUFD=y`, and `CONFIG_IGB=y`.

### Bringing Up 3-Monitor 240Hz DSC Hyprland + CUDA on `nvidia_rs` (`PR5–PR13`)

Driving a real 3-monitor Wayland desktop (`5120×1440@240Hz` 10-bit DSC VRR HDR10+) plus live CUDA checkpointing on `nvidia_rs` took nine more targeted patches stacked on `audit/stack-pr1-pr13` (`c031804`):

- **Display & GLX (`PR5–PR6`):** Handling display event notifications host-side, which stopped a handle leak and a kernel Oops, and implementing client-level handle sharing so SDDM's Xorg hands over to Hyprland without `BadAlloc` crashes.
- **IRQs & VRAM pressure (`PR7–PR11`):** Flushing posted register writes before rearming the card's single MSI, making page-table reclamation TLB-safe, and raising the driver's internal VRAM pool on `AD103` (`112 → 206 MiB`).
- **DMA-BUF & UVM (`PR12–PR13`):** The buffer-sharing and copy-engine channel support that CUDA needs.

The IRQ fix was the strangest of the lot. With two heads at 240Hz, Linux was recording **17–50%** of the GPU's interrupts as unhandled, even though the driver had handled them: a new MSI could arrive before the threaded handler returned, and the kernel's spurious-interrupt check counted it against us. Enough of those and Linux shuts the IRQ line off, which on this machine means all three screens. Moving the work to a real-time `kthread_worker` brought it down to **3 out of 61,012**.

### Live Silicon `CUDA-F1`: Open-Rust `nvidia_rs` Beats Stock `nvidia-open` 1.52×

With `PR1..PR13` running my live 3-monitor Hyprland desktop, I ran **`CUDA-F1`** — executing NVIDIA's real `libcuda.so.620.85.02` `cuCheckpointProcess{Lock,Checkpoint,Restore,Unlock}` API across `64 → 2048 MiB` of PRNG VRAM (3 runs per size = 15 cycles), asserting **`0/0` `/dev/nvidia*` FDs and VMAs while checkpointed** and byte-exact SHA-256 on every cycle:

- **Scaling (`64 → 2048 MiB`, 15/15 PASS):** Linear across PCIe Gen4 x16 — **`10.42 GB/s` freeze (`R²=0.99955`)** and **`11.71 GB/s` thaw (`R²=0.99837`)**, freezing 2 GiB in `259.7 ms` and thawing in `239.6 ms`.
- **Head-to-head vs stock `7.3.9-1-cachyos` / `nvidia-open 620.85.02`** (collected via an unattended `7.4 → 7.3.9 → 7.4` zero-POST kexec):

| Metric (64 MiB 5-Cycle Median) | `7.4-luo-lto` + `nvidia_rs` (`PR1..PR13`) | Stock `7.3.9` + `nvidia-open 620.85.02` | Delta |
|---|---:|---:|---:|
| **Checkpoint / Freeze** | **`70.887 ms`** | `126.308 ms` | **`1.78×` faster** |
| **Restore / Thaw** | **`53.937 ms`** | `74.104 ms` | **`1.37×` faster** |
| **Cycle Total (`L+C+R+U`)** | **`129.493 ms`** | `197.384 ms` | **`1.52×` faster** |
| **1 GiB Cycle Total** | **`313.146 ms`** | `348.763 ms` | **`1.11×` faster** |
| **WHILE_CKPT FDs / VMAs** | **`0 / 0`** | `0 / 0` | parity |
| **5-Cycle VRAM Delta** | **`+0 MiB`** | `+0 MiB` | zero leak |

*Test conditions: `nvidia_rs` ran while driving the live 3-monitor Hyprland desktop (`2,084 MiB` VRAM already in use); stock ran headless before SDDM started (`34 MiB`). The kernels differ too, and I didn't record GPU clocks, so read this as a whole-stack comparison, not a driver-only one. The lead also isn't uniform: at 1 GiB, `nvidia_rs` checkpoints faster (`157.3` vs `235.4 ms`) but stock restores faster (`112.6` vs `154.4 ms`). The 1 GiB figures are a 3-run median for `nvidia_rs` and a single pass for stock.*

### Four Simultaneous `/dev/liveupdate` Sessions Across One Bare-Metal Kexec

Then I put everything into one single zero-POST bare-metal kexec (`~/kexec-luo.sh`).

On the first attempt (`8886fb3e... → a6d4bfff...`), all four `/dev/liveupdate` sessions crossed the kernel boundary untouched and unpacked byte-exact — and two restore-side bugs popped out immediately:
1. `CUDA-F2` restored `worker.log` with hardcoded `0644` while `cuda_vram_worker` had created it under `umask 077` (`0600`), tripping CRIU's `files-reg.c:2295 bad mode`. Fixed by persisting exact `worker_log_mode`.
2. `CRIU-F1` tripped `criu/tty.c:625 Unable to open dev/ptmx with specified index 4` because new host terminals had claimed `/dev/pts/4` on shared `/dev/pts`. Fixed permanently by mounting an isolated `devpts` (`newinstance`) inside `PrivatePIDs=yes`.

I re-ran untouched (`boot_id` `a6d4bfff... → 539faf65...`) — and **all four sessions survived first try with zero manual intervention**:

| Session | Workload | Key Numbers | Ground-Truth Check |
|---|---|---|---|
| **`P2A-F1-KEXEC`** (`qemu-cpr-p2a`) | Live `512 MiB` KVM Linux guest (`QEMU 11.1.4 cpr-reboot` + LUO `memfd`) | **`0 B` guest RAM copied**, `2 ms` outgoing downtime, `54.84 ms` restore | `boot_id` changed, guest `pid=35`, uptime `0.42 → 2.51`, 64 MiB SHA-256 == host oracle |
| **`CUDA-F2`** (`criu-cuda`) | Live `64 MiB` AD103 VRAM worker (`CRIU 4.3.1` + `cuda_plugin.so` on `nvidia_rs`) | `853 ms` restore, `5.56 ms` D2H, host buffer zeroed pre-kexec | `PID=202`, `DTOH_RC=0`, 64 MiB SHA-256 `MATCH=YES` |
| **`CRIU-F1`** (`criu-tmux`) | Live `tmux 3.8a` + `zsh` + `bash` + `python3` (`PrivatePIDs=yes` + private `devpts`) | `22 ms` dump, `7.63 MiB` `LUOPACK1` | `tmux=202`, `sh=244`, `py=246`, monotonic ticks `2→3`, 64-hex RAM token exact |
| **`luo-warmcache`** | `64 MiB` warm RAM cache (`systemd 262 LUOSession=`) | Instant early-boot restore + auto re-arm | 64 MiB SHA-256 `WARM RESTORE` exact |

One kernel invariant inside `P2A-F1-KEXEC` (`mm/memfd_luo.c`) is worth remembering if you ever build on LUO: the live guest RAM `memfd` (`token=1`) **must stay unsealed** (no `F_SEAL_WRITE`) and the supervisor **must call `LIVEUPDATE_SESSION_FINISH` strictly before QEMU maps/writes it**, clearing `SHMEM_F_MAPPING_FROZEN` and releasing folio pins.

Shortly after, I pushed `CRIU-F1` onto real daily use: `luo-tmux-server@alex.service` (`Seccomp=2` blocking `io_uring`, `net.mptcp.enabled=0`) carried my actual live **`claude` + `agy` (`PID 458`, `873 MiB`)** session straight across a bare-metal kexec.

---

## Act IV — The Disassembly Audit (Where Bare-Metal CRIU Hits Granite)

At this point it would have been easy to hand-wave the rest of the desktop: "just CRIU Hyprland, Zen Browser, and Steam too."

Instead of guessing, I audited what is actually installed on `archbox`: the binaries, Wayland protocols, kernel headers, and Vulkan/GL libraries. I split the sweep across 34 read-only AI agents (Gemini, Codex, and Claude) and asked for evidence rather than opinions: a `readelf` flag, a disassembled handler, a kernel source line. Four walls kill naive bare-metal CRIU for GPU desktop apps:

1. **Proprietary GL/Vulkan cannot be unloaded from a live process:** `readelf -d` showed `libGLX_nvidia.so.0`, `libnvidia-glcore.so`, and `libnvidia-tls.so` all carry **`DF_STATIC_TLS`**. `glibc` refuses to `dlclose()` static-TLS libraries, pinning the old driver ICD inside any running OpenGL/Vulkan process across a kernel/driver swap.
2. **NVIDIA's Wayland EGL library ignores compositor teardown:** Disassembling `egl-wayland2`'s `global_remove` handler showed literally `endbr64; ret` — a complete no-op.
3. **DRM handle re-hydration is blocked in stock `7.4`:** Linux `7.4-rc6` disabled `DRM_IOCTL_GEM_CHANGE_HANDLE` (`drivers/gpu/drm/drm_ioctl.c:675-676`, after `CVE-2026-46215`), and `cuda_plugin.so` only handles pure CUDA (`cuMemAlloc`), not OpenGL, Vulkan, or DRM render nodes.
4. **Browsers and Proton break CRIU even without the GPU:** Zen (Firefox 162) runs WebRender/EGL/DRM directly in its parent process on Wayland; Chromium 159 opens `/dev/dri/renderD*` in the Browser process (`DrmSyncobjIoctlWrapper`); both spawn nested `CLONE_NEWUSER|CLONE_NEWPID|CLONE_NEWNET` sandboxes that CRIU rejects. Proton piles on `/dev/ntsync` (zero `.show_fdinfo`), `PR_SET_SYSCALL_USER_DISPATCH`, and 32-bit `modify_ldt`.

Knowing the real walls immediately separated what works cleanly on bare metal today from where a VM boundary wins:

- **Audio & Pure-`wl_shm` Wayland (Same-Kernel CRIU 2/2 PASS):**
  - Split headless **`pipewire-luo-0`** (`0` `/dev/snd`, `0` `/dev/nvidia`, `0` `io_uring`, `0` `dbus` FDs) survived CRIU dump/restore with identical `pipewire=202` PID, exact cookie, and live post-restore writes (`1.88 MiB` `LUOPACK1`).
  - **`wl-luo-proxy`** (a Rust Wayland wire-protocol proxy stripping `dmabuf`/`syncobj` and retaining `wl_shm` `memfd`s) kept a real `libwayland-client` app alive across compositor death (`SIGUSR1` → CRIU dump/restore → `SIGUSR2` replay onto Compositor #2 with byte-exact SHA-256 on both frame patterns).
- **The Full-GPU Escape Hatch (`P2A-F3`, 5/5 PASS on Real Passthrough AD103):**
  - If you want live browsers, Blender, Unreal Engine, and Proton games to survive **host kernel + QEMU upgrades** today, **Path 2A** moves the GPU desktop inside a single-GPU VFIO KVM guest backed by LUO `memfd` guest RAM.
  - On bare-metal `archbox`, I ran an **8 GiB UEFI KVM guest** (`7.3.9-1-cachyos` + stock `nvidia-open 620.85.02` with `NVreg_PreserveVideoMemoryAllocations=1`) with real passthrough RTX 4070 Ti SUPER (`0000:09:00.0` + `09:00.1`) through **5 consecutive torture cycles**: QGA `guest-suspend-ram` → QEMU `11.1.4` `cpr-reboot` (**`0 B` of 8 GiB guest RAM copied**, `6–9 ms` migration downtime) → old QEMU exits → **real PCIe FLR (`128–132 ms`)** → brand-new QEMU process (`10644 → 10706 → 10771 → 10859 → 10945 → 11029`) inherits the same guest-RAM `memfd` → `system_wakeup` → live `nvidia-smi` + 16 MiB CUDA H2D/D2H SHA-256 verification.
  - **Result: `5/5` PASS** — guest never rebooted (same `boot_id`, monotonic uptime `2.85s → 50.64s`), `0` AMD-Vi faults, `0` Xids, `0` kernel splats.

---

## Act V — Suspending Closed NVIDIA GSP Firmware in 411 Milliseconds (`M1 GSP-SR`)

Path 2A solves host-kernel upgrades inside a VM. Pushing **bare-metal** GPU live update any further runs straight into a different bottleneck: every cold boot of an `AD103` card executes `FWSEC-FRTS`, reloads `gsp_ga10x.bin` and `ucodes_ga10x.bin`, and runs `GSP_INIT` — taking seconds and wiping the card's firmware state.

Before we could ever attempt handing a live GPU across bare-metal kexec via `CONFIG_PCI_LIVEUPDATE`, open-Rust `nvidia_rs` first had to prove **Milestone M1**: suspending and resuming NVIDIA's closed `620.85.02` GSP firmware in place via `SR_SUSPEND` and `SR_RESUME` — skipping cold `FWSEC-FRTS` and `GSP_INIT` completely — under six immutable pre-registered falsifiers (`F1..F6`, latency budget `< 2500 ms`, target `< 1000 ms`, zero splats/quarantines).

### Honest Fail #1: CrashCat `0xcb` (`DEBUGINFO=0x0011DEAD`)

The first bare-metal M1 run passed the safety gates (`gsp_sr_mode=0` and `1` refused with `-EOPNOTSUPP`; holding an open client returned `-EBUSY`) and prepared `148 MiB` of SR buffers — then **died inside GSP** on `GMCAPI_CMD_GSP_SUSPEND(PM_TRANSITION)`: `ETIMEDOUT`, `MAILBOX0=0xcb`, CrashCat Wayfinder `DEBUGINFO=0x0011DEAD`.

Tracing OpenRM `620.85.02`'s real suspend sequence uncovered what GSP firmware demands *before* you ask it to suspend (`88a65b3`):
1. Unlink RUSD and quiesce/tear down the CE scrubber.
2. Disable active FIFO channel scheduling via `NV2080_CTRL_CMD_INTERNAL_FIFO_TOGGLE_ACTIVE_CHANNEL_SCHEDULING` (`0x2080_0ac3`).
3. Allocate a non-contiguous bidirectional DMA sysmem heap (`50.8125 MiB`), register it as `NV01_MEMORY_LIST_SYSTEM` (`0x0081`) via a one-way large `ALLOC_MEMORY` RPC, and pass it with `sr_meta_dma` to **`NV2080_CTRL_CMD_INTERNAL_FBSR_INIT` (`0x2080_0ac2`)**.
4. Only *then* send `GMCAPI_CMD_GSP_SUSPEND`, halt GSP with `FWSEC-SB`, and tear down WPR2 via SEC2 `Booter Unload`.

<div class="arch-scheme" role="region" aria-label="M1 GSP-SR 411 ms suspend and resume pipeline">
<div class="arch-head">
<span class="arch-title">M1 GSP-SR // 411 ms Median Path (AD103)</span>
<span class="arch-meta-note">6/6 Silicon PASS · 0 Cold Boot</span>
</div>
<div class="arch-steps arch-steps--3x2">
<div class="arch-step">
<div class="arch-step-num">01 · QUIESCE</div>
<div class="arch-node-name">Stop Background</div>
<div class="arch-node-desc">Unlink RUSD, quiesce CE scrubber, pause FIFO (<code>0x2080_0ac3</code>)</div>
</div>
<div class="arch-step arch-step--sand">
<div class="arch-step-num">02 · FBSR PREP</div>
<div class="arch-node-name">Pin 50.8 MiB Sysmem</div>
<div class="arch-node-desc">Alloc DMA pages + <code>INTERNAL_FBSR_INIT</code> (<code>0x2080_0ac2</code>)</div>
</div>
<div class="arch-step arch-step--coral">
<div class="arch-step-num">03 · SUSPEND · 139 ms</div>
<div class="arch-node-name">WPR2 Teardown</div>
<div class="arch-node-desc"><code>GSP_SUSPEND</code> → <code>FWSEC-SB</code> halt → <code>Booter Unload</code> (148 MiB)</div>
</div>
<div class="arch-step">
<div class="arch-step-num">04 · RESUME · 281 ms</div>
<div class="arch-node-name">Skip Cold Boot</div>
<div class="arch-node-desc"><code>Booter Load</code> restores WPR2; skips <code>FWSEC-FRTS</code> &amp; <code>GSP_INIT</code></div>
</div>
<div class="arch-step">
<div class="arch-step-num">05 · CLEANUP</div>
<div class="arch-node-name">Ready + Unloadable</div>
<div class="arch-node-desc"><code>GSP_RESUME_DONE</code>, refresh <code>suspend_gen</code>, runtime IRQ</div>
</div>
<div class="arch-step">
<div class="arch-step-num">06 · VERIFIED · 411 ms</div>
<div class="arch-node-name">AD103 6/6 PASS</div>
<div class="arch-node-desc">5/5 in-place + 3/3 D3hot PM · 0 Xids, 0 splats</div>
</div>
</div>
</div>

### Honest Fail #2: `F1–F4.2` & `F6` Lit Up Green — Then `F5` Caught Two Teardown Bugs

With `88a65b3` staged, the second bare-metal run was electric: `F1` suspended GSP and tore down WPR2 in `141 ms`; `F2` resumed straight to `GMCAPI_CMD_GSP_RESUME_DONE` in `287 ms` with zero cold `FWSEC-FRTS` or `GSP_INIT`; 5/5 in-place cycles and 3/3 real PCI PM D3hot cycles all passed around `417 ms`.

Then `F5` — the teardown hygiene falsifier — caught two subtle bugs on unload:
- **`F5.1` (`ACTIVE` unload):** `ERROR: refusing PCI unbind while nvidia_rs refcnt=2 > 1` — one extra module reference had leaked during SR cycles.
- **`F5.2` (`SR_SUSPENDED` unload):** `rmmod` failed and logged `ga10x: GSP-RM not confirmed stopped: its system memory is kept and slot quarantined`.

Both had clean root causes fixed in `f414a86`:
1. **Stale `suspend_gen`:** PM resume (`nv_rs_pci_clear_suspend_dma_revoked`) unconditionally bumped `p->suspend_dma_gen`, while `SR_RESUME` kept the existing `Ga10xGsp` alive instead of cold-booting it — leaving `self.suspend_gen` stale so teardown later failed with `-ESTALE` and quarantined the slot. Refreshing `suspend_gen` at the start of `sr_resume()` (after verifying the PCI lease isn't removed or revoked) killed the quarantine.
2. **Redundant IRQ module pin:** Because sysfs `gsp_sr_ctl` and PM resume don't execute on the runtime kthread, `ga10x_events::reprepare_after_sr()` called `nv_rs_irq_prepare()` and acquired a second `THIS_MODULE` pin (`refcnt 1 → 2`). Adding `nv_rs_irq_prepare_runtime()` (`pin_module=false`) kept runtime-owned IRQ teardown clean at `refcnt=1`.

### Run 3: 6/6 PASS on Bare-Metal AD103 Silicon — Directly From Live Hyprland

At `01:20` on December 23, I triggered the full M1 harness straight from my live Hyprland session (zero `Ctrl+Alt+F3`, `nvidia_rs.ko` `f414a86`, `sha256=754cbb89...`). Fifty seconds later, all three monitors came right back, `hypr-session` restored `8/8` desktop apps, and `m1-silicon-report.json` printed **`overall_verdict: PASS`**:

| Falsifier | Verified Bare-Metal Silicon Result (`f414a86`, `0000:09:00.0`) | Verdict |
|---|---|---|
| **`F6.1` + `BLOCKER_EBUSY`** | `gsp_sr_mode=0`/`1` return `-EOPNOTSUPP` + `pm_test=devices` cold fallback; open client returns `-EBUSY` | **PASS** |
| **`F1` (`SR_SUSPEND`)** | **`139 ms`**, `155,189,248 B` saved, `FWSEC-SB` halted (`cpuctl=0x10`), WPR2 down, `GspFwSRMeta.internal` non-zero | **PASS** |
| **`F2` + `F3` (`SR_RESUME`)** | **`281 ms`**, **zero cold `FWSEC-FRTS` / `GSP_INIT`**, `GMCAPI_CMD_GSP_RESUME_DONE`, `MC_GET_ARCH_INFO` AD103 (`0x190/0x3/0xa1`) + `nvidia-smi -L` OK | **PASS** |
| **`F4.1` (5× in-place cycle)** | **5/5 PASS**, `409–413 ms` total, AD103 RPC verified every iteration | **PASS** |
| **`F4.2` (3× real PCI PM D3hot)** | **3/3 PASS** (`pm_test=devices`), `408–411 ms`, `sr_cycles=9`, zero cold fallback | **PASS** |
| **`F5.1` + `F5.2` (Teardown)** | Clean unload + fresh `insmod` AD103 boot from BOTH `ACTIVE` and `SR_SUSPENDED` | **PASS** |
| **`F6.2` + Splat Audit** | **`411.0 ms` median** (`409–420 ms` vs `2500 ms` budget / `1000 ms` target); **`0` IOMMU faults, `0` Xids, `0` kernel splats, `0` quarantines** | **PASS** |

*(Honest report note: the JSON report still carries the pre-fix `F3` string `PASS_NO_FBSR_REQUIRED_ON_D0_AND_D3HOT` left over from the original hypothesis; the D3hot logs inside the same report explicitly show `FBSR_INIT ok`, confirming resume works **with** `FBSR_INIT` in place.)*

---

## Complete Silicon Verification Ledger

| Milestone | Stack / Commit | Hardware Result |
|---|---|---|
| **Linux LUO selftest fix** | `05577e47395` (`-fno-stack-protector`) | `0` `%fs:0x28` refs, **4/4** `vmtest.sh` PASS |
| **`nvdriver` `PR1–PR4`** | `58fb670`..`a49032f` (`cdev_alloc`, Ada `BAR1` + `fb_flush`) | `0` KASAN `rmmod` panics; **3/3** cold `AD103` `BAR1` PASS |
| **`luo-rs` + first bare-metal kexec** | `9d7c7cc` → `433f849`, `7.4` + `systemd 262.2` | `51/51` tests, `~2.1–2.2 GiB/s` SHA-NI, `64 MiB` `WARM RESTORE` in 4 s |
| **`CUDA-F1` scaling & head-to-head** | `nvidia_rs` `PR1..PR13` (`c031804`) vs stock `nvidia-open 620.85.02` | **15/15** (`64→2048 MiB`, `10.42`/`11.71 GB/s`); **`1.52×` faster** at 64 MiB |
| **4-session simultaneous kexec** | `P2A-F1-KEXEC` + `CUDA-F2` + `CRIU-F1` + `luo-warmcache` | **4/4** first try (`0 B` VM RAM copied, `2 ms` downtime); daily `claude`+`agy` (`873 MiB`) survived |
| **Audio & Wayland proxy CRIU** | `pipewire-luo-0` + `wl-luo-proxy` (`wl_shm`) | **2/2** same-kernel CRIU PASS (`0` GPU/audio FDs) |
| **`P2A-F3` VFIO AD103 torture** | `8 GiB` UEFI KVM + passthrough RTX 4070 Ti SUPER | **5/5** S3 + `cpr-reboot` (`0 B` copied, `6–9 ms`) + PCIe FLR + CUDA SHA-256 |
| **`M1 GSP-SR` on bare metal** | `nvidia_rs` `f414a86` (`INTERNAL_FBSR_INIT` + `suspend_gen`/IRQ pin fix) | **6/6 PASS**, **`411.0 ms` median**, `0` Xids/IOMMU/splats/quarantines |

---

## Standing on the Edge (What Is Still Unproven)

Everything above is real, measured, and reproducible on bare-metal silicon — and it is still **not** the final goal of upgrading the host kernel with zero closed desktop windows on metal.

Live terminals, KVM VMs with zero copied RAM, pure CUDA workers, and a `411 ms` open-Rust GSP suspend/resume path are all proven. The daily Hyprland browser and Vulkan/OpenGL windows sitting on my three monitors are still not crossing bare-metal kexec alive.

The next step is uncharted: keeping `0000:09:00.0`'s PCIe configuration, BARs, and ~264 MiB of GSP suspend/resume memory pinned right across the kexec jump via `CONFIG_PCI_LIVEUPDATE`, seeing whether `AD103`'s display engine can survive without blanking, and pushing live reload all the way onto the daily screen.

That is where [Part 2](/blog/no-restarts-at-the-bleeding-edge-part-2/) starts.
