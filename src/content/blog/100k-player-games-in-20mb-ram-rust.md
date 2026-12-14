---
title: "How We Run 100,000-Player Encrypted Games in 18.6 MiB RAM on One Desktop — and How to Push Further"
seoTitle: "100k-Player Rust Games in 18.6 MiB RAM"
date: "2026-12-14"
description: "How we cut a 100,000-player encrypted Rust game server from 3.7 GiB to 18.63 MiB VmRSS on one Ryzen 7 5800X — plus where kernel, NIC, and io_uring limits go next."
tags: ["Rust", "Performance", "Networking", "QUIC", "TLS", "Linux", "Game Servers", "Systems Engineering"]
image: "./100k-player-games-in-20mb-ram-rust.webp"
faqs:
  - q: "How can a single desktop CPU handle 100,000 simultaneous encrypted game players?"
    a: "By eliminating per-connection async tasks, dropping rustls handshake state immediately after TLS 1.3 completion via dangerous_extract_secrets(), storing each live encrypted player in a 112-byte #[repr(C)] struct inside 8 shared-nothing epoll shards, and replacing O(N log N) leaderboards with lock-free O(1) 256-bucket histograms."
  - q: "Does 18.63 MiB include Linux kernel memory for 100,000 TCP sockets?"
    a: "No. 18.63 MiB (22.21 MiB peak VmHWM) is the server's userspace resident memory (VmRSS). On the same Linux loopback benchmark, /proc/meminfo SUnreclaim increased by 587 MiB across both server and client processes (200,000 sockets total), meaning the server's 100,000 TCP sockets occupied roughly 293 MiB of kernel slab (~3 KiB per socket)."
  - q: "Why was the extracted-AEAD WebSocket server 97x smaller in RAM than the sharded QUIC/WebTransport server?"
    a: "Even after removing Tokio, wtransport, and rustls handshake state, quinn_proto::Connection still retains ~18.5 KiB per connection for general-purpose RFC 9000 stream, recovery, and congestion machinery (~1.80 GiB for 100k players). Over TCP WebSockets, the kernel owns congestion and retransmission, letting userspace shrink to 112 bytes per player (72 bytes of AES-128-GCM key/IV/sequence state + 40 bytes of game state)."
  - q: "Were these 100,000-player benchmarks simulated or real encrypted connections?"
    a: "Every 100k loopback number uses a separate real encrypted client process performing genuine TLS 1.3 + AES-128-GCM handshakes and record encryption, asserting 100% ordered progress echoes (1M–3M frames) and 100,000 unique finish places with 0 failures. However, loopback does not measure public-internet RTT, packet loss, NIC PPS, or distributed DDoS/handshake storms."
  - q: "How could you scale past 100,000 players or lower memory and CPU even further?"
    a: "We built and measured all six levers: packing LiveConn from 112 B to 80 B (7.63 MiB at 100k), a zero-dependency Linux io_uring backend (0.86 cores at 100k/s; 1.29 cores at 200k/s), per-shard core pinning + nf_conntrack NOTRACK tuning, a KeyCache A/B test (which proved Zen 3 L1 AES-NI beats cold L3 cache tables), a 376-byte post-handshake 1-RTT QUIC engine over 8 UDP sockets (64.37 MiB total RAM with 0.00 MiB kernel slab delta and 0.99 cores for 100k QUIC players), and a 1-KiB HMAC-SHA256 regional histogram fanout protocol (44 KB/s per region at 20 Hz)."
---

Conventional cloud architecture says 100,000 simultaneous encrypted multiplayer connections requires a fleet of load balancers, stateful pods, Redis pub/sub clusters, and a four-figure monthly AWS bill.

We wanted something different for [Kayber](/kayber) (our pure-Rust 3D typing race engine) and [Brick Tetris 100k](/tetris) (our pure-Rust WebGL2 Tetris Battle Royale): **a streamer clicks one button, drops a link in chat, and up to 100,000 viewers play live PvP against the streamer on a single modest machine.**

We tested every iteration on the exact same consumer desktop — an **AMD Ryzen 7 5800X** (8 physical cores / 16 threads, 32 MiB L3 cache, 31 GiB RAM, Linux) — running **both the server and the 100,000-player real encrypted load generator on that same box**.

Our first working Rust HTTP/3 server (`wtransport` + `quinn` + `tokio`) burned **3.68 GiB of RAM** and **337 ms mean latency** at just **50,000 players**, dropping packets and pushing the host into swap. After four architectural rewrites, the same box runs **100,000 simultaneous TLS 1.3 encrypted players** in **18.63 MiB of server userspace RAM (`VmRSS`)**, **0.85 active CPU cores**, **0.80 ms mean loopback echo latency**, and **100% ordered delivery (0 failures)**.

This post walks through every bottleneck we hit, the exact code and byte layouts that removed each one, what loopback *doesn't* tell you about the real internet, and how much headroom is still left if we push even further.

---

## The Before-and-After Numbers (All Verified on One Ryzen 7 5800X)

