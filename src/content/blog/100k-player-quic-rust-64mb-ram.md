---
title: "100,000 Encrypted QUIC & WebSocket Players in 64 MiB Total RAM on One Desktop"
seoTitle: "100k QUIC Players in 64 MiB Total RAM"
date: "2026-12-14"
description: "How we cut a 100,000-player encrypted Rust game server from 3.7 GiB to 64.4 MiB total RAM with 0 MiB kernel slab and 0.99 CPU cores on one Ryzen 7 5800X."
tags: ["Rust", "QUIC", "Networking", "io_uring", "TLS", "Linux", "Performance", "Game Servers"]
image: "./100k-player-quic-rust-64mb-ram.webp"
faqs:
  - q: "How does one desktop CPU run 100,000 simultaneous encrypted QUIC/HTTP3 players in 64 MiB total RAM?"
    a: "During the brief handshake, quinn-proto and rustls negotiate TLS 1.3 and HTTP/3 WebTransport while a custom rustls::quic::Algorithm taps the raw 1-RTT AES-128-GCM, header-protection, and RFC 9001 Key Update secrets. Once the initial snapshot is ACKed, the server promotes the player into a 376-byte SlimQuicConn over 8 shared SO_REUSEPORT UDP sockets (routed by a 13-instruction kernel cBPF DCID filter) and calls EndpointEvent::drained() to drop quinn_proto::Connection completely—yielding 64.37 MiB userspace VmRSS and 0.00 MiB per-player kernel socket slab."
  - q: "Why does SlimQuicConn use nearly 5x less total machine RAM than the 80-byte WebSocket server?"
    a: "Our extracted-AEAD TLS 1.3 WebSocket server uses only 20.46–23.25 MiB of userspace VmRSS (80-byte LiveConn struct), but 100,000 Linux TCP sockets still consume roughly 286–293 MiB of unreclaimable kernel slab (~310 MiB total machine RAM). SlimQuicConn multiplexes all 100,000 encrypted QUIC/WebTransport sessions over just 8 UDP sockets total, eliminating per-player kernel TCP slab completely."
  - q: "Does SlimQuicConn work with real browsers like Chromium and standard QUIC clients?"
    a: "Yes. Every 100,000-player QUIC benchmark ran against 100,000 genuine quinn-proto encrypted clients (100% promoted, 0 failures, 1.5M/1.5M ordered echoes), and live 10-browser Chromium WebTransport end-to-end tests—including 100k Stream PvP, OBS Crowd Wave telemetry, password locks, and rematches—pass directly against the upgraded server."
  - q: "Did caching expanded AES-128-GCM keys in RAM reduce CPU at high update rates?"
    a: "No—an A/B test at 20,000 WSS players x 5 Hz (100,000 updates/sec) showed that a 4,096-slot per-shard KeyCache added 15.4 MiB of RAM for zero CPU gain (0.80 vs 0.79 cores, 28.8% hit rate). On AMD Zen 3 (AES-NI/VAES), expanding an AES-128-GCM key schedule in L1 registers is faster than taking a cold L3/DRAM lookup into a large key table."
  - q: "How does the architecture scale across continents beyond one server?"
    a: "Because an entire region's 100,000-player ranking state compresses into a 1,024-byte [u32; 256] histogram, regional edge nodes send 1,084-byte HMAC-SHA256-signed UDP delta frames at 20 Hz to a lightweight coordinator and receive 1,116-byte global snapshots back (44.0 KB/s per region). A 4-continent x 25,000 = 100,000-player cluster test converged in 45.6–50.8 ms with byte-for-byte identical ranks and replies against a monolithic 100k engine."
---

Conventional cloud architecture treats 100,000 simultaneous encrypted multiplayer connections as a Kubernetes cluster, a fleet of load balancers, Redis pub/sub shards, and a four-figure monthly AWS bill.

We wanted something radically simpler for [Kayber](/kayber) (our pure-Rust 3D typing race engine) and [Brick Tetris 100k](/tetris) (our pure-Rust WebGL2 Tetris Battle Royale): **a streamer clicks one button, drops a link in chat, and up to 100,000 viewers play real-time PvP against the streamer on a single modest machine.**

We built and benchmarked the entire stack on one consumer desktop — an **AMD Ryzen 7 5800X** (8 physical cores / 16 threads, 32 MiB L3 cache, 31 GiB RAM, Linux) — running **both the server and the 100,000-connection real encrypted load generator on that same machine**.

