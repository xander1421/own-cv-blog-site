---
title: "No Restarts at the Bleeding Edge Part 2"
date: "2026-12-23T19:30:00+02:00"
description: "Bare-metal Linux 7.4 PCI-LUO + AMD-Vi on AD103: L3 No-Snoop bug, 128 MiB zero-copy VRAM in 198 KiB CRIU, 3-head takeover, and 68 ms zero-Xorg autologin."
tags: ["Linux", "Kernel", "Live Update", "Rust", "NVIDIA", "kexec", "CRIU", "Systems"]
image: "./bleeding-edge-02.webp"
faqs:
  - q: "What did it take to pass an RTX 4070 Ti SUPER across bare-metal Linux 7.4 kexec via PCI-LUO?"
    a: "Three kernel patches on Linux 7.4-rc6 (exporting FLB/LUO symbols and enforcing kho_bootmem_overlap, guarding incoming preserved PCI bridges and BARs from relocation, and lazily deserializing LUO sessions on retrieve so out-of-tree modules can load after systemd early boot) plus a new AMD-Vi passthrough DTE preservation ABI (amd-iommu-luo-v1) that pre-populates passthrough DTEs before the incoming kernel writes MMIO_DEV_TABLE_OFFSET. M2 passed 4/4 falsifiers with 290 ms SR_RESUME, 329.03 ms total retrieve, 0 firmware disk reads, and 0 IOMMU faults."
  - q: "What caused intermittent Xid 38 failures after PCI-LUO GPU resume on AMD Ryzen?"
    a: "A cache-coherency bug between Ryzen's L3 cache, PCIe No-Snoop DMA, and AMD SME kexec. OpenRM allocates the 50.8125 MiB FBSR sysmem heap uncached, whereas nvidia_rs allocated Write-Back __GFP_ZERO pages without flushing CPU caches first. GSP-RM wrote its saved FBSR state via PCIe No-Snoop DMA directly to DRAM, and dirty-zero L3 cachelines later evicted during CPU reads and kexec wbinvd, silently zeroing saved state (caught via pre/post hash64 mismatch on boot eb7cec8a). Flushing with CLFLUSHOPT+mb(), matching uncached coherency flags, and failing closed on digest mismatch delivered 8-for-8 consecutive bit-exact matches across all 13,008 pages and zero Xid 38s."
  - q: "How did 128 MiB of live GPU VRAM cross a bare-metal kexec inside a 198 KiB CRIU image?"
    a: "M4 flips GPU checkpointing from copying VRAM over PCIe to leaving VRAM resident on the GPU. nvidia_rs ABI v2 records preserved client Backing::Video extents in the PCI-LUO KHO blob and restores them before launching the incoming COPY4 CE scrubber, which carved out an exact 128 MiB hole (0x3e18b0000 -> 0x3d98b0000, 11 chunks instead of 10) while scrubbing free gaps. criu-nvrs-drm-plugin.so dumped only 202,773 bytes of CRC32C-checked metadata (661x smaller than VRAM), and post-kexec BAR1 readback matched H0 == H1_A == H1_B with 0 differing bytes."
  - q: "Does closed NVIDIA GSP firmware keep display scanout alive across SR_SUSPEND and SR_RESUME?"
    a: "Yes. Probing NVDisplay v04_02 BAR0 registers directly on live AD103 silicon (via a root-only disp_bar0_ro sysfs window under CONFIG_IO_STRICT_DEVMEM) proved M3_F0_BRANCH_A_SCANOUT_SURVIVED: all 3 active heads stayed AWAKE with advancing RG_DPCA counters and both DisplayPort links remained locked at normal video (dp_tpg_active=0x50505050, training_pattern=0) across rmmod, SR_SUSPEND (wpr2_up=0), and SR_RESUME (294 ms) with 0 fatal faults."
  - q: "How did SDDM launch Hyprland in 68 ms with zero Xorg, and what still failed on 5120x1440@240Hz?"
    a: "A one-shot HMAC-SHA256 PAM gate (pam_luo_kexec.so, 111/111 security tests) keeps a 256-bit key strictly inside a volatile LUO memfd, enforces unlocked seat0 and a 60-second TTL, atomically wipes itself on first use, and writes DisplayServer=x11-user into a transient drop-in so SDDM skips /usr/bin/X completely — launching Hyprland onto 3 inherited CRTCs in 67.95 ms. Carrying native 5120x1440@240Hz DSC across kexec then exposed AD103 2-head mode (two 2560x1440@240Hz hardware heads driving one display), where our single-head CRTC matcher failed closed — setting up Part 3."
---

[Part 1](/blog/no-restarts-at-the-bleeding-edge-part-1/) ended at `01:20` on December 23, 2026 with open-Rust `nvidia_rs` suspending and resuming closed NVIDIA GSP firmware `620.85.02` in **`411.0 ms`** median on the same kernel (`M1 GSP-SR`, 6/6 PASS). Live terminals, a zero-copy `512 MiB` KVM guest, and host-copied CUDA VRAM could cross a bare-metal `kexec`, while the RTX 4070 Ti SUPER itself still had to be torn down, cold-booted, and re-initialized from disk on the far side.

The open chasm left at the bottom of Part 1 was brutal:

1. Hand a live `AD103` PCIe device and its `148 MiB` + `50.8 MiB` GSP suspend/resume memory straight across a bare-metal `kexec` via **`CONFIG_PCI_LIVEUPDATE`** on an **AMD X570** board (`AMD-Vi`, zero iGPU).
2. Stop copying GPU VRAM out over PCIe and keep **128 MiB of live client VRAM resident on the card** across the kernel swap (`M4`).
3. Find out whether closed NVIDIA GSP firmware blanks active display heads during `SR_SUSPEND`, and if it does not, carry live CRTCs straight into Hyprland with **zero `/usr/bin/X`** and **zero password prompt** (`M3` + one-shot LUO autologin).

Over the next eighteen hours on the same daily-driver workstation (`archbox` — Ryzen 7 5800X, Gigabyte X570, RTX 4070 Ti SUPER `0000:09:00.0`, three monitors, zero iGPU), every piece of that bridge met real silicon. Half the battle was building it; the harder half was hunting down the memory-bus, DRM, and POSIX job-control ghosts that only exist once real workloads actually run on top of a warm-resumed GPU.

This is everything we broke, isolated down to the cacheline, proved on silicon — and the exact hardware wall where the final hop stopped.

---

## Where the Stack Stands Now (Part 2 Architecture)

Comparing this to Part 1's map: the `Part 2 Gap` between Linux `7.4` and `nvidia_rs.ko` is closed on real AD103 silicon. Four layers now survive bare-metal `kexec` back-to-back without cold-booting GSP or touching firmware on disk.