Every row below is a real encrypted loopback run from `rooms/quic` ([github.com/xander1421/kayber](https://github.com/xander1421/kayber)) with a separate client process performing full TLS 1.3 handshakes and AES-128-GCM encryption, validating every ordered progress echo and every unique finish place.

| Architecture Stage | Players | Transport | Server Peak RAM (`VmHWM` / `VmRSS`) | Per-Player Userspace | Active Server CPU | Mean Echo (p95 / p99) | Ordered Delivery |
|---|---:|---|---:|---:|---:|---|---:|
| **0. Baseline** (`wtransport` + `quinn` + Tokio, 1 s snapshots) | 20,000 | QUIC/H3 | 1,515–1,652 MiB | ~78 KiB | 0.63–1.03 cores | 995 ms *(snapshot wait)* | 100% |
| **1. Incremental ranking** (`wtransport` + `quinn` + Tokio, datagrams) | 50,000 | QUIC/H3 | 3,765 MiB *(3.68 GiB, swapping)* | ~77 KiB | 1.79 cores | 337.47 ms *(2,685 drops)* | 99.94% |
| **2. Ordered streams + GSO off** (`wtransport` + `quinn` + Tokio) | 50,000 | QUIC/H3 | 3,536 MiB *(3.45 GiB)* | ~72 KiB | 1.21 cores | 21.78 ms | **100%** (3M / 3M) |
| **3. Sharded sans-IO `quinn-proto` + cBPF + SlimTLS** | 50,000 | QUIC/H3 | 906 MiB | 18.5 KiB | 1.22 cores | 1.13 ms *(1.65 / 5.31 ms)* | **100%** (3M / 3M) |
| **3. Sharded sans-IO `quinn-proto` + cBPF + SlimTLS** | **100,000** | QUIC/H3 | **1,804 MiB** | **18.5 KiB** | **2.15 cores** *(0.16 idle)* | **1.05 ms** *(1.82 / 4.96 ms)* | **100%** (3M / 3M) |
| **4. Extracted-AEAD TLS 1.3 WebSocket (`wss.rs`, 112 B)** | **100,000** | TCP/WSS | **22.21 MiB HWM / 18.63 MiB RSS** | **195 B** *(112 B struct)* | **0.85 cores** | **0.80 ms** *(1.50 / 1.93 ms)* | **100%** (1M / 1M) |
| **5a. 80 B `LiveConn` + `io_uring` + pinned cores** | **100,000** | TCP/WSS | **24.11 MiB HWM / 23.25 MiB RSS** *(20.46 epoll)* | **80 B struct** *(7.63 MiB)* | **0.86 cores** *(1.29 @ 200k/s)* | **0.66 ms** *(1.23 / 1.30 ms)* | **100%** (1M / 1M) |
| **5b. `SlimQuicConn` 1-RTT takeover (8 UDP sockets!)** | **100,000** | **QUIC/H3** | **94.68 MiB HWM / 64.37 MiB RSS** *(0.00 MiB slab!)* | **376 B struct** | **0.99 cores** *(1.66 @ 200k/s)* | **0.90 ms** *(1.79 / 2.26 ms)* | **100%** (1.5M / 1.5M) |

Look closely at the jump between Stage 2 and Stage 4:

- **Userspace RAM per player**: **~72 KiB → 195 bytes** (a **~370×** reduction; live state struct is **112 bytes**).
- **Mean server echo at massive scale**: **337 ms (50k) → 0.80 ms (100k)** — over **400× faster** at double the player count.
- **CPU efficiency**: **0.85 logical cores** to decrypt, rank, and re-encrypt **100,000 updates per second**.

And to keep our accounting 100% honest: Stage 4's `18.63 MiB` is **userspace `VmRSS` only**. In that exact 100,000-player run, `/proc/meminfo`'s `SUnreclaim` kernel slab grew by **587 MiB** across the server and client processes combined (200,000 sockets total), which puts the server's 100,000 Linux TCP sockets at **~293 MiB of kernel slab** (~3 KiB/socket). Even counting kernel memory, the entire 100,000-player encrypted server fits inside **~312 MiB of total machine RAM**.

---

## Why Naive Async Rust Ate 3.7 GiB at 50k Players

Rust doesn't magically make a server small or fast if you stack high-level async abstractions on top of every connection. Heap profiling our original `wtransport` + `quinn` + `tokio` build revealed four distinct memory taxes multiplied by 50,000–100,000 players:

1. **Per-connection async tasks and channels**: Every racer spawned Tokio task futures, wake queues, bounded channels, and `Arc` handles across worker threads. At 50k–100k connections, task state machines and work-stealing contention chew both RAM and L3 cache.
2. **Oversized default transport windows & GSO buffers**: General-purpose QUIC defaults assume you might stream 4K video (`receive_window` in megabytes, GSO multi-packet staging buffers allocated per connection). Our players send **1 byte per second**. Turning off QUIC segmentation offload alone cut our 50k RSS noticeably, and clamping stream/receive windows to `4 KiB` / `16 KiB` eliminated megabytes of idle reservations.
3. **Retained TLS 1.3 handshake state**: Once a TLS 1.3 handshake completes, `rustls::ServerConnection` keeps handshake buffers, session metadata, alert/fragmentation buffers, and framing state alive for the lifetime of the connection — kilobytes per player that sit untouched for the entire 3-minute race.
4. **Cross-thread wakeups & snapshot contention**: In the earliest build, a global 1-second timer woke every connection task (`995 ms` mean wait), and even with immediate incremental ranking, 4 Tokio workers fighting over one UDP socket and shared locks suffered receive drops (`2,685` drops at 50k) and unexplained HTTP/3 admission errors.

The cure wasn't micro-optimizing Tokio. It was **deleting the async runtime completely** and designing the data structures around the actual physics of the game.

---

## Layer 1: Shared-Nothing 8-Shard Sans-IO QUIC + Kernel cBPF Routing

For native HTTP/3 WebTransport (`rooms/quic/src/engine.rs`, `net.rs`, `tls.rs`, `h3.rs`), we removed `tokio`, `quinn`, and `wtransport` from `Cargo.toml` and dropped straight down to **`quinn-proto`** (pure sans-IO state machine) + **`wtransport-proto`** + raw Linux `epoll`, `recvmmsg`, and `sendmmsg`.

### Zero-Lock Packet Steering with 13 Instructions of Kernel cBPF

When you run 8 worker threads (one per physical core on the 5800X: `(cpus / 2).clamp(2, 8)`), the hardest problem in UDP/QUIC is routing: if a player's mobile network switches IP addresses or NAT ports mid-race, a standard 4-tuple hash sends their next packet to the wrong thread.

We solved it inside the Linux kernel with **zero root privileges** and **13 classic BPF instructions** (`rooms/quic/src/net.rs`):

1. Each shard binds its own `SO_REUSEPORT` UDP socket (with 4 MiB RX/TX buffers) and registers a custom `ShardCidGenerator` that issues 8-byte QUIC Connection IDs whose first byte satisfies `DCID[0] % num_shards == shard_id`.
2. We attach a `SO_ATTACH_REUSEPORT_CBPF` filter to the socket group. Linux pulls the 8-byte UDP header before running the filter, so offset `0` is byte `0` of the QUIC packet:
   - Check bit 7 (`flags & 0x80`): Short Header (1-RTT) puts `DCID[0]` at byte `1`; Long Header (Initial/Handshake) puts `DCID[0]` at byte `6`.
   - Execute `A %= shards` and return `A`.

```rust
// rooms/quic/src/net.rs — 13-instruction kernel cBPF filter for QUIC DCID sharding
let prog = [
    sock_filter { code: BPF_LD  | BPF_W | BPF_LEN,  jt: 0, jf: 0, k: 0 },      // skb->len
    sock_filter { code: BPF_JMP | BPF_JGE | BPF_K,  jt: 1, jf: 0, k: 7 },      // len >= 7?
    sock_filter { code: BPF_RET | BPF_K,            jt: 0, jf: 0, k: 0 },      // fallback shard 0
    sock_filter { code: BPF_LD  | BPF_B | BPF_ABS,  jt: 0, jf: 0, k: 0 },      // quic_pkt[0]
    sock_filter { code: BPF_JMP | BPF_JSET | BPF_K, jt: 2, jf: 0, k: 0x80 },   // Long Header?
    sock_filter { code: BPF_LD  | BPF_B | BPF_ABS,  jt: 0, jf: 0, k: 1 },      // Short: DCID[0]
    sock_filter { code: BPF_JMP | BPF_JA,           jt: 0, jf: 0, k: 4 },      // -> mod shards
    sock_filter { code: BPF_LD  | BPF_B | BPF_ABS,  jt: 0, jf: 0, k: 5 },      // Long: dcid_len
    sock_filter { code: BPF_JMP | BPF_JEQ | BPF_K,  jt: 0, jf: 1, k: 0 },      // empty?
    sock_filter { code: BPF_RET | BPF_K,            jt: 0, jf: 0, k: 0 },      // fallback shard 0
    sock_filter { code: BPF_LD  | BPF_B | BPF_ABS,  jt: 0, jf: 0, k: 6 },      // Long: DCID[0]
    sock_filter { code: BPF_ALU | BPF_MOD | BPF_K,  jt: 0, jf: 0, k: shards }, // DCID[0] % shards
    sock_filter { code: BPF_RET | BPF_A,            jt: 0, jf: 0, k: 0 },      // route to shard!
];
```

Every shard thread now owns its `Slab<ConnEntry>` (pre-sized with +10% headroom so it never doubles), its `FxHashMap<ConnectionHandle, usize>`, its lazy `BinaryHeap` timer queue, and its 64-packet `recvmmsg`/`sendmmsg` batching buffers (`UdpBatch`). **No connection ever crosses threads. No mutex is ever touched on the race hot path.**

### Post-Handshake TLS Eviction (`SlimTlsSession`) & Static HTTP/3 Frames

We wrapped `rustls::quic::ServerConnection` in `SlimTlsSession` (`rooms/quic/src/tls.rs`):

- Disabled unused TLS 1.3 session tickets (`send_tls13_tickets = 0`) and server session caches (`NoServerSessionStorage`), saving two encrypted writes per join.
- Preferred `TLS13_AES_128_GCM_SHA256` + `X25519` via `aws-lc-rs` (hardware AES-NI + assembly X25519).
- The instant `!conn.is_handshaking() && next_secrets.is_some() && params_read`, `SlimTlsSession` drops `rustls::quic::ServerConnection` to `None`, keeping only `rustls::quic::Secrets` for RFC 9001 1-RTT key updates.
- In `rooms/quic/src/h3.rs`, HTTP/3 `SETTINGS` and `200/403/404/429` frames are pre-encoded once into a global `OnceLock<H3Static>`, and the per-connection `connect_buf` is freed the millisecond Extended CONNECT completes.

That single rewrite took our **50,000-player** server from **3,536 MiB → 906 MiB** and **21.78 ms → 1.13 ms**, and unlocked **100,000 simultaneous encrypted QUIC/HTTP3 players** at **1,804 MiB**, **2.15 cores**, and **1.05 ms mean echo** (0.16 cores idle in lobby).

### Why QUIC Hit an 18.5 KiB/Player Floor

Even with Tokio, `wtransport`, and `rustls` gone, `1,804 MiB / 100,000 ≈ 18.5 KiB per player` refused to budge. Why? Because **`quinn_proto::Connection` itself** carries full RFC 9000 machinery — multi-stream maps, packet number spaces, ACK ranges, loss detection, PTO/RTT estimators, connection ID retirement queues, and stream flow buffers.

If you want to break below **50 MiB** for 100,000 encrypted players, you cannot keep a general-purpose QUIC state machine in userspace for every player.

---

## Layer 2: Breaking the 20 MiB Barrier — Extracted-AEAD TLS 1.3 WebSockets (`112 Bytes/Player`)

Over TCP (`wss://`), the Linux kernel already handles reliability, ordering, congestion control, and retransmission. Userspace doesn't need a 18.5 KiB transport state machine — it only needs **TLS 1.3 record encryption** and **RFC 6455 WebSocket framing**.

So we built `rooms/quic/src/wss.rs` right alongside UDP WebTransport (same port 4433 on TCP, same TLS certificate, same live game events — which also doubles as automatic support for Safari, iOS, and corporate firewalls that block UDP).

### The Key Trick: `dangerous_extract_secrets()` + Stack AES-NI Expansion

Here is the lifecycle of a connection in `wss.rs`:

1. **Standard `rustls` handshake**: Incoming TCP connections are accepted across 8 `SO_REUSEPORT` shards (`TCP_NODELAY = 1`, `SO_RCVBUF = 4096`, `SO_SNDBUF = 4096`) and placed in a temporary `FxHashMap<RawFd, HandshakeConn>`. `rustls::ServerConnection` performs the full TLS 1.3 handshake (`TLS13_AES_128_GCM_SHA256`, `enable_secret_extraction = true`) and parses the HTTP/1.1 `101 Switching Protocols` WebSocket upgrade.
2. **Extract keys and evict `rustls` completely**: The moment the `101` response flushes, we call `h.tls.dangerous_extract_secrets()`, copy out the raw `tx`/`rx` 16-byte AES-128-GCM key, 12-byte IV, and 64-bit sequence number, and **drop `HandshakeConn` (and `rustls::ServerConnection`) entirely**.
3. **112-byte `#[repr(C)] struct LiveConn`**: The promoted player is pushed into a pre-sized contiguous shard-local `Vec<LiveConn>` with zero heap pointers inside it, indexed in O(1) by a flat `fd_to_live: Box<[AtomicU32]>` table (~0.45 MiB total) and O(1) `swap_remove` on disconnect.

```rust
// rooms/quic/src/wss.rs — verified via `size_of::<LiveConn>() == 112` bytes
// 100,000 live encrypted players = 10.68 MiB contiguous memory
#[repr(C)]
struct LiveConn {
    tx_seq: u64,        // 8 B  ─┐
    rx_seq: u64,        // 8 B   │
    tx_key: [u8; 16],   // 16 B  ├─ 72 B RFC 8446 AES-128-GCM crypto state
    rx_key: [u8; 16],   // 16 B  │
    tx_iv: [u8; 12],    // 12 B  │
    rx_iv: [u8; 12],    // 12 B ─┘
    fd: i32,            // 4 B  ─┐
    slot: u32,          // 4 B   │
    finish: u32,        // 4 B   │
    place: u32,         // 4 B   │
    last_sent_ms: u32,  // 4 B   ├─ 34 B game & socket state (+ 6 B align padding)
    round_gen: u32,     // 4 B   │
    seq: u16,           // 2 B   │
    serial: u16,        // 2 B   │
    window_sec: u16,    // 2 B   │
    pos: u8,            // 1 B   │
    version: u8,        // 1 B   │
    flags: u8,          // 1 B   │
    window_count: u8,   // 1 B  ─┘
}
```

4. **Zero-allocation stack AEAD**: An expanded AES-128-GCM key schedule (round keys + GHASH tables) takes ~350–400 bytes per direction. Storing it per connection would add ~75 MiB for 100k players. Instead, `tls13_decrypt_record` and `tls13_encrypt_record` store only the raw 16-byte keys and expand `aws_lc_rs::aead::LessSafeKey` **on the stack** per record using hardware AES-NI (`AESKEYGENASSIST`), reading into a single shard-local 8 KiB `rx_scratch` and encrypting into a single 1 KiB `tx_scratch`.
5. **Arena cleanup (`malloc_trim(0)`)**: Handshake storms allocate temporary `rustls` buffers in glibc arenas that glibc otherwise holds onto indefinitely. Once a shard's handshake map drains, shard 0 runs `libc::malloc_trim(0)` once per second so freed handshake pages actually return to the OS.

The result on our Ryzen 7 5800X at **100,000 real encrypted players @ 1 Hz (100,000 updates/sec)**:

- **Userspace `VmRSS`**: **18.63 MiB** (`22.21 MiB` peak `VmHWM` during handshakes) — `10.68 MiB` for the 100k `LiveConn` structs plus binary text, thread stacks, `fd_to_live`, and event slots.
- **Active server CPU**: **0.85 cores** (less than one core!).
- **Echo latency**: **0.80 ms mean**, **0.75 ms p50**, **1.50 ms p95**, **1.93 ms p99**.
- **Correctness**: **1,000,000 / 1,000,000** ordered echoes, **100,000 / 100,000** unique finishes, **0 failures**.

---

## Layer 3: O(1) Game Design That Kills Broadcast Storms

Fast sockets mean nothing if your game logic does O(N²) broadcasts or O(N log N) sorts every tick. Three protocol and algorithm choices keep the game engine itself near-zero cost at 100,000 players.

### 1. Lock-Free Sharded Histograms + Triple-Buffered L1 Snapshots

In both Kayber typing (passage length `< 255` characters) and Brick Tetris 100k (line clears capped at `250`), every player's score fits in a **`u8`**. You never need to sort 100,000 players:

- Each shard owns a cache-line-aligned `#[repr(align(64))] struct ShardCounts { counts: [AtomicU32; 256] }` (`rooms/quic/src/event.rs`). Because only shard `i` writes `shard_counts[i]`, updating a player's position is two plain `Relaxed` loads/stores — **zero `LOCK XADD` atomic RMW instructions and zero cross-core cache-line bouncing**.
- Every `10 ms` (100 Hz; or immediate when `crowd <= 512`), one shard sums `8 × 255 = 2,040` integers, runs a single reverse prefix sum (`ranks[p] = 1 + above`), computes the median and a 32-bin normalized OBS Crowd Wave histogram, and publishes the **`~1.1 KiB` `RankSnapshot`** (fits completely in L1d cache!) into a **wait-free triple-buffered `SnapshotRing`** (`active.store(slot, Release)`).
- Every player reply computes their exact provisional rank in **1 array lookup (`snap.ranks[pos]`, ~1 ns)** with zero locks.

We just re-ran the isolated `audience_capacity` benchmark on this Ryzen 7 5800X: **100,000 players × 180 ticks (18,000,000 progress updates + 18,000,000 compact packet encodings + assertions) completed in `59.64 ms` total — `0.33 ms` per 100,000-player tick (~3.3 nanoseconds per player).**

### 2. 1-Byte Input, 12-Byte Reply, and Zero-Packet Tetris Garbage Attacks

In v4 Streamer-vs-Chat PvP (`event.rs:build_v4_reply`):

- **Client → Server**: **1 byte** (current position `1..=250`, or opcode `0xFB` Tetris garbage attack, `0xFC` Tetris top-out, `0xFF` Streamer start/rematch).
- **Server → Client**: **12 bytes** (2-byte frame length + 8-byte bit-packed standings encoding a 14-bit serial, 17-bit rank up to `131,071`, 17-bit attendance up to `131,071`, player position, and leader position + 1-byte `streamer_pos` + 1-byte `pvp_flags`).

Look at how [Brick Tetris 100k](/tetris) handles synced pieces and Battle Royale garbage attacks for 100,000 players without a broadcast storm:

1. **Synced 7-bag pieces**: Round start sends a single 16-hex RNG seed (`tetris_seed_at`). All 100,000 clients generate the exact same tetromino sequence locally with **zero per-piece packets**.
2. **Piggybacked garbage attacks**: When the streamer clears a multi-line attack (`0xFB`), the server does **not** fan out 100,000 separate attack packets. It increments a single `AtomicU32` (`garbage_seq`) and packs its low 4 bits (`(gseq & 0x0f) << 4`) into the unused upper nibble of `pvp_flags` inside every viewer's normal 12-byte progress reply! Viewers diff the 4-bit counter and inject the exact garbage rows. **Zero extra packets, zero attack queues.**
3. **OBS Crowd Wave**: The 50-byte (`0xFE`) 32-bin wave histogram streams at 10 Hz **only to the streamer** (500 bytes/sec total, not 100,000×).

### 3. Zero-Idle-Cost Hybrid Architecture (Cloudflare Durable Objects + Bare-Metal Burst)

Most rooms don't have 100,000 players — they have 2 to 10 friends or a 50-person stream. Running a dedicated box 24/7 for idle rooms wastes money.

So our frontend connects by default to a serverless **Cloudflare Durable Objects Worker** (`rooms/worker.js`) handling 2–10 player password-protected rooms (with salted SHA-256 locks and host kick/ban/unban) and smaller stream lobbies (up to `2,000` connections), gated by a daily admission counter. Only when you point `data-race-h3` / `data-race-wss` at a dedicated `kayber-rooms` binary do you pay for a single bare-metal box to absorb 100,000-player events.

---

## Reality Check: What Loopback Does NOT Prove

As an engineer, nothing destroys credibility faster than pretending a `127.0.0.1` benchmark equals public-internet capacity. Our loopback harness exercises real TLS 1.3 crypto, real kernel sockets, and real zero-loss ordering — **and it forces the server to share 8 cores with 100,000 simulated clients** — but real internet traffic introduces four bottlenecks loopback hides:

1. **Kernel TCP memory under WAN RTT and packet loss**: On loopback, packets drain in microseconds, so sockets stay empty and kernel `SUnreclaim` sits at **~293 MiB** (~3 KiB/socket). Over 50–180 ms WAN RTT with retransmissions, in-flight `sk_buff` queues stay populated longer; under loss bursts, kernel socket memory can easily grow to **0.5–1.5 GiB** even with `SO_RCVBUF`/`SO_SNDBUF = 4096` (Linux enforces minimum floor clamping and doubles requested buffer sizes internally).
2. **Thundering-herd TLS 1.3 handshakes**: When a major streamer drops a URL in Twitch chat, 50,000 browsers hit TCP SYN and TLS ClientHello within seconds. X25519 key exchange and ECDSA-P256 signatures — plus kernel SYN queues (`somaxconn`, `tcp_max_syn_backlog`, SYN cookies) — become the real admission wall. On loopback our 8 shards admitted 100k QUIC players at `p95 = 4.40 s`, which is fast (~22k/s), but real browsers arrive with heterogeneous cipher suites, packet loss, and retransmitted SYNs.
3. **NIC packets-per-second (PPS) & `nf_conntrack`**: 100,000 players at 1 Hz is 100k RX + 100k TX = **200,000 PPS** (up to 300k–400k PPS with separate TCP ACKs). Bandwidth is tiny (~250 Mbps of ~80-byte frames), well inside a 1 Gbps or 10 Gbps link, **but** per-packet interrupts without RSS/NAPI tuning — or leaving Linux `nf_conntrack` enabled on port 4433 — will crush CPU and burn hundreds of MiB in kernel connection-tracking tables.
4. **Post-handshake TLS `KeyUpdate` and NAT rebinding**: Our extracted-AEAD `wss.rs` deliberately targets 3–5 minute race sessions (sending <10 KiB per connection, orders of magnitude below AES-128-GCM's 2²⁴·⁵ record confidentiality bound) and ignores post-handshake `0x16` records. A long-lived chat or MMO server would need RFC 8446 §4.6.3 HKDF-Expand-Label traffic secret ratcheting (just ~50 lines of `aws-lc-rs` HKDF) to handle client-initiated `KeyUpdate`.

---

## Can We Push It Even Further? Six Concrete Engineering Levers

We already have **~7+ unused physical cores** at 100k WSS players (`0.85` cores active on an 8-core Ryzen 7 5800X) and **18.63 MiB userspace RSS**. How far can one small server — or a tiny multi-region deployment — actually go?

### 1. Cut `LiveConn` from 112 B → 80 B (~14 MiB Userspace at 100k)

Right now `LiveConn` wastes 6 bytes on trailing alignment padding and uses `u64` (16 bytes total) for `tx_seq` and `rx_seq`, even though a 5-minute game sends fewer than 1,000 records (making `u32` sequence numbers with an explicit reconnect/close guard at 2³¹ completely safe — saving 8 bytes). Dropping `slot` by indexing `Event::slots` directly or compacting `finish` / `last_sent_ms` / `round_gen` into 24-bit or `u16` fields shrinks `LiveConn` to **~80–88 bytes**, dropping the 100k connection table from `10.68 MiB` to **`~7.6 MiB`** and total server `VmRSS` to **`~14–15 MiB`**.

### 2. Replace `epoll` + `recv`/`send` with `io_uring` Multishot Recv + Registered Buffer Rings

In `wss.rs`, every 1-byte player update still triggers **two syscalls** (`libc::recv` and `libc::send`), totaling **~200,000 syscalls/sec** at 100k updates/s. On Linux 6.x+, switching each shard thread to a thread-local **`io_uring`** ring (`IORING_SETUP_SINGLE_ISSUER | IORING_SETUP_DEFER_TASKRUN | IORING_SETUP_COOP_TASKRUN`) with:

- **`IORING_OP_RECV_MULTISHOT`** + **provided buffer rings** (zero per-FD buffers; the kernel pulls a 128-byte buffer from a shared ring only when a socket actually receives ciphertext), and
- **batched `IORING_OP_SEND` submissions** flushed once per completion loop

cuts syscall transitions by **~95%** and removes `epoll_wait` + `recv` loop overhead. That is the cleanest path to sustaining **300,000–500,000 updates/sec** on the same 8-core CPU without touching userspace RAM.

### 3. Kernel Hygiene First: `NOTRACK` on `nf_conntrack` + RSS Steering

Before writing a single line of kernel-bypass code, a real production box running 100k–500k sockets needs three zero-code Linux wins:

- **Bypass `nf_conntrack` on port 4433** (`iptables -t raw -A PREROUTING -p tcp --dport 4433 -j NOTRACK` and matching `OUTPUT` / UDP rules): eliminates a ~320-byte kernel conntrack entry per flow (~32 MiB+ at 100k, 320 MiB at 1M) and removes global hash-bucket spinlock contention during SYN storms.
- **Pin NIC RSS queues 1:1 to shard cores** (`ethtool -L`, `irqbalance` off, `sched_setaffinity` per shard thread): ensures softirq packet processing and the owning `kayber-wss-N` / `kayber-sN` thread stay on the same L2 cache slice.
- **What about Linux kTLS (`SOL_TLS`)?** Counter-intuitively, kTLS is usually a **regression** for tiny 12-byte game frames on commodity NICs: it allocates kernel `tls_context` + crypto `tfm` state *per socket*, increasing kernel RAM without `sendfile()` zero-copy benefits. Only enable kTLS if your NIC supports hardware TLS offload (e.g. ConnectX-6 DX).

### 4. Multi-Buffer SIMD AES-GCM (When Moving Beyond 200k Updates/s)

Our stack-expanded `aws-lc-rs` AES-NI trick costs almost nothing at 100k updates/s (`0.85 cores` total including TCP + epoll + ranking), because `AESKEYGENASSIST` takes ~35 ns. If we push to **500k–1M updates/sec**, we can batch 8–16 ready records per shard and feed them to **VAES / AVX-512 multi-buffer AES-128-GCM** (or keep a tiny 4,096-entry shard-local LRU cache of expanded key schedules — ~1.5 MiB/shard — for bursts where the same hot players type at 10 Hz).

### 5. Kill the 293 MiB Kernel TCP Slab: Purpose-Built Minimal QUIC Over 8 UDP Sockets

Here is the biggest architectural prize still sitting on the table:

- Our **WSS** server uses **18.63 MiB** userspace RAM, but pays **~293 MiB of Linux kernel slab** for 100,000 TCP sockets.
- Our **QUIC** server uses **only 8 UDP sockets total** (**~0 MiB** per-player kernel socket slab!), but pays **1,804 MiB** in userspace because `quinn-proto` is a general-purpose RFC 9000 library.

Nothing in the QUIC/WebTransport specification requires 18.5 KiB per connection for a game that opens **one** bidirectional stream and sends **1-byte** progress ticks. A purpose-built minimal WebTransport/QUIC state machine (single active stream, fixed 8-byte DCID, compact NewReno + 4-entry ACK tracker, extracted AES-128-GCM 1-RTT packet & header keys) can fit in **~512 B–1 KiB per player in userspace** over **8 shared UDP sockets**.

At **100,000 players**, that would mean **~50–100 MiB total RAM — userspace AND kernel combined** — with native UDP/WebTransport head-of-line freedom, `UDP_SEGMENT` (GSO) / `UDP_GRO` batching, and **zero** TCP socket slab! And if you pair that with **`AF_XDP`** zero-copy NIC queues, a single 8-core server with a 10 Gbps NIC can push toward **500,000–1,000,000 simultaneous players**.

### 6. Horizontal Scale to 10,000,000+ Players: 1-KiB Regional Histogram Fanout

Even the best single server in Frankfurt cannot beat the speed of light to Tokyo or São Paulo (~180–250 ms RTT).

Because our entire global game state for 100,000 players compresses into a **`[u32; 256]` histogram — literally `1,024 bytes`** — scaling globally requires almost zero inter-region bandwidth:

1. Deploy 8–12 cheap regional edge nodes (or small ARM/Graviton instances) near players so every player gets **20–40 ms local RTT** and regional TLS termination absorbs handshake storms locally.
2. Every `50 ms`, each region ships its **1 KiB `[u32; 256]` delta histogram** to one lightweight coordinator (12 regions × 1 KiB × 20 Hz = **240 KB/s** total backbone traffic!).
3. The coordinator sums the regional histograms and broadcasts back the single **1.1 KiB `RankSnapshot`** (global ranks + leader + streamer position + 32-bin crowd wave + 4-bit Tetris garbage counter) at 20 Hz.

That architecture scales linearly to **millions of simultaneous players** across continents while keeping every region's hardware tiny, stateless on disconnect, and cheap enough to spin up only when a big event starts.

---

## Update: We Built and Measured All Six Levers

After writing the roadmap above, we went back into `rooms/quic` and actually implemented, tested, and benchmarked all six levers on the same Ryzen 7 5800X — including **real 100,000-player encrypted runs, a 200,000 updates/sec stress test, a 4-continent 100k cluster test, and live 10-browser Chromium WebTransport verification**.

Here is what worked even better than predicted — and one lever where real measurement surprised us.

### Measured Results Across All Six Levers

| Lever Implemented | Code | Real Measured Outcome (Ryzen 7 5800X, 0 Failures) |
|---|---|---|
| **1. Pack `LiveConn` 112 B → 80 B** | `wss.rs` | `size_of::<LiveConn>() == 80` bytes exact (`7.63 MiB` for 100k; exact 64-byte L1 cache line for crypto + `u32` seq guard at 2³¹). `epoll` p99 tightened **33%** (`1.93 ms → 1.29 ms`), `mean 0.65 ms`, `VmHWM 20.67 MiB`. |
| **2. Zero-dep Linux `io_uring` backend** | `uring.rs`, `wss.rs` | Multishot recv + `2048 × 128 B` `PBUF_RING` + batched `IORING_OP_SEND` (`enobufs = 0`). At **100k @ 1 Hz**: `0.86 cores`, `0.66 ms` mean / `1.30 ms` p99, `23.25 MiB` RSS. At **100k @ 2 Hz (200,000 upd/s)**: **`1.29 cores`**, `1.47 ms` mean / `6.40 ms` p99, **3.6 I/O ops per `io_uring_enter`** (`774k` syscalls for `2.8M` I/O ops). |
| **3. Core pinning + kernel hygiene** | `net.rs`, `scripts/tune-linux-host.sh` | Per-shard `sched_setaffinity` pinning 1:1 to cores + `UDP_SEGMENT` (GSO) / optional `UDP_GRO` + idempotent production host script for `iptables -t raw NOTRACK`, NIC RSS queue IRQ pinning, and SYN/socket backlogs. |
| **4. Shard-local `KeyCache` A/B** | `wss.rs` (`KAYBER_KEY_CACHE_BITS`) | **Honest negative finding**: at 20,000 players @ 5 Hz (`100k upd/s`), `BITS=0` (`0.79 cores`, `16.28 MiB`) beat `BITS=12` (`0.80 cores`, `31.68 MiB`, `28.8%` hit rate). On Zen 3, expanding AES-128-GCM in L1 registers (`UnboundKey::new`) is faster than taking a cold L3/DRAM lookup into a 15 MiB key table. Kept opt-in (`default = 0`). |
| **5. 376 B `SlimQuicConn` over 8 UDP sockets** | `slim_quic.rs`, `tls.rs`, `engine.rs` | **Biggest win of the entire project**: custom `rustls::quic::Algorithm` taps raw 1-RTT AES-128-GCM + header-protection keys & RFC 9001 §6 Key Update secrets during handshake, then promotes active players to a **376-byte `SlimQuicConn`** and calls `EndpointEvent::drained()` to drop `quinn_proto::Connection` completely. At **100,000 real encrypted QUIC/HTTP3/WebTransport players @ 1 Hz**: **`64.37 MiB` `VmRSS`** (`94.68 MiB` `VmHWM`, down **28×** from `1,804 MiB`), **`0.00 MiB` kernel `SUnreclaim` delta** (8 UDP sockets total!), **`0.99 cores`** (down from `2.15`), **`0.90 ms` mean / `2.26 ms` p99**, `p95_join = 3.31 s`, 100k/100k promoted (`quinn_conns = 0`), **Chromium WebTransport verified**. At **200,000 upd/s (100k @ 2 Hz)**: **`52.68 MiB` `VmRSS`**, **`1.66 cores`** (down from `4.40`), `30.75 ms` mean (down from `118 ms`), and our 200 ms PTO engine transparently recovered `15,170` UDP retransmits for `1.2M / 1.2M` ordered echoes (`0` failures). |
| **6. 1-KiB Regional Histogram Fanout** | `cluster.rs`, `event.rs`, `main.rs` | Single-MTU UDP protocol with constant-time 16-byte HMAC-SHA256 (`KAYBER_CLUSTER_KEY`): `1,084 B` signed `RegionDeltaFrame` up + `1,116 B` signed `GlobalSnapshotFrame` down at 20 Hz = **`44.0 KB/s` per region** (`176 KB/s` coordinator aggregate for 4 continents). Verified across 4 regions × 25,000 = **100,000 global players**: converged in **`45.6–50.8 ms`** with **byte-for-byte rank, reply, Tetris garbage nibble, and OBS wave equality** against a monolithic 100k `Event` (`3/3` tampered packets rejected). |

### The Biggest Takeaway: Total System RAM Flipped Between TCP and QUIC

Before Lever 5, WSS looked unbeatable on memory (`18.63 MiB` userspace vs `1,804 MiB` QUIC) — *until you counted the Linux kernel's `~293 MiB` TCP socket slab* (`~312 MiB` total machine RAM).

With `SlimQuicConn` running 100,000 real RFC 9000/9001 QUIC/HTTP3/WebTransport connections over **only 8 shared UDP sockets**, total machine RAM — **userspace AND kernel combined** — dropped to **`64.37 MiB` (`0.00 MiB` per-player kernel slab)** at **`0.99` active CPU cores**. That is **nearly 5× smaller total machine RAM than TCP WebSockets** and **28× smaller than sharded `quinn-proto`**, while remaining 100% compatible with real Chromium browsers and standard `quinn-proto` clients.

---

## Try It Live — or Apply the Same Playbook to Your Cloud Bill

You can play the live Rust WebGL2 games powered by this architecture right now:

- **[Kayber 3D Typing & 100k Stream PvP](/kayber)** — mechanical keyboard trainer + private rooms + 100k streamer race mode.
- **[Brick Tetris 100k](/tetris)** — pure-Rust WebGL2 Battle Royale with synced 7-bag seeds and real-time garbage waves.
- **[AI Agent Arcade Benchmark](/benchmarks)** — watch frontier LLMs compete head-to-head on our deterministic Rust engines.

Most engineering teams don't need 100,000 players in 18 MiB of RAM — **but almost every cloud backend carries the exact same hidden 10×–100× tax**: oversized per-connection memory, chatty JSON serialization, idle always-on clusters, and lock contention masked by buying bigger EC2 instances.

If your AWS/GCP spend is growing faster than your user base or you have a latency-critical backend hitting a scaling wall, I help teams cut that waste directly:

- **[Cloud Cost Optimization](/services/cost-optimization)** — cut AWS/GCP spend 20–40% through right-sizing, ARM/Graviton, Karpenter bin-packing, and architecture fixes.
- **[Software Architecture Review](/services/architecture-review)** — find the real memory, lock, and network bottlenecks before committing to a rewrite.
- **[Idea to Production](/services/idea-to-production)** — build lean Rust/Go/Web systems that run on a fraction of typical cloud hardware.