Our first working Rust HTTP/3 server (`wtransport` + `quinn` + `tokio`) consumed **3.68 GiB of RAM** and **337 ms mean latency** at just **50,000 players**, dropping packets and swapping to disk. After stripping out the async runtime, writing a 376-byte post-handshake 1-RTT QUIC/WebTransport engine over 8 UDP sockets, packing our WebSocket fallback down to 80 bytes per player on Linux `io_uring`, and adding a 1-KiB regional histogram cluster protocol, the same desktop runs:

- **100,000 real encrypted QUIC/HTTP3/WebTransport players** in **64.37 MiB userspace `VmRSS` + `0.00 MiB` kernel socket slab delta** (**64.4 MiB total machine RAM**), **0.99 active CPU cores**, **0.90 ms mean / 2.26 ms p99 loopback latency**, **3.31 s p95 join**, and **100% ordered delivery (0 failures)**.
- **100,000 real encrypted TLS 1.3 WebSocket players** (`io_uring` + 80-byte `LiveConn`) in **23.25 MiB userspace `VmRSS`** (`20.46 MiB` on `epoll`, plus `~286 MiB` Linux kernel TCP slab), **0.86 active CPU cores**, **0.66 ms mean / 1.30 ms p99**, scaling to **200,000 encrypted updates/sec** in **1.29 cores** (`1.47 ms` mean).
- **4-continent × 25,000 = 100,000 global players** synchronized across regional edge nodes at **44.0 KB/s per region** (HMAC-SHA256 signed, single Ethernet MTU), matching a monolithic 100k engine byte-for-byte in **45.6–50.8 ms**.