<div class="arch-scheme" role="region" aria-label="archbox Part 2 bare-metal GPU live update stack">
<div class="arch-head">
<span class="arch-title">archbox // Part 2 Live Update Stack</span>
<div class="arch-legend">
<span class="arch-dot-item"><span class="arch-dot arch-dot--teal"></span>Kexec silicon proven</span>
<span class="arch-dot-item"><span class="arch-dot arch-dot--sand"></span>Partial / boundary found</span>
<span class="arch-dot-item"><span class="arch-dot arch-dot--plum"></span>Part 3 next</span>
</div>
</div>
<div class="arch-band">
<div class="arch-kicker">01 · Kernel &amp; IOMMU Handover Plane (Linux 7.4.0-rc6-archbox-luo-lto+ #11)</div>
<div class="arch-grid arch-grid--3">
<div class="arch-node arch-node--teal">
<div class="arch-node-name">PCI-LUO + Lazy LUO</div>
<span class="arch-node-stat">36db2a1 · b15ae9c · 5d86ef8</span>
<div class="arch-node-desc">Guards live bridges/BARs; OOT modules deserialize lazily after early boot</div>
</div>
<div class="arch-node arch-node--teal">
<div class="arch-node-name">AMD-Vi Passthrough DTE</div>
<span class="arch-node-stat">amd-iommu-luo-v1 · 10/10 PASS</span>
<div class="arch-node-desc">Pre-populates <code>09:00.0</code> DTE before <code>MMIO_DEV_TABLE_OFFSET</code></div>
</div>
<div class="arch-node arch-node--teal">
<div class="arch-node-name">No-Snoop / SME Fix</div>
<span class="arch-node-stat">8/8 bit-exact sr_fbsr_pages</span>
<div class="arch-node-desc"><code>CLFLUSHOPT+mb()</code> + fail-closed KHO digest across 13,008 pages</div>
</div>
</div>
</div>
<div class="arch-band">
<div class="arch-kicker">02 · GPU Driver &amp; Zero-Copy Client Plane (nvidia_rs.ko + CRIU 4.3.1)</div>
<div class="arch-grid arch-grid--2">
<div class="arch-node arch-node--teal">
<div class="arch-node-name">M2 PCI-LUO GPU Handover (4/4 PASS)</div>
<span class="arch-node-stat">290 ms SR_RESUME · 0 firmware reads</span>
<div class="arch-node-desc">329.03 ms total retrieve; 4 consecutive back-to-back PCI-LUO hops</div>
</div>
<div class="arch-node arch-node--teal">
<div class="arch-node-name">M4 Zero-Copy VRAM (F1 + F4 PASS)</div>
<span class="arch-node-stat">128 MiB VRAM in 198 KiB CRIU (661×)</span>
<div class="arch-node-desc">CE scrubber skips exact 128 MiB (11 chunks); 0 mismatch bytes</div>
</div>
</div>
</div>
<div class="arch-band">
<div class="arch-kicker">03 · Display &amp; Desktop Continuity Plane (open-gpu-kernel-modules + PAM Gate)</div>
<div class="arch-grid arch-grid--3">
<div class="arch-node arch-node--teal">
<div class="arch-node-name">M3-F0 + M3-F2 Proven</div>
<span class="arch-node-stat">3/3 heads AWAKE · 0/7 flip timeouts</span>
<div class="arch-node-desc">Closed GSP keeps scanout &amp; DP links locked; <code>FAST_DISP_AWAKEN</code></div>
</div>
<div class="arch-node arch-node--teal">
<div class="arch-node-name">Zero-Xorg LUO Autologin</div>
<span class="arch-node-stat">67.95 ms SDDM → Hyprland · 111/111</span>
<div class="arch-node-desc">Volatile LUO HMAC gate + <code>x11-user</code>; 3/3 single-head CRTCs adopted</div>
</div>
<div class="arch-node arch-node--sand">
<div class="arch-node-name">Boundary Found on Hop #4</div>
<span class="arch-node-stat">5120×1440@240Hz = 2-head DSC</span>
<div class="arch-node-desc">2× <code>2560×1440</code> HW heads on <code>dpy=0x200</code>; single-head matcher failed closed</div>
</div>
</div>
</div>
<div class="arch-band">
<div class="arch-kicker">04 · Remaining Part 3 Scope</div>
<div class="arch-grid arch-grid--3">
<div class="arch-node arch-node--muted">
<div class="arch-node-name">2-Head DSC + Scanout Carve-Out</div>
<div class="arch-node-desc">Pair 2-head tiles in DRM takeover; exempt active FB from CE scrub</div>
</div>
<div class="arch-node arch-node--muted">
<div class="arch-node-name">M4-GPU-F2 / F3 Vulkan</div>
<div class="arch-node-desc">Headless compute + swapchain park layer (staged, pre-silicon)</div>
</div>
<div class="arch-node arch-node--muted">
<div class="arch-node-name">P2A-F4 VFIO Cross-Kexec</div>
<div class="arch-node-desc">Live passthrough AD103 KVM guest across bare-metal host kexec</div>
</div>
</div>
</div>
</div>

---

## Act I — Teaching Kernel `#11` and AMD-Vi Not to Murder a Live GPU (`M2 PCI-LUO`)

Upstream `CONFIG_PCI_LIVEUPDATE` development is mostly tested on Intel VT-d datacenter servers with built-in drivers. Trying to pass an out-of-tree Rust GPU driver across `kexec` on a consumer AMD X570 motherboard surfaced four distinct kernel walls before `nvidia_rs.ko` could even retrieve its first handover blob.

### Three Linux `7.4` Kernel Patches (`#11`, Clang `23.1.7` ThinLTO)

1. **Modular LUO exports and unconditional bootmem safety (`36db2a13053`):** Exported `liveupdate_enabled`, the six FLB lifecycle symbols, and `pci_liveupdate_is_outgoing` so out-of-tree modules can participate in PCI-LUO handover and detect frozen outgoing state during `.shutdown()`. Also enforced `kho_bootmem_overlap()` unconditionally in `kho_preserve_folio()` and `kho_preserve_pages()`, not just under `CONFIG_KEXEC_HANDOVER_DEBUG`.
2. **Guarding live bridges and BARs on incoming enumeration (`b15ae9ceaec`):** Standard PCI boot enumeration assumes devices start cold — it clips bridge windows, toggles `PCI_COMMAND_INTX_DISABLE`, and writes `0xffffffff` to `PCI_PREF_BASE_UPPER32` to size prefetchable windows. Doing any of that to a live preserved GPU or its upstream bridge drops transactions mid-flight. The patch skips `pci_setup_bridge()`, marks claimed BARs and bridge windows `IORESOURCE_PCI_FIXED` in `arch/x86/pci/i386.c`, and skips both the `INTx` toggle and the destructive `0xffffffff` 64-bit upper-window probe on incoming preserved bridges.
3. **Lazy per-session LUO file deserialization (`5d86ef84f98`):** This was the subtle out-of-tree killer. Previously, opening `/dev/liveupdate` for the *very first* session (`systemd 262`'s early-boot `memfd-v2` restore) triggered a global `luo_session_deserialize()` across *every* preserved session. Because `nvidia_rs.ko` isn't loaded during early initramfs/boot, the `nvidia-rs-gpu-v1` file handler wasn't registered yet — global deserialization hit `-ENOENT` and permanently latched `-EIO` on the session. Deferring `luo_file_deserialize()` into per-session `luo_session_retrieve()` lets early boot unwind cleanly on `-ENOENT` without touching the preserved KHO blocks, so once `insmod nvidia_rs.ko` registers `nvidia-rs-gpu-v1`, retrieval succeeds immediately.

### AMD-Vi Passthrough DTE Preservation (`b24302a608e`)

Even with PCI BARs untouched, an incoming AMD kernel initializes a fresh AMD-Vi Device Table and points `MMIO_DEV_TABLE_OFFSET` at it — blocking DMA for every endpoint until the IOMMU core attaches it later in boot. For a live preserved GPU under `iommu=pt`, that window is lethal.

We implemented `amd-iommu-luo-v1` (`0001-iommu-amd-luo-dte.patch`):
- **Strict outgoing validation:** Registers an abortable `liveupdate_register_reboot_cb()` that walks outgoing preserved endpoints via `pci_liveupdate_walk_outgoing()`. It skips preserved bridges and refuses kexec if any preserved endpoint is untrusted, non-identity-domain, has active ATS/PRI/PASID/GCR3 state, has a non-passthrough live hardware DTE, or shares a requester ID / IVRS alias with an unpreserved device. Validated `(segment, bdf)` targets are serialized into an exact 4 KiB page-aligned KHO blob guarded by magic, ABI version, per-entry `AMD_IOMMU_LUO_FLAG_PASSTHROUGH`, and IEEE 802.3 CRC32.
- **Zero-window incoming restore:** In `early_amd_iommu_init()` (requiring `kho=on liveupdate=on iommu=pt`, non-SNP), the incoming kernel pre-populates passthrough DTEs (`V=1, TV=1, Mode=0, IR=1, IW=1`) for `0000:09:00.0` and its IVRS alias *before* `early_enable_iommus()` writes `MMIO_DEV_TABLE_OFFSET`, and reinforces them in `init_device_table_dma()` without reopening explicitly blocked DTEs.
- **Offline verification:** 10/10 audit-hardened unit test suites PASS; full ThinLTO `vmlinux` link (`checkstack.pl` max `192 B` vs `512 B` limit).

On boot, AMD-Vi now greets us in early kernel init before root is even mounted:

```text
Dec 23 18:47:09 cachyos kernel: AMD-Vi: LUO preserved passthrough DTE for 0000:09:00.0
Dec 23 18:47:09 cachyos kernel: AMD-Vi: LUO: armed KHO subtree 'amd-iommu-luo-v1' for passthrough DTE preservation
```

### `M2 PCI-LUO` Passes 4/4 Falsifiers on Bare-Metal AD103

With Kernel `#11` running and `nvidia_rs.ko` (`6c4cedc` → `f667f2b6...`) preserving the `155,189,248 B` GSP SR buffer, `50.8125 MiB` FBSR pages, and a `116,488 B` KHO handover blob (`blob_phys=0x1a90a0000`), we ran the immutable `M2-F1..M2-F4` cross-kexec silicon gate (`af794415 -> 30f4ab87`, `init_on_free=1`):

| Falsifier | Verified Bare-Metal Silicon Result (`m2-silicon-report.json`) | Verdict |
|---|---|---|
| **`M2-F1` (Preserve + Abort)** | Live abort/unpreserve test passed (`sr_cycles=0->1`, `279 ms` resume); outgoing `SR_SUSPEND` in **`135 ms`** (`state=7`, `wpr2_up=0`, `155,189,248 B` saved); incoming probe detected frozen handover and kept D0 | **PASS** |
| **`M2-F2` (Warm Retrieve)** | **`SR_RESUME` = `290 ms`** (budget `<= 400 ms`); **`retrieve_wall_ms` = `329.03 ms`** (budget `<= 500 ms`); **`firmware_request_count_total = 0`** (live-probed: zero `gsp_ga10x.bin` / `ucodes_ga10x.bin` reads!) | **PASS** |
| **`M2-F3` (Live GPU Proof)** | Identical UUID `GPU-08ba8473-30ac-3fc3-1612-980241659e35`, `nvidia-smi` OK, `MC_GET_ARCH_INFO` `0x190/0x3/0xa1`, CUDA H2D/D2H round-trip `True`, post-handover in-place SR (`139 / 291 ms`), clean `rmmod` under `init_on_free=1` + cold `insmod` OK | **PASS** |
| **`M2-F4` (Faults & Integrity)** | **`0` IOMMU faults, `0` Xids, `0` splats, `0` quarantines**; offline negative integrity suites `test_kho_dma_lifecycle` (`848/848`) + `test_luo_adapter` (`1714/1714`) PASS | **PASS** |

The RTX 4070 Ti SUPER had crossed a bare-metal Linux `kexec` warm, in D0, with zero firmware reads off disk, in `290 ms`.

---

## Act II — The War Story: `0xbad0fb4d`, `Xid 109`, and the L3 Dirty-Zero / PCIe No-Snoop Ghost (`Xid 38`)

`M2` proved a headless CUDA memcpy worked right after warm resume. The moment we pointed real 3D/compute graphics channels (Xorg, Hyprland, and concurrent GR0 workers) at the warm-resumed GPU, **everything exploded** — first `Xid 109` (CTX SWITCH TIMEOUT), then a poisoned BAR1 page directory that froze GSP-RM solid, and finally an intermittent **`Xid 38`** (`550 ms` FECS watchdog timeout) that haunted four consecutive boots.

Peeling back that failure stack took eleven commits on real AD103 silicon (`25b0e3a` through `b037c8d`). Three real bugs fell first, clearing the fog around the fourth:

1. **Sysmembar ownership (`25b0e3a`):** Turing/Ampere/Ada have one owner at a time for `NV_UFLUSH_FB_FLUSH` (`0x70000`), and while GSP-RM is running, that owner is GSP-RM — not the host CPU. `nvidia_rs` was still poking `0x70000` directly and forgetting to reprogram the sysmem flush page after `SR_RESUME`. Switching to GSP control `0x2080_0a70` (`kbusSendSysmembarSingle_KERNEL`) and reprogramming the flush buffer post-resume matched OpenRM `620.85.02`.
2. **Stale BAR1 TLB and the `0xbad0fb4d` runaway (`4ac7263`, `ca41611`):** On boot `d31c34a2`, `pde_child` read `0xbad0fb4dbad0fb4d` through BAR1 after `SR_RESUME`, mistook the hardware error word for a page-table address, wrote `0xb4dbad0f` into the BAR0 PRAMIN window, and fired page-table writes into the void until GSP-RM stopped responding — and the adoption path still waited out four timeouts and returned `0`! Invalidating all TLBs (`tlb_invalidate(0)`) before the first page-table touch, validating every PDE child address (`valid_pde_child_addr`), verifying BAR0 window readback, and making the first RPC timeout fatal during adoption closed that entire failure class.
3. **GR0 global buffers vs. golden context capture (`1f773c5`, `3ae6f01`, `1327b1f`, `5d9876c`):** Boot `5cd1a7d8` taught us that GSP-RM *preserves* initialized GR global buffers `9/10/11` across `SR_RESUME` and rejects `bInitialize=1` with `NV_ERR_INVALID_ARGUMENT` (`0x1f`), while expecting the driver to recapture the golden context (`golden_done = false`) and map `FECS_EVENT` (buffer 9) read-write (`1327b1f`). Even after matching OpenRM's exact `kceStateLoad_GP100` (`CE_UPDATE_CLASS_DB` → `CE_UPDATE_PCE_LCE_MAPPINGS_V2` → `CE_UPDATE_CLASS_DB`) and eager post-scrubber golden capture (`5d9876c`), boot `25c582e1` still threw `Xid 38` five times in a row.

### Catching the Ghost on the Memory Bus (`b037c8d`)

Commit `5d9876c` had added one crucial piece of instrumentation: a read-only 64-bit hash over all `0x32d0` (`13,008`) pages (`50.8125 MiB`) of `sr_fbsr_pages` — computed right before `kexec` and recomputed right after `kexec` before handing the pages back to GSP-RM.

On boot `9a8b7907 -> eb7cec8a`, the logs dropped the smoking gun directly into `dmesg`:

```text
# Boot -14 (9a8b7907, pre-kexec)
nvidia_rs 0000:09:00.0: ga10x: pci-luo: pre-kexec sr_fbsr_pages hash64 (hash64, host_pages, gsp_pages) 9395300dcb8e9b96 32d0 32d0 0

# Boot -13 (eb7cec8a, 15 seconds later, post-kexec — SAME PHYSICAL PAGES!)
nvidia_rs 0000:09:00.0: ga10x: pci-luo: post-kexec sr_fbsr_pages hash64 (hash64, host_pages, gsp_pages) e8f9192c92f2b2f2 32d0 32d0 0
nvidia_rs 0000:09:00.0: ga10x: GSP-RM: GR/FECS RC (xid<<32|pgraph_700, fecs_stat_9400, cur_ctx_9b00, mbox0_9800) 2600000081 990 803f2fc0 2
NVRM: Xid (PCI:0000:09:00): 38, pid=819, name=m4_f2_vk_comput, channel 0x0000000a 0000c997 00000000 00000000
```

**Physical RAM preserved by KHO had changed across a 15-second kexec.** Not a bit flip — silent partial corruption of GSP-RM's own saved FBSR state!

<div class="arch-scheme" role="region" aria-label="L3 dirty-zero versus PCIe No-Snoop FBSR DMA corruption mechanism under AMD SME">
<div class="arch-head">
<span class="arch-title">Root Cause // L3 Dirty-Zero vs. PCIe No-Snoop DMA (AMD SME)</span>
<span class="arch-meta-note">Caught on boot eb7cec8a · Fixed in b037c8d</span>
</div>
<div class="arch-steps arch-steps--4">
<div class="arch-step arch-step--sand">
<div class="arch-step-num">01 · ALLOCATE</div>
<div class="arch-node-name">WB __GFP_ZERO</div>
<div class="arch-node-desc">50.8 MiB allocated Write-Back; CPU zeroes sit <strong>dirty in L3</strong></div>
</div>
<div class="arch-step">
<div class="arch-step-num">02 · FBSR SAVE</div>
<div class="arch-node-name">PCIe No-Snoop DMA</div>
<div class="arch-node-desc">GSP-RM writes saved state straight to DRAM, bypassing L3</div>
</div>
<div class="arch-step arch-step--coral">
<div class="arch-step-num">03 · KEXEC WBINVD</div>
<div class="arch-node-name">Stale L3 Evicts</div>
<div class="arch-node-desc"><code>relocate_kernel_64.S</code> flushes dirty zeros over DRAM → <code>Xid 38</code></div>
</div>
<div class="arch-step">
<div class="arch-step-num">04 · FIX (b037c8d)</div>
<div class="arch-node-name">CLFLUSHOPT + Verify</div>
<div class="arch-node-desc">Flush/invalidate L3, match uncached flag, fail closed on hash</div>
</div>
</div>
</div>

The mechanism was crystal clear once we checked OpenRM `620.85.02`:
- OpenRM allocates `hGspHeapSysMemHandle` (`mem_mgr_pwr_mgmt.c:392`) and `pSRMetaDescriptor` (`kernel_gsp_tu102.c:1153`) as **`NV_MEMORY_UNCACHED`**.
- `nvidia_rs` had allocated those `50.8125 MiB` of `sr_fbsr_pages` as normal Write-Back `__GFP_ZERO` pages without flushing the CPU caches. Zeroing 50.8 MiB left **dirty zero cachelines sitting in Ryzen 5800X's L3 cache**.
- During `SR_SUSPEND`, GSP-RM wrote its FBSR image directly to physical DRAM using **PCIe No-Snoop DMA** — deliberately bypassing CPU cache snooping because it expected uncached memory.
- Then our pre-kexec CPU hash read mixed stale L3 zeros with DRAM, and moments later `kexec`'s `relocate_kernel_64.S` executed **`wbinvd`** (AMD SME cache flush before kernel jump), evicting every remaining dirty-zero L3 line straight over GSP-RM's saved FBSR pages in DRAM!

Commit `b037c8d` killed it permanently: flush and invalidate `gsp_pages` and `gsp_radix3` with `CLFLUSHOPT + mb()`, synchronize `sr_meta` with `sync_for_device` / `sync_for_cpu`, match OpenRM's `NVOS02_FLAGS_COHERENCY_UNCACHED` (`0x4800_0010`), and **fail closed** in `adopt_all_kho_buffers()` if the post-kexec `sr_fbsr_pages` hash ever disagrees with the KHO-recorded pre-kexec hash.

**Result on bare-metal AD103 silicon:** **8-for-8 consecutive bit-exact `sr_fbsr_pages` matches** across all `13,008` pages (`0x32d0`) across every single PCI-LUO kexec since `b037c8d` landed (`25e8e976...`, `fc9585fe...`, `8791762e...`, `1f0fd3dd...`, `8017dff5...`, `d2fb12c4...`, `b3303eeb...`, `c2e1b092...`), **`0` Xid 38s, `0` Xid 109s**, and `2/2` post-kexec GR0 compute+CTXSW smoke workers passing on every single boot.

---

## Act III — Zero-Copy GPU VRAM Across Live Kexec (`M4-GPU-F1` + `M4-GPU-F4`)

In Part 1, `CUDA-F2` carried `64 MiB` of VRAM across kexec by having `cuda_plugin.so` copy VRAM out to host RAM before kexec and copy it back afterward. At 64 MiB that's invisible; at 12 GiB of model weights or scene geometry, copying VRAM twice over PCIe dominates downtime and requires 12 GiB of spare host RAM.

**Milestone M4** turns GPU checkpointing inside out: **leave the client's VRAM resident on the GPU across the kernel swap.**

### How Zero-Copy VRAM Survival Works

1. **`nvidia_rs` ABI v2 + CE Scrubber Carve-Out (`1985830` → `07abd9e`):** Evolved the PCI-LUO KHO blob to ABI v2 (`144 B` header, `FLAG_HAS_CLIENT_SECTION`, Castagnoli CRC32C) and added `'L'` ioctls (`CLIENT_QUIESCE`, `CLIENT_EXPORT`, `CLIENT_BIND_FD`, `CLIENT_ARM_VMA_FD`, `CLIENT_RESUME`, `CLIENT_ABORT_DETACHED`). On the incoming kernel, `nvidia_rs` restores preserved `CLIENT_SECTION` `Backing::Video` extents into `ControlNode` *before* calling `publish_facts()` → `start_client_heap_scrub()`. When the incoming **COPY4 CE scrubber** zeroes the free client VRAM heap, it skips 100% of the preserved client's extents while still scrubbing every free gap around them.
2. **`criu-nvrs-drm-plugin.so` (CRIU `4.3.1`, 9 hooks, `150/150` ASan/UBSan offline tests):** During `criu dump`, the plugin freezes the GPU client via `NV_RS_IOCTL_CLIENT_QUIESCE(FREEZE)` and writes only `NVRSCKP1` / `NVRSEFD1` metadata protected by Castagnoli CRC32C — **zero bytes of VRAM**. On restore, it verifies the CRC32C (rejecting any 1-bit flip with `-EIO`), validates live GPU UUID and `state == ACTIVE`, rebinds `/dev/nvidiactl` + `/dev/nvidia0` FDs, re-arms BAR1 and `0x3e` sysmem VMAs, and resumes the client. Every unsupported surface (`/dev/nvidia-uvm`, `/dev/nvidia-modeset`, `/dev/dri/card*`, lingering `dmabuf`/`syncobj`, or `0x71` pinned userpages) fails closed with `-ENOTSUP`.

### Three Real-World Bugs Caught Before the Green Run

Dogfooding M4 on live silicon caught three bugs no offline unit test ever triggered — including the reason my terminal agent kept getting suspended during kexec:

1. **Lazy-OOT retrieval mismatch (`luo-m4-post-kexec.sh`):** Early boot under Kernel `#11`'s lazy deserialization leaves `fdcount luo-gpu-stash == 0` until `insmod nvidia_rs.ko` runs, then retrieves via `/dev/liveupdate`. Our first post-kexec script still asserted `fdcount == 1` and matched `via=dev-liveupdate` (missing the leading `/`), bailing right *after* the GPU had already retrieved `CLIENT_SECTION` cleanly.
2. **`NEXT_LUO_OWNER_ID` counter collision (`07abd9e`):** When that script bug exited early on boot `6b10853b`, Boot `-1`'s restored client (`luo_owner_id = 1`) stayed orphaned in `DETACHED.groups[0]`. Fresh module load had reset `NEXT_LUO_OWNER_ID = 1` without advancing past KHO-restored IDs. The next M4 run handed the new worker `luo_owner_id = 1` in slot 1, collided with orphaned slot 0 on `find_slot()`, returned `-EOPNOTSUPP`, and rolled back cleanly. Advancing `NEXT_LUO_OWNER_ID` past every restored ID, allocating via `alloc_unique_luo_owner_id()` (`512/512` kernel-unit tests PASS), and adding best-effort `ABORT_DETACHED` cleanup in `finish()` eliminated both the leak and the collision.
3. **Why `agy` showed `[1] + 636 suspended (signal)` after kexec:** My live terminal agent inside `luo-tmux` wasn't crashing — `zsh` was job-control suspending it into `%1` (`fg` resumed it). Every CRIU `thaw()` script walked `/proc/[0-9]*` in lexicographic order, sending `SIGCONT` to lower-PID parent `zsh` *before* higher-PID foreground child `agy`. In Linux `kernel/signal.c:925-939`, waking `zsh` first let `waitpid` observe `SIGNAL_STOP_STOPPED` still set on its foreground child and immediately yank it into background stop. Reversing thaw into **child-first depth waves** (waiting for each depth wave to leave `State: T/t` before continuing its parent) across all five thaw scripts kept `agy` alive in the foreground across every subsequent kexec.

### `M4-GPU-F1` + `M4-GPU-F4` Pass on Live Bare-Metal Kexec (`05b3facd -> 2eb6e653`)

`m4_f1_rm_worker` allocated **two 64 MiB** (`134,217,728 B` total) `NV01_MEMORY_LOCAL_USER` (`0x40`) VRAM objects **A** and **B** plus `64 KiB` of `0x3e` sysmem via raw OpenRM escapes, filled VRAM **A** over BAR1 with SplitMix64 PRNG (holding zero host copy), computed FIPS 180-4 SHA-256 `H0` / `H0_SYS`, and crossed a live bare-metal `kexec` (`init_on_free=1`, `kho_exec=true`):

```text
# Incoming Boot 2eb6e653 (M4-GPU-F1): notice CE scrubber bytes 0x3d98b0000 (11 chunks)
# vs normal boot 0x3e18b0000 (10 chunks) — exact 0x8000000 (128 MiB) carved around client VRAM!
nvidia_rs 0000:09:00.0: ga10x: pci-luo: post-kexec sr_fbsr_pages hash64 (post_hash, expected_hash, host_pages, nonzero_pages) 8791762e62db4285 8791762e62db4285 32d0 17b
nvidia_rs 0000:09:00.0: ga10x: CE scrubber active (engine, class, chid, token) b c7b5 8 10008
nvidia_rs 0000:09:00.0: ga10x: CE scrubber: client heap zero queued, allocs wait for its chunks (bytes, chunks, last seq, base) 3d98b0000 11 12 4950000
luo-gpu-stash-runner: RETRIEVE_OK session=m4-gpu0 bdf=0000:09:00.0 token=0xefd659494fdd2fae via=/dev/liveupdate fdstore_removed=0 retrieve_wall_ms=510.99 sr_last_resume_ms=294
```

| Verification Metric (`m4-silicon-report.json`) | Measured Bare-Metal Result (`05b3facd → 2eb6e653`) |
|---|---|
| **VRAM Preserved vs. CRIU Image Size** | **`134,217,728 B` (`128 MiB`)** in **`202,773 B` (`198 KiB`)** CRIU image (**`661×` smaller**, `0 B` VRAM copied) |
| **CE Scrubber Carve-Out** | `0x3e18b0000` (10 chunks) → **`0x3d98b0000` (11 chunks)** = exact **`128 MiB`** (`0x8000000`) skipped |
| **VRAM A & Post-Kexec Copy A → B SHA-256** | `H0 == H1_A == H1_B` (`98158ce9...00b7974`), **`MISMATCH_BYTES_A=0`**, **`MISMATCH_BYTES_B=0`** |
| **64 KiB `0x3e` Sysmem SHA-256** | `H0_SYS == H1_SYS` (`66ee0fbc...d3004`), **`MISMATCH_BYTES_SYS=0`** |
| **Live RM & Firmware Discipline** | `RM_LIVE_CHECK=PASS`, `UUID_MATCH=YES`, `sr_last_resume_ms=294`, `firmware_requests=0` |
| **Fault Audit** | **`0` Xids, `0` IOMMU faults, `0` kernel splats**, all 3 displays live, `agy` alive in foreground |

*(Honest scope: `M4-GPU-F1` raw-RM zero-copy and `M4-GPU-F4` fail-closed/integrity safety are proven cross-kexec on silicon. `M4-GPU-F2` headless Vulkan compute and `M4-GPU-F3` windowed Vulkan swapchain park are built and offline-tested, queued for Part 3.)*

---

## Act IV — Seamless Display Takeover (`M3`) and 68 ms Zero-Xorg Autologin

With the GPU and its VRAM crossing `kexec` warm, the remaining visual scar was the display pipeline: a 3-second `Flip event timeout on head 0` stall on shutdown, a 9-second SDDM Xorg login prompt that blanked monitors anyway, and the single biggest unanswered question in the entire project:

**Does NVIDIA's closed `gsp_ga10x.bin` (`620.85.02`) blank `NVDisplay v04_02` scanout when you send `SR_SUSPEND`, or do the display heads keep ticking?**

### Killing the 3-Second Head-0 Flip Timeout (`f36375c`, `M3-F2` 7/7 PASS)

First we fixed the 3.00-second `Flip event timeout on head 0` that had been showing up on modeset teardown (`baseline-2026-12-23.md`). During `KickoffModesetUpdateState`, `nvidia-modeset` freed Head 0's `0x7e` `CompletionNotifierEvent` right as hardware asserted `NV_PDISP_FE_EVT_STAT_AWAKEN_WIN` (`0x611858`). Either `nvRmApiFree` beat `ga10x_thread` to `nv_rs_rmapi_lock` and deleted the event without draining `awaken_win_pending`, or `cancel_kernel_cb` zeroed the already-queued callback before dispatch.

Commit `f36375c` introduced a lock-decoupled `FAST_DISP_AWAKEN` dispatch table plus a synchronous `flush_disp_awaken_on_free` path on `RM_FREE` that polls and W1C-clears `0x611858`/`0x61185c`, synchronizes with hard-IRQ `ack_disp`, and invokes any pending completion after releasing locks. Alongside `f6996ce` (wiring `0x2080_3d03` GPU HDA dynamic power, `0x0073_012d` hotplug, and `0x0073_136a` DP MSA V2), **`Flip event timeout` dropped to `0` across 7 consecutive boots (`-7..-1`)**, clearing the `M3-F2` (`5/5`) falsifier.

### `M3-F0`: Probing Closed GSP on Live AD103 Silicon

Because Kernel `#11` enables `CONFIG_IO_STRICT_DEVMEM=y` (blocking userspace `mmap` of BAR0 while `nvidia_rs` owns the device), we added a strictly root-only (`0400 + CAP_SYS_ADMIN`) read-only sysfs attribute `disp_bar0_ro` (`7ba9152`) restricted to `NV_PMC_BOOT_0/42` and the NVDisplay aperture `[0x610000..0x6F1FFC]`.

Then `m3_disp_scanout_probe` sampled live `NV_PDISP_FE_CORE_HEAD_STATE`, `RG_DPCA` (`50 ms` line/frame deltas), armed raster timings at `0x00688000`, and `SOR_DP_LINKCTL` across four phases: live desktop (`t0-live`), after arming `PRESERVE_HW` + `rmmod nvidia_drm nvidia_modeset` (`t0-before`), **while `SR_SUSPENDED` with `wpr2_up=0`** (`t1-suspended`), and after `SR_RESUME` (`294 ms`, `t2-resumed`).

**Verdict (`m3-f0-silicon-report.json`): `M3_F0_BRANCH_A_SCANOUT_SURVIVED`.**
- **`3/3` active heads survived** (`blanked_heads=0`), staying `AWAKE` with advancing `RG_DPCA` scanout counters across `SR_SUSPEND` (`150 ms`, `155,189,248 B` saved) and `SR_RESUME` (`294 ms`).
- **`2/2` DisplayPort links (`SOR0`, `SOR1`) stayed locked** (`dp_link_enabled=true`, `dp_tpg_active=0x50505050` normal video, `training_pattern=0`).
- **`0` fatal faults.** Closed NVIDIA GSP firmware keeps AD103 display scanout alive across `SR_SUSPEND` → `SR_RESUME`.

### Wiring Zero-Xorg Seamless Takeover (`open-gpu-kernel-modules` + One-Shot LUO Autologin)

Proving scanout survives inside GSP was half the battle; stopping Linux, `nvidia-drm`, SDDM, and Hyprland from blanking it on the way out or clobbering it on the way in took four commits on `open-gpu-kernel-modules` (`d2d1ce63` → `56deb769`) plus a security-hardened PAM gate (`autologin-gate`):

1. **Evict `simpledrm`, keep `fbdev` away (`5fb5b113`):** Our first seamless kexec inherited all 3 heads (`mode_id=793..795`) — then gave a black screen after login because skipping `drm_client_setup()` had also skipped `drm_aperture_remove_conflicting_pci_framebuffers()`. `simpledrm` stayed on `/dev/dri/card0`, and Hyprland tried to render to `simpledrm` instead of `nvidia-drm` (`card1`). Fixed to always evict boot framebuffers while skipping only fbdev console takeover.
2. **Separate incoming takeover from outgoing quiesce (`5fb5b113`, `fb910174`):** Bumped the seamless KAPI ABI `1 → 2` (`isKexecQuiesceArmed()`) so booting with `seamless_kexec_display=1` never permanently latched outgoing handover when SDDM exited; added `nv_crtc->inherited_unflipped` to absorb unsolicited empty-queue awaken events on inherited windows (`WARNING: nv_flip == NULL`); and guarded `nv_drm_atomic_apply_modeset_config()` so once `seamless_kexec_quiesce` is armed, neither compositor teardown nor `drm_atomic_remove_fb()` can blank live heads.
3. **Sync all inherited CRTCs on the first atomic commit (`56deb769`):** On Boot `-2`, when Hyprland changed `DP-1` from `3840×1080` to `5120×1440`, NVKMS still had `modesetOwnerOrSubOwnerChanged=TRUE` and quietly turned off unrequested `DP-2` while `nvidia-drm` still advertised `DP-2` active at `1920×1080`. Aquamarine saw `modeDiffers=false`, omitted `mode_id`, got `-EINVAL`, and fell back to `1600×900` — leaving a `320 px` mouse dead-zone between monitors. Pulling all active inherited CRTCs into the first modeset inside `nv_drm_atomic_check()` keeps DRM and NVKMS in lockstep.
4. **One-Shot HMAC-Verified LUO Autologin + `DisplayServer=x11-user` (`autologin-gate`, `111/111` tests PASS):** Stock SDDM spawned `/usr/bin/X` (`1.15–1.48 s`), grabbed DRM sub-ownership (`disable_all()`, blanking the inherited CRTCs), and waited `7.6 s` for a password.
   - We built `pam_luo_kexec.so` + `luo-autologin-ctl` (`111/111` contrastive security tests in `SECURITY-AUDIT.md`, `-fvisibility=hidden` exporting only the 6 `pam_sm_*` hooks): a 256-bit `getrandom(2)` key lives *strictly* inside a volatile `/dev/liveupdate` `memfd` (never written to disk), requires host PID 1 + unlocked `seat0` (`hyprctl -i 0 locked == false`, zero locker processes, `loginctl` verified) to arm, verifies real KHO evidence + changed `boot_id` + `CLOCK_BOOTTIME <= 60 s` + wall-clock TTL `<= 60 s` + OpenSSL `HMAC-SHA256` against `/proc/cmdline` `luo.autologin=<hex>`, and atomically `unlinkat()`s + zero-wipes both runtime files before returning `PAM_SUCCESS` (8-way concurrent race: 1 permit / 7 deny; cold boots and locked screens always hit the normal password prompt).
   - Writing `[General]\nDisplayServer=x11-user` into the transient one-shot `/run/luo-kexec/sddm-autologin.conf` makes SDDM skip `/usr/bin/X` altogether and launch `hyprland-fork-uwsm.desktop` straight onto VT 1 over `/dev/dri/card1`.

### Live Zero-Xorg Seamless Kexec (`Boot -3 -> -2`, `27ac2d12 -> 9235727f`)

On the **3rd consecutive back-to-back PCI-LUO hop** (`sr_cycles=3`), the full chain fired end-to-end on bare-metal AD103:

```text
Dec 23 18:47:13 archbox kernel: nvidia_rs 0000:09:00.0: ga10x: pci-luo: post-kexec sr_fbsr_pages hash64 (post_hash, expected_hash, host_pages, nonzero_pages) b3303eeb1395dab1 b3303eeb1395dab1 32d0 17c
Dec 23 18:47:13 archbox kernel: nvidia_rs 0000:09:00.0: ga10x: gsp-sr: SR_RESUME complete (ms, cycles, d3hot, wpr2_hi) 12a 3 1 3ff6e00
Dec 23 18:47:14 archbox kernel: nvidia-modeset: GPU:0: Seamless kexec takeover: inherited active head 1 (3840x1080@119.999Hz, pclk=565590000Hz, dpy=0x200, windowsAligned=1)
Dec 23 18:47:14 archbox kernel: nvidia-modeset: GPU:0: Seamless kexec takeover: inherited active head 2 (1920x1080@60.000Hz, pclk=148500000Hz, dpy=0x800, windowsAligned=1)
Dec 23 18:47:14 archbox kernel: nvidia-modeset: GPU:0: Seamless kexec takeover: inherited active head 3 (3840x2160@60.000Hz, pclk=594000000Hz, dpy=0x100, windowsAligned=1)
Dec 23 18:47:14 archbox kernel: [drm] [nvidia-drm] [GPU ID 0x00000900] Seamless kexec takeover: adopted CRTC head 0 (3840x1080, mode_id=793, dpy=0x200)
Dec 23 18:47:14 archbox kernel: [drm] [nvidia-drm] [GPU ID 0x00000900] Seamless kexec takeover: adopted CRTC head 1 (1920x1080, mode_id=794, dpy=0x800)
Dec 23 18:47:14 archbox kernel: [drm] [nvidia-drm] [GPU ID 0x00000900] Seamless kexec takeover: adopted CRTC head 2 (3840x2160, mode_id=795, dpy=0x100)
Dec 23 18:47:14 archbox kernel: [drm] [nvidia-drm] [GPU ID 0x00000900] Seamless kexec takeover: evicted conflicting boot framebuffer and skipped fbdev console takeover
Dec 23 18:47:15.764511 archbox sddm[886]: Initializing...
Dec 23 18:47:15.767275 archbox sddm[886]: Display server started.
Dec 23 18:47:15.780674 archbox sddm-helper[928]: pam_luo_kexec(sddm-autologin:auth): luo-kexec one-shot autologin PERMITTED and atomically consumed for user=alex
```

- **Zero `/usr/bin/X`, zero password prompt:** SDDM ready (`49.59 ms`) + `pam_luo_kexec` autologin (`18.36 ms`) = **`67.95 ms`** total (down from `1,483.16 ms` Xorg greeter + `7,611.48 ms` password wait on Boot `-4`).
- **3/3 heads inherited & adopted** (`mode_id=793..795`, `simpledrm` evicted, `/dev/dri/` = `card1` + `renderD128` only).
- **Full state preserved across 9 FDStore entries:** `SR_RESUME=298 ms`, `1,062.7 MiB` `luo-tmux` + `2.98 MiB` `luo-pipewire` + `64 MiB` `luo-warmcache`, `2/2` GR0 compute+CTXSW PASS, **`0` flip timeouts, `0` Xids, `0` IOMMU faults, `0` splats**.

---

## The Honest Final-Hop Discovery: `5120×1440@240Hz` Is a 2-Head DSC Mode

On Boot `-2`, `northstar_profile.py` exposed one obvious `6.0 s` idle stall: `uwsm` sat waiting for `graphical.target` (`18:47:16.09 -> 18:47:22.44`) because `luo-criu-restore-boot.service` was `Type=oneshot` under `multi-user.target`, blocking `graphical.target` until PipeWire finished restoring. Switching it to `Type=exec` (and extending `luo-tmux-shell --attach` wait to `8 s`) let Hyprland boot in parallel with CRIU restore.

Then we took **Hop #4 (`9235727f -> f75716ec`, `sr_cycles=4`)** — our first true seamless-to-seamless hop with `fb910174` + `56deb769` live in RAM so `fbdev` never downgraded `DP-1` from `5120×1440@240Hz` down to `3840×1080` on teardown.

Half of Hop #4 was our cleanest run yet:
- **8-for-8 bit-exact `sr_fbsr_pages`** (`c2e1b092471042c8`, `SR_RESUME=297 ms`, `0` Xids, `0` IOMMU faults, `0` flip timeouts).
- **Zero-Xorg autologin** hit **`66.11 ms`** (`49.07 ms` SDDM + `17.04 ms` `pam_luo_kexec`).
- **`Type=exec` slashed `Login → Hypr ready` by `6.07 s`**: from **`8,263.78 ms`** on Boot `-2` down to **`2,196.03 ms`** on Boot `-1`!

And then carrying native **`5120×1440@240Hz` DSC** straight across `kexec` revealed a hardware fact our earlier `3840×1080` runs had hidden:

```text
Dec 23 18:59:37 archbox kernel: nvidia-modeset: GPU:0: Seamless kexec takeover: inherited active head 0 (2560x1440@239.999Hz, pclk=970710000Hz, dpy=0x200, windowsAligned=1)
Dec 23 18:59:37 archbox kernel: nvidia-modeset: GPU:0: Seamless kexec takeover: inherited active head 1 (2560x1440@239.999Hz, pclk=970710000Hz, dpy=0x200, windowsAligned=1)
Dec 23 18:59:37 archbox kernel: nvidia-modeset: GPU:0: Seamless kexec takeover: inherited active head 2 (1600x900@60.000Hz, pclk=108000000Hz, dpy=0x800, windowsAligned=1)
Dec 23 18:59:37 archbox kernel: nvidia-modeset: GPU:0: Seamless kexec takeover: inherited active head 3 (3840x2160@29.969Hz, pclk=296700000Hz, dpy=0x100, windowsAligned=1)
Dec 23 18:59:37 archbox kernel: [drm] [nvidia-drm] [GPU ID 0x00000900] Seamless kexec takeover: head 0 hardware timings (2560x1440, pclk=970710000Hz, dpy=0x200) did not match any validated connector mode; failing closed
Dec 23 18:59:37 archbox kernel: [drm] [nvidia-drm] [GPU ID 0x00000900] Seamless kexec takeover: head 1 hardware timings (2560x1440, pclk=970710000Hz, dpy=0x200) did not match any validated connector mode; failing closed
Dec 23 18:59:37 archbox kernel: [drm] [nvidia-drm] [GPU ID 0x00000900] Seamless kexec takeover: adopted CRTC head 2 (1600x900, mode_id=793, dpy=0x800)
Dec 23 18:59:37 archbox kernel: [drm] [nvidia-drm] [GPU ID 0x00000900] Seamless kexec takeover: adopted CRTC head 3 (3840x2160, mode_id=794, dpy=0x100)
```

AD103 drives `5120×1440@240Hz` using **2-head mode** — splitting the panel across **Head 0 AND Head 1**, each scanning `2560×1440@239.999Hz` at `pclk=970.71 MHz` onto the exact same display ID (`dpy=0x200`). `nvidia-modeset` inherited all four hardware heads cleanly, and `nvidia-drm`'s strict single-head mode matcher did exactly what our fail-closed contract required: refused to adopt half-width `2560×1440` hardware timings against a `5120×1440` connector mode. A minute later, the unadopted 2-head display channel hit `nvidia-modeset: ERROR: GPU:0: Error while waiting for GPU progress: 0x0000c67e:6`, requiring a cold reboot.

### Waterfall Evolution Across Bare-Metal Hops (`northstar_profile.py`)

| Metric (Exact Microsecond Journal Math) | Baseline (`#10`, Cold GPU + Xorg) | Boot `-4` (`#11`, PCI-LUO + Xorg) | Boot `-2` (`#11`, Zero-Xorg + `oneshot`) | Boot `-1` (`#11`, Zero-Xorg + `Type=exec`) |
|---|---:|---:|---:|---:|
| **M2 GPU Retrieve (`SR_RESUME`)** | *(cold boot)* | `533.77 ms` (`302 ms`) | `530.83 ms` (`298 ms`) | `533.27 ms` (`297 ms`) |
| **SDDM → Greeter Ready** | *(Xorg)* | `1,483.16 ms` | **`49.59 ms`** | **`49.07 ms`** |
| **Greeter → Login Auth** | `7,611+ ms` | `7,611.48 ms` | **`18.36 ms`** | **`17.04 ms`** |
| **Login → Hyprland Ready** | `2,399 ms` | `1,883.20 ms` | `8,263.78 ms` *(uwsm stall)* | **`2,196.03 ms`** *(−6.07 s)* |
| **CRIU `luo-tmux` Preserved** | `760.9 MiB` | `912.2 MiB` | `1,062.7 MiB` | `1,238.1 MiB` |
| **Head-0 Flip Timeouts / Xids / IOMMU Faults** | `1 / 0 / 0` | **`0 / 0 / 0`** | **`0 / 0 / 0`** | **`0 / 0 / 0`** *(2-head fail-closed)* |

*(Note: `northstar_profile.py` still records `sddm_stop_start -> sddm_started` as `17.8–21.4 s` because kernel jump + initramfs `switch-root` takes `~8.8 s` and `gpu_quiesce` + `systemd` teardown takes `~4–7 s`; with `M3` active, the monitors stay DP-synced across that gap rather than power-cycling, though the incoming CE scrubber still zeroes the old framebuffer VRAM until we carve out active scanout extents.)*

---

## Complete Part 2 Silicon Verification Ledger

| Milestone | Stack / Commits | Bare-Metal AD103 Silicon Result |
|---|---|---|
| **Kernel `#11` LUO + PCI Guards** | `36db2a13053`, `b15ae9ceaec`, `5d86ef84f98` | Lazy OOT LUO deserialize + live bridge/BAR guards; `init_on_free=1` |
| **AMD-Vi Passthrough DTE** | `b24302a608e` (`amd-iommu-luo-v1`) | `10/10` unit suites PASS; live `0000:09:00.0` DTE preserved across 8+ kexecs, `0` `IO_PAGE_FAULT`s |
| **`M2` PCI-LUO GPU Handover** | `nvidia_rs` `6c4cedc`..`f667f2b6` | **4/4 PASS** (`290 ms` `SR_RESUME`, `329.03 ms` retrieve, **`0` firmware reads**, `848/848` + `1714/1714` integrity) |
| **L3 Dirty-Zero / No-Snoop Fix** | `nvdriver` `25b0e3a`..`b037c8d` | **8-for-8 bit-exact `sr_fbsr_pages`** (`13,008` pages), **`0` Xid 38 / 109**, `2/2` GR0 compute+CTXSW PASS |
| **`M4` Zero-Copy GPU CRIU** | `nvdriver` `1985830`..`07abd9e`, `criu-nvrs-drm-plugin.so` | **`M4-GPU-F1` + `M4-GPU-F4` PASS**: **`128 MiB` VRAM in `198 KiB` CRIU (`661×`)**, exact `128 MiB` CE scrub skip, `0` mismatch bytes |
| **Child-First POSIX Thaw** | All 5 CRIU/kexec thaw scripts | Eliminated parent-first `SIGCONT` stop (`kernel/signal.c:925-939`); `agy` stays foreground across hops |
| **`M3-F0` & `M3-F2` Display Gates** | `nvdriver` `f36375c`, `f6996ce`, `7ba9152` | **`M3_F0_BRANCH_A_SCANOUT_SURVIVED`** (`3/3` heads, `2/2` DP links locked); **`0/7` flip timeouts** (`M3-F2` PASS) |
| **Zero-Xorg Seamless Kexec** | `open-gpu-kernel-modules` `d2d1ce63`..`56deb769` + `autologin-gate` | **`67.95 ms`** SDDM→Hyprland (`111/111` PAM security tests), `3/3` single-head CRTCs adopted; `2.20 s` `Login→Hypr` with `Type=exec` |

---

## Where Part 3 Starts

We crossed the hardest silicon walls in Part 2: live PCI-LUO on consumer AMD-Vi, bit-exact FBSR survival past Ryzen L3 and AMD SME, `128 MiB` of zero-copy VRAM inside a `198 KiB` CRIU image, and `68 ms` zero-Xorg autologin onto inherited CRTCs.

Four concrete, falsifiable engineering pieces remain before the daily workstation truly upgrades its kernel without blinking:

1. **2-head-mode DSC takeover (`5120×1440@240Hz`) + scanout framebuffer scrub carve-out:** Teach `nvidia-modeset` and `nvidia-drm` to merge paired 2-head hardware tiles (`2× 2560×1440` on `dpy=0x200`) into one inherited `5120×1440@240Hz` CRTC mode, and register the active scanout framebuffer extents in the same CE scrubber exclusion list that just protected M4's 128 MiB client heap so monitors hold the last desktop frame instead of scanning out newly zeroed black pixels.
2. **Shrinking the `8.8 s` kernel + initramfs jump:** Profile why `Kernel → switch-root` still spends `6.2 s` inside early boot on `archbox`.
3. **`M4-GPU-F2` & `M4-GPU-F3` (Vulkan Compute & Swapchain Park on Silicon):** Run the staged `VkLayer_LUO_checkpoint` compute worker and swapchain-parked windowed Vulkan client across bare-metal `kexec` with `0 B` VRAM copied.
4. **`P2A-F4` (Live VFIO AD103 Guest Across Host Kexec):** Combine Part 1's 5/5 `cpr-reboot` VFIO guest with Kernel `#11`'s live `kexec` so even bare-metal-hostile apps (browsers, Unreal Engine, Proton) cross a real host kernel upgrade without rebooting the guest.

That is where Part 3 starts.