This post breaks down the exact architecture, byte layouts, kernel mechanics, real verified measurements (including one optimization that *didn't* help), and what loopback still cannot prove about the public internet.

---

## From 3.68 GiB @ 50k to 64.4 MiB Total RAM @ 100k

Every row below comes from `rooms/quic` ([github.com/xander1421/kayber](https://github.com/xander1421/kayber)) on the same Ryzen 7 5800X with a separate real encrypted client process performing genuine TLS 1.3 handshakes and AES-128-GCM encryption, asserting 100% ordered progress echoes and unique finish places for every participant.

| Architecture Stage | Players | Rate | Transport | Server `VmRSS` / `VmHWM` | Kernel `SUnreclaim` Delta | Active Server CPU | Echo Latency (mean / p95 / p99) | Delivery |
|---|---:|---:|---|---:|---:|---:|---|---:|
| **0. Baseline** (`wtransport` + `quinn` + Tokio, 1 s snapshots) | 20,000 | 20k/s | QUIC/H3 | 1,515–1,652 MiB | — | 0.63–1.03 cores | 995 ms *(snapshot wait)* | 100% |
| **1. Incremental rank** (`wtransport` + `quinn` + Tokio) | 50,000 | 50k/s | QUIC/H3 | 3,765 MiB *(swapping)* | — | 1.79 cores | 337.47 ms *(2,685 drops)* | 99.94% |
| **2. Ordered streams + GSO off** (`wtransport` + Tokio) | 50,000 | 50k/s | QUIC/H3 | 3,536 MiB | — | 1.21 cores | 21.78 ms | **100%** (3M/3M) |
| **3. 8-shard sans-IO `quinn-proto` + cBPF + SlimTLS** | 100,000 | 100k/s | QUIC/H3 | 1,804 MiB | — | 2.15 cores *(0.16 idle)* | 1.05 / 1.82 / 4.96 ms | **100%** (3M/3M) |
| **3b. 8-shard sans-IO `quinn-proto`** *(stress)* | 100,000 | **200k/s** | QUIC/H3 | 1,814 MiB | — | 4.40 cores | 118.03 / 525.98 / 1,338 ms | **100%** (1.2M/1.2M) |
| **4a. 80 B `LiveConn` WSS (`epoll`, pinned cores)** | **100,000** | 100k/s | TCP/WSS | **20.46 / 20.67 MiB** | 583.7 MiB *(~292 MiB srv)* | **0.92 cores** | **0.65 / 1.22 / 1.29 ms** | **100%** (1M/1M) |
| **4b. 80 B `LiveConn` WSS (`io_uring`, pinned cores)** | **100,000** | 100k/s | TCP/WSS | **23.25 / 24.11 MiB** | 571.4 MiB *(~286 MiB srv)* | **0.86 cores** | **0.66 / 1.23 / 1.30 ms** | **100%** (1M/1M) |
| **4c. 80 B `LiveConn` WSS (`io_uring`)** *(stress)* | **100,000** | **200k/s** | TCP/WSS | **23.10 / 23.52 MiB** | 596.7 MiB *(~298 MiB srv)* | **1.29 cores** | **1.47 / 4.79 / 6.40 ms** | **100%** (1.2M/1.2M) |
| **5a. 376 B `SlimQuicConn` (8 UDP sockets!)** | **100,000** | 100k/s | **QUIC/H3** | **64.37 / 94.68 MiB** | **0.00 MiB** | **0.99 cores** | **0.90 / 1.79 / 2.26 ms** | **100%** (1.5M/1.5M) |
| **5b. 376 B `SlimQuicConn` (8 UDP sockets!)** *(stress)* | **100,000** | **200k/s** | **QUIC/H3** | **52.68 / 92.32 MiB** | **0.00 MiB** | **1.66 cores** | **30.75 / 159.6 / 257.9 ms** | **100%** (1.2M/1.2M) |

Look at the shift between Stage 3, Stage 4, and Stage 5:

- **Userspace RAM per player** fell from **~72 KiB** (Tokio/`wtransport`) → **18.5 KiB** (sans-IO `quinn-proto`) → **376 B** (`SlimQuicConn`) and **80 B** (`LiveConn` WSS).
- **Total machine RAM flipped between TCP and QUIC**: Stage 4's WSS server uses only **20–23 MiB** in userspace, but 100,000 Linux TCP sockets still occupy **~286–292 MiB** in kernel slab (`~310 MiB` total). Stage 5's `SlimQuicConn` multiplexes all 100,000 encrypted QUIC/HTTP3/WebTransport players over **only 8 UDP sockets**, dropping **total server RAM (userspace + kernel combined)** to **64.37 MiB** — nearly **5× smaller than TCP WebSockets** and **28× smaller than sharded `quinn-proto`**.
- **200,000 updates/sec CPU** dropped from **4.40 cores** (`quinn-proto`) to **1.66 cores** (`SlimQuicConn`) and **1.29 cores** (`io_uring` WSS), while keeping 6+ physical cores completely idle on an 8-core desktop.

---

## Why Naive Async Rust Ate 3.7 GiB at 50,000 Players

Rust does not automatically produce a small server when you multiply high-level abstractions by 100,000 connections. Heap profiling our original `wtransport` + `quinn` + `tokio` build surfaced four concrete memory and latency taxes:

1. **Per-connection async tasks & work-stealing queues**: Every player spawned Tokio task state machines, wakers, and channels across worker threads. At 50k connections, task overhead and cross-thread wakeups burned both RAM and L3 cache.
2. **Video-streaming transport defaults**: General-purpose QUIC defaults assume megabyte-scale stream buffers and GSO multi-packet staging buffers per connection. Our racers send **1 byte per second**.
3. **Retained TLS 1.3 handshake state**: After TLS 1.3 completes, `rustls::ServerConnection` retains handshake buffers, framing buffers, and session state for the lifetime of the connection — kilobytes per player sitting untouched for the rest of the race.
4. **General-purpose RFC 9000 connection state**: Even after deleting `tokio`, `quinn`, `wtransport`, and `rustls` handshake state in Stage 3, `quinn_proto::Connection` alone still occupied **6,160 bytes inline + ~12 KiB heap** (`~18.5 KiB/player` = `1,804 MiB` at 100k) for arbitrary multi-stream maps, ACK ranges, PTO trackers, and CID queues.

The fix was deleting the async runtime completely, running **8 shared-nothing threads pinned 1:1 to physical cores**, and evicting both `rustls` and `quinn_proto::Connection` the millisecond each handshake finishes.

---

## Engine 1: 376-Byte `SlimQuicConn` Over 8 Shared UDP Sockets (64.4 MiB Total RAM, 0.00 MiB Kernel Slab)

For HTTP/3 WebTransport (`rooms/quic/src/engine.rs`, `net.rs`, `tls.rs`, `h3.rs`, `slim_quic.rs`), we kept `quinn-proto`, `rustls`, and `wtransport-proto` **strictly as a ~3-millisecond handshake engine**, then evicted them completely once the player entered the lobby.

### 1. Zero-Lock Kernel cBPF Packet Routing + 1:1 Core Pinning

Each of the 8 shards pins itself to a physical core via `libc::sched_setaffinity` (`net.rs:pin_thread_to_core`), binds its own `SO_REUSEPORT` UDP socket (4 MiB RX/TX buffers), and registers a `ShardCidGenerator` that mints 8-byte QUIC Connection IDs satisfying `DCID[0] % num_shards == shard_id`.

An unprivileged **13-instruction classic BPF filter (`SO_ATTACH_REUSEPORT_CBPF`)** inspects byte 0 of the QUIC packet (Linux strips the 8-byte UDP header before running the filter), extracts `DCID[0]` at byte 1 (Short Header 1-RTT) or byte 6 (Long Header), and returns `DCID[0] % shards`:

```rust
// rooms/quic/src/net.rs — unprivileged 13-instruction kernel cBPF filter for QUIC DCID sharding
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

Every packet for a connection — even after mobile IP migration or NAT rebinding — lands directly on the owning shard's `recvmmsg`/`sendmmsg` loop (64-packet batches) with **zero cross-thread locks**.

### 2. Tapping Raw 1-RTT Keys Through Public `rustls 0.23` APIs

In `rustls 0.23`, `Tls13CipherSuite` exposes `quic: Option<&'static dyn rustls::quic::Algorithm>` and `hkdf_provider`. In `rooms/quic/src/tls.rs`, we wrap `TLS13_AES_128_GCM_SHA256` with `TapQuicAes128Alg` and `TapHkdf`:

- During the handshake's `KeyChange::OneRtt`, our `Algorithm` captures the raw **16-byte AES-128-GCM TX/RX packet keys**, **12-byte TX/RX IVs**, **16-byte AES-128 header-protection keys**, and **32-byte TX/RX traffic secrets** (needed for RFC 9001 §6 Key Updates!).
- A short-lived `TapPacketKey` records the exact `local_cid`, `peer_cid` (0–20 bytes parsed directly from the outgoing 1-RTT header), `tx_pn_next`, `rx_max_pn`, and whether the peer's `ACK` frame has acknowledged our initial game snapshot.
- Meanwhile `H3Conn` (`rooms/quic/src/h3.rs`) pre-encodes HTTP/3 `SETTINGS` and `200/403/404/429` responses once globally in `OnceLock<H3Static>` and tracks exact `game_tx_off` and `game_rx_off` byte offsets on the WebTransport bidirectional game stream.

### 3. Evicting `quinn-proto` Into a 376-Byte `SlimQuicConn`

The instant a v3/v4 event or Streamer PvP player is admitted in the lobby and their client ACKs the initial snapshot:

1. We pack all captured 1-RTT crypto keys, secrets, CIDs, peer `SocketAddr`, packet numbers, stream offsets, 64-packet ACK receive mask, and a 64-byte inline reliable TX retransmit buffer into a **`#[repr(C)] pub struct SlimQuicConn` of exactly `376 bytes`** (zero steady-state heap allocations).
2. We push it into a contiguous shard-local `Vec<SlimQuicConn>` indexed by `local_cid: u64` (`FxHashMap<u64, usize>`).
3. We call **`self.endpoint.handle_event(entry.handle, EndpointEvent::drained())`** and drop `ConnEntry` — freeing the entire `quinn_proto::Connection`, `H3Conn`, `rustls`, and `QuicTap` immediately (followed by `libc::malloc_trim(0)` on shard 0 once handshakes drain).

From that moment on, `Shard::process_incoming` intercepts Short Header packets (`(pkt[0] & 0x80) == 0`) by `DCID` **before `quinn_proto::Endpoint` ever sees them** and runs our purpose-built RFC 9000 / RFC 9001 / RFC 9287 1-RTT engine (`rooms/quic/src/slim_quic.rs`):

- Stack AES-128 header protection + AES-128-GCM payload crypto (`aws-lc-rs`), RFC 9287 GREASE QUIC bit, and full **RFC 9001 §6 Key Update** (`HKDF-Expand-Label` `"quic ku"` / `"quic key"` / `"quic iv"` — verified against `quinn-proto`, which randomly triggers key updates every 10–1,000 packets!).
- Complete RFC 9000 varint codec, Appendix A.3 packet number reconstruction, 64-packet multi-range ACK encoder, automatic `MAX_DATA` / `MAX_STREAM_DATA` flow control, `PATH_CHALLENGE` → `PATH_RESPONSE`, NAT migration (peer address updates on authenticated packets), and 200 ms exponential-backoff PTO retransmission.
- Compatibility escape hatch: ChaCha20/AES-256 clients, v1/v2 legacy clients, and 2–10 player private rooms transparently stay on `quinn-proto`.

### Verified 100k `SlimQuicConn` Results

- **100,000 real encrypted QUIC/HTTP3/WebTransport players @ 1 Hz (15 s)**:
  - **100,000 / 100,000 promoted** (`quinn_conns = 0`, `slim_quic = 100,000`, `live_rustls_after_hs = 0`, `rx_dec_fail = 0`, `rtx_sent = 0`).
  - **Server RAM**: **`64.37 MiB` `VmRSS`** (`94.68 MiB` peak `VmHWM` during concurrent handshakes) and **`0.00 MiB` kernel `SUnreclaim` delta** (8 UDP sockets total!).
  - **CPU & latency**: **`0.99` active cores**, **`0.90 ms` mean / `0.80 ms` p50 / `1.79 ms` p95 / `2.26 ms` p99**, **`p95_join = 3.31 s`** (~30,000 full QUIC+TLS 1.3+H3 handshakes/sec!), **1,500,000 / 1,500,000** ordered echoes, **100,000 / 100,000** unique finishes, **0 failures**.
- **100,000 players @ 2 Hz (`200,000 updates/sec` stress)**:
  - **`52.68 MiB` `VmRSS`** (`0.00 MiB` kernel slab), **`1.66` active cores** (down from `4.40` cores on `quinn-proto`), **`30.75 ms` mean / `10.54 ms` p50** (down from `118 / 55 ms` even while sharing 8 cores with 100,000 full `quinn-proto` clients!).
  - Under 200k PPS loopback UDP pressure, our 200 ms PTO engine fired **`rtx_sent = 15,170`** real retransmissions and recovered **100% (`1,200,000 / 1,200,000` ordered echoes, `0` failures)**.
- **Real Chromium WebTransport verification**: Our 10-browser Playwright suite (`rooms/test-quic.cjs`) — private rooms, password locks, kick/ban/unban, OBS capture, and **live 100k Stream PvP + Crowd Wave + rematch** — passed end-to-end directly against the upgraded server.

---

## Engine 2: 80-Byte `LiveConn` + Zero-Dependency Linux `io_uring` TLS 1.3 WebSockets

Safari, iOS, and strict corporate firewalls still need `wss://` over TCP. Our binary WebSocket engine (`rooms/quic/src/wss.rs`, `uring.rs`) runs on TCP port 4433 alongside UDP WebTransport, sharing the exact same certificate and live `Event` instances.

### 1. Exact 80-Byte `LiveConn` (One L1 Cache Line for Crypto)

After `rustls::ServerConnection` finishes the TLS 1.3 handshake (`TLS13_AES_128_GCM_SHA256`, `enable_secret_extraction = true`) and flushes `HTTP/1.1 101 Switching Protocols`, we call `dangerous_extract_secrets()`, copy out the raw TX/RX AES-128-GCM keys, IVs, and sequence numbers, and **drop `rustls::ServerConnection` completely**.

We packed every live player into **exactly 80 bytes** (`size_of::<LiveConn>() == 80`, so **100,000 players = `7.63 MiB` contiguous RAM**) with zero alignment padding:

```rust
// rooms/quic/src/wss.rs — verified `size_of::<LiveConn>() == 80` bytes (100k = 7.63 MiB)
#[repr(C)]
struct LiveConn {
    // Bytes 0..64 (exact 64-byte L1 cache line): RFC 8446 AES-128-GCM keys, IVs & u32 seqs
    // (explicit close guard refuses seq >= 2^31; a 5-min race sends < 1,000 records)
    tx_key: [u8; 16],     // 16 B
    rx_key: [u8; 16],     // 16 B
    tx_iv: [u8; 12],      // 12 B
    rx_iv: [u8; 12],      // 12 B
    tx_seq: u32,          //  4 B
    rx_seq: u32,          //  4 B
    // Bytes 64..80 (16 B, 4-byte aligned, 0 bytes wasted padding):
    fd: i32,              //  4 B — socket FD (O(1) fd_to_live + swap_remove on close)
    slot_serial_end: u32, //  4 B — slot (17b) | serial (14b) | ended (1b)
    place_meta: u32,      //  4 B — place (17b) | round_gen (8b) | version (3b) | flags (4b)
    rate_or_fin_pos: u32, //  4 B — pos (8b) | (FLAG_FINISHED ? finish_ms(24b) : window_sec(16b)+count(8b))
}
```

### 2. Zero-Dependency Linux `io_uring` Backend (`uring.rs`)

Instead of calling `libc::recv` and `libc::send` separately on every 1-byte update, each WSS shard initializes a thread-local Linux `io_uring` ring (`rooms/quic/src/uring.rs`, zero external crates, automatic `epoll` fallback via `KAYBER_IO_ENGINE=uring|epoll`):

- **`IORING_SETUP_SINGLE_ISSUER | IORING_SETUP_COOP_TASKRUN | IORING_SETUP_DEFER_TASKRUN`** — avoids IPI interrupts and defers kernel task work until our shard actually enters the ring.
- **`IORING_REGISTER_PBUF_RING` (`2048 × 128 B` per shard)** + **`IORING_OP_RECV` (`IORING_RECV_MULTISHOT | IOSQE_BUFFER_SELECT`)** — zero per-FD receive buffers; the kernel hands us a 128-byte ring buffer only when a socket receives ciphertext, and we recycle the buffer ID back in 3 instructions.
- **One-shot `POLLIN | POLLOUT` during handshakes** — avoids both write-buffer stalls on 4 KiB `SO_SNDBUF` and any cancel-vs-rearm race when promoting a socket from `rustls` to `RECV_MULTISHOT` (guarded further by a shared per-FD generation counter `fd_gen: Box<[AtomicU16]>`).
- **Batched `IORING_OP_SEND`** (`2048 × 128 B` TX slab per shard) — every 36-byte encrypted progress reply queues into the ring and flushes in one `io_uring_enter` syscall (`enobufs = 0`).

At **100,000 encrypted WSS players @ 2 Hz (`200,000 updates/sec`)**, `io_uring` sustained **1.29 active CPU cores**, **1.47 ms mean / 0.94 ms p50 / 6.40 ms p99**, **23.10 MiB `VmRSS`**, and **3.6 I/O ops per `io_uring_enter`** (`774k` syscalls for `2.8M` RX+TX ops, `0` failures). At 1 Hz (`100k upd/s`), `io_uring` hit **0.86 cores / 0.66 ms mean / 1.30 ms p99** (and `epoll` hit **20.46 MiB `VmRSS` / 0.65 ms mean / 1.29 ms p99**).

### 3. Honest Negative Finding: Why Caching Expanded AES Keys Lost

One of our original hypotheses was that caching expanded `aws_lc_rs::aead::LessSafeKey` structs in a shard-local direct-mapped table (`KeyCache`, controlled by `KAYBER_KEY_CACHE_BITS`) would cut CPU during fast typing bursts by avoiding per-packet key expansion.

We A/B tested it directly at **20,000 encrypted WSS players × 5 Hz (`100,000 updates/sec` hot burst)**:

| Config | Active CPU | Mean / p99 Echo | Server `VmRSS` | Cache Hit Rate |
|---|---:|---|---:|---:|
| **`KAYBER_KEY_CACHE_BITS=0`** *(stack AES-NI per record)* | **0.79 cores** | 0.66 / 1.32 ms | **16.28 MiB** | — |
| **`KAYBER_KEY_CACHE_BITS=12`** *(4,096 slots/shard)* | 0.80 cores | 0.65 / 1.30 ms | 31.68 MiB *(+15.4 MiB)* | 28.8% |

**Why it didn't help**: Each connection has two distinct keys (TX and RX), so 2,500 players/shard means 5,000 keys contending for 4,096 direct-mapped slots, and on AMD Zen 3 (`aes` + `vaes` + `vpclmulqdq`), expanding an AES-128-GCM key schedule inside L1 registers (`AESKEYGENASSIST`, ~35 ns) is **as fast as or faster than taking a cold L3/DRAM cache miss into a 15 MiB key table**. We left `KeyCache` opt-in (`default = 0`). The real next step for crypto CPU at 500k–1M upd/s isn't a bigger cache — it's **true 8-lane VAES/AVX-512 multi-buffer AEAD batching**.

---

## O(1) Game Engine: Zero Sorting, Zero Broadcast Storms, Zero-Packet Tetris Garbage

Fast sockets cannot rescue an O(N²) broadcast loop or O(N log N) leaderboard sort. Three game-layer choices keep ranking and PvP virtually free at 100,000 players (`rooms/quic/src/event.rs`):

1. **Lock-free sharded histograms + wait-free triple-buffered L1 snapshot**: Because both Kayber passage positions (`0..255`) and Brick Tetris 100k line counts (`0..250`) fit in a `u8`, each shard writes only its own cache-line-aligned `#[repr(align(64))] struct ShardCounts { counts: [AtomicU32; 256] }` using plain `Relaxed` loads/stores (zero `LOCK XADD`, zero false sharing). Every `10 ms` (100 Hz; immediate when `crowd <= 512`), one shard sums `8 × 255 = 2,040` integers, runs a reverse prefix sum `ranks[p] = 1 + above`, computes the median and 32-bin OBS Crowd Wave, and publishes the **`~1.1 KiB` `RankSnapshot`** into a wait-free triple-buffered `SnapshotRing`. Every reply looks up rank in **1 array read (~1 ns)**. Measured in `audience_capacity`: **100,000 players × 180 ticks (18M updates + 18M compact packet encodings) = `60.39 ms` (`0.33 ms` per 100k-player tick)**.
2. **1-byte input, 12-byte bit-packed reply, zero-packet Tetris garbage**: Clients send **1 byte** (`pos`, `0xFB` Tetris attack, `0xFC` top-out, or `0xFF` streamer start/rematch). Replies are **12 bytes** (2B length + 8B bit-packed 14-bit serial, 17-bit rank/crowd up to `131,071`, pos, leader + `streamer_pos` + `pvp_flags`). In [Brick Tetris 100k](/tetris), everyone shares one 16-hex 7-bag piece seed (zero piece sync traffic), and streamer garbage attacks increment a single atomic `garbage_seq` whose low 4 bits piggyback in the upper nibble of `pvp_flags` inside every viewer's normal 12-byte reply — **zero extra attack packets**. The 50-byte OBS Crowd Wave (`0xFE`) streams at 10 Hz only to the streamer (`500 B/s`).
3. **Zero-idle-cost hybrid fallback**: Casual 2–10 player private rooms (salted SHA-256 passwords, host kick/ban/unban) and smaller stream lobbies run on a serverless **Cloudflare Durable Objects Worker** (`rooms/worker.js`) so idle rooms cost $0 until you spin up a dedicated `kayber-rooms` host for a massive event.

---

## Scaling Across Continents to Millions: 1-KiB Regional Histogram Fanout (`cluster.rs`)

Even the fastest server in Frankfurt cannot beat the speed of light to Tokyo or São Paulo (~180–250 ms RTT).

Because an entire region's 100,000-player state compresses into **`[u32; 256]` = `1,024 bytes`**, we built a single-MTU UDP regional coordinator and edge relay (`rooms/quic/src/cluster.rs`, wired via `KAYBER_CLUSTER_COORD`, `KAYBER_CLUSTER_UPSTREAM`, `KAYBER_REGION_ID`, and `KAYBER_CLUSTER_KEY`):

- **Edge → Coordinator (`RegionDeltaFrame`, `"KCR1"`)**: 44 B header + 1,024 B histogram + 16 B constant-time truncated HMAC-SHA256 = **`1,084 bytes`** sent at 20 Hz (50 ms).
- **Coordinator → Edge (`GlobalSnapshotFrame`, `"KCG1"`)**: 44 B header + 1,024 B global `ranks` + 32 B global OBS `wave` + 16 B HMAC-SHA256 = **`1,116 bytes`** fanned back at 20 Hz.
- Both frames fit comfortably inside one standard 1,500-byte Ethernet MTU with zero fragmentation, and stale regions evict automatically after 5 seconds of silence.
- Edge nodes publish the coordinator's global snapshot straight into their wait-free `SnapshotRing` (`Event::apply_cluster_snapshot`), so players in São Paulo get local-continent RTT while seeing their **true global rank, global leader, Frankfurt streamer position, and global Tetris garbage counter**.

**Verified 4-continent integration test (`cluster::tests::multiregion_global_ranking_and_bandwidth`)**:

- 1 real `ClusterCoordinator` + 4 real `ClusterEdgeClient` regions (`eu-central`, `us-east`, `ap-northeast`, `sa-east`) × 25,000 players = **100,000 global players**, streamer + 7 Tetris garbage attacks in Region 0, global leader in Region 2.
- **Converged in `45.6–50.8 ms`** (one 20 Hz cycle).
- Verified **byte-for-byte equality** of `RankSnapshot`, `build_v3_reply`, `build_v4_reply`, and `build_streamer_telemetry` against a genuine monolithic 100,000-player `Event` on identical input.
- Rejected 3/3 rogue frames (unsigned, wrong PSK, and 1-bit-flipped valid packet: `auth_failures = 3`).
- **Measured steady-state 20 Hz bandwidth (HMAC-SHA256 signed)**: **21.68 KB/s up + 22.32 KB/s down = `44.00 KB/s` per region** (**176 KB/s** total coordinator traffic across 4 continents and 100,000 players — meaning 12 regions serving **1,200,000+ players** still uses under **530 KB/s** at the coordinator!).

---

## Production Kernel Hygiene — and What Loopback Still Cannot Prove

Loopback (`127.0.0.1`) proves userspace RAM, crypto throughput, RFC 9000/9001 packet framing, PTO recovery, and lock-free scaling — and it forces the server to fight 100,000 real encrypted clients for the same 8 physical cores. It does **not** prove public-internet survivability.

Before pointing 100,000 real browsers on the open internet at a single box, we ship `rooms/quic/scripts/tune-linux-host.sh` for three mandatory Linux production levers — and stay honest about four WAN variables that remain unverified until remote load testing:

1. **Bypass `nf_conntrack` (`iptables -t raw ... -j NOTRACK` on TCP/UDP 4433)**: Leaving connection tracking enabled burns ~320 bytes of kernel memory per flow (~32 MiB at 100k, ~320 MiB at 1M) and contends a global hash table during handshake storms.
2. **Pin NIC RSS queues 1:1 to shard cores** (`ethtool -L`, `irqbalance` off, `/proc/irq/*/smp_affinity`) so NIC softirqs and our pinned `kayber-sN` / `kayber-wss-N` threads stay in the same L2 cache slice. (We intentionally do **not** enable Linux kTLS `SOL_TLS` on commodity NICs: for tiny 12-byte game frames without hardware NIC TLS offload, kTLS allocates per-socket kernel crypto state and *increases* memory without `sendfile()` wins.)
3. **Real WAN `sk_buff` memory & packet loss**: On loopback, `SlimQuicConn` held `0.00 MiB` kernel slab and WSS held `~286 MiB`. Over 50–180 ms internet RTT with real packet loss, TCP send/receive `sk_buff` queues stay populated longer (pushing WSS kernel RAM higher), while `SlimQuicConn`'s 8 UDP sockets avoid per-connection kernel buffers but must rely on its PTO retransmit engine under real WAN jitter.
4. **Thundering-herd browser handshakes & NIC PPS**: 100,000 players @ 1 Hz is 200k–400k PPS (~250 Mbps of ~80-byte Ethernet frames). Pushing a single 8-core box past 500k–1M concurrent players on a 10 Gbps NIC is where **zero-copy `AF_XDP` NIC queues** and **8-lane VAES/AVX-512 multi-buffer AEAD** become the next real frontier.

---

## Try It Live — or Cut the Same 10×–100× Waste From Your Cloud Bill

Every game and benchmark mentioned here is live in the browser:

- **[WebSocket & QUIC Server RAM Calculator](/tools/websocket-quic-ram-calculator/)** — plug in your own concurrency, tick rate, and region count using the exact per-connection figures from this benchmark.
- **[Kayber 3D Typing & 100k Stream PvP](/kayber)** — pure-Rust WebGL2 keyboard trainer, private password-protected rooms, and 100k streamer races.
- **[Brick Tetris 100k](/tetris)** — pure-Rust WebGL2 Battle Royale with synced 7-bag seeds and zero-packet garbage waves.
- **[AI Agent Arcade Benchmark](/benchmarks)** — deterministic evaluation comparing 13 frontier LLM configs across 4 pure-Rust arcade engines.

Most engineering teams don't need 100,000 players in 64 MiB of RAM — **but almost every cloud backend pays the exact same hidden 10×–100× tax**: oversized per-connection memory, chatty JSON serialization, idle always-on clusters, and lock contention masked by scaling up EC2/GKE instances.

If your cloud spend is growing faster than your traffic or a latency-sensitive backend is hitting a wall, I help teams fix the root architecture directly:

- **[Cloud Cost Optimization](/services/cost-optimization)** — cut AWS/GCP bills 20–40% via right-sizing, ARM/Graviton, Karpenter bin-packing, and systems fixes.
- **[Software Architecture Review](/services/architecture-review)** — isolate real memory, lock, and network bottlenecks before committing to a rewrite.
- **[Idea to Production](/services/idea-to-production)** — build lean Rust, Go, and web systems that run on a fraction of typical cloud hardware.
