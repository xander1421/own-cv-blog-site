---
title: "From Blaming a USB Dongle to Fixing Four Bugs in Zephyr and ZMK (BLE 0x3e Root Cause Analysis)"
seoTitle: "Fixing BLE 0x3e in Zephyr & ZMK Split KBs"
date: "2026-12-19"
description: "How raw HCI probes and nRF52840 instrumentation traced split-keyboard BLE 0x3e drops past Linux and Realtek into Zephyr ll_sw and three ZMK bugs."
tags: ["Bluetooth", "BLE", "Zephyr", "ZMK", "Embedded", "Linux", "C", "Debugging", "Split Keyboards"]
image: "./debugging-ble-0x3e-in-zephyr-and-zmk-split-keyboards.webp"
faqs:
  - q: "Why do ZMK split keyboards fail to connect to Linux with Bluetooth error 0x3e (Connection Failed to be Established)?"
    a: "On dual-role nRF52840 centrals maintaining a 7.5 ms link to the peripheral half while advertising to a host, Zephyr's ll_sw link layer does not protect the initial 6-event peripheral transmit window from preemption by the concurrent central link. When a host uses a 15 ms connection interval with a 10 ms transmit window, the 7.5 ms split link divides 15 ms 2:1 and stays phase-locked inside the RX window, aborting all 6 establishment events until 0x3e fires. A second race in lll_adv.c also aborts connectable ADV_IND TX -> CONNECT_IND RX mid-channel."
  - q: "Does updating Realtek RTL8761BU (TP-Link UB500) firmware to the Windows BT 5.4 blob fix BLE 0x3e on Linux?"
    a: "No. A/B testing the official TP-Link Windows BT 5.4 firmware (0xddd5c761) against stock linux-firmware (0xdfc6d922) showed it did not fix 0x3e (32% failure rate in raw HCI probes), added 2-4 event stalls at 7.5 ms, and enabled LL Privacy (0x002d + accept-list filtering) which Linux enables unconditionally—breaking direct bluetoothctl connect and background auto-reconnect for static-random BLE keyboards."
  - q: "Why does enabling CONFIG_ZMK_SPLIT_BLE_CENTRAL_BATTERY_LEVEL_FETCHING corrupt memory on host disconnect?"
    a: "In upstream ZMK, split_central_disconnected() is a global bt_conn_cb that runs for host disconnects too without checking peripheral_slot_index_for_conn(conn) >= 0. For a host connection it returns -EINVAL (-22), which wraps into uint8_t source = 234 and writes peripheral_battery_levels[234] = 0 out of bounds. On our nRF52840 builds, that exact +234 offset landed directly on Zephyr ll_sw's preempt_req and preempt_stop_ack bytes in .bss."
  - q: "Why can a ZMK split peripheral fail to wake or drain battery fast when CONFIG_ZMK_SLEEP=y is enabled?"
    a: "Two separate issues compound each other. First, shields whose kscan0 devicetree node omits wakeup-source; cause kscan_matrix_pm_action() to disconnect all matrix GPIO pins on suspend, making keypress wake impossible. Second, when the central sleeps first, the peripheral's 1.28 s high-duty directed advertising times out with BT_HCI_ERR_ADV_TIMEOUT before Zephyr unrefs the single CONFIG_BT_MAX_CONN=1 slot, causing connected()'s low-duty switch to fail with -ENOMEM and recycled() to loop high-duty advertising indefinitely with no retry on transient errors."
  - q: "Can BLE keyboards run below a 7.5 ms connection interval on Linux?"
    a: "Not on standard BLE 5.x hosts and dongles. The 7.5 ms (6 x 1.25 ms) ACL floor is enforced by the Bluetooth Core Spec, Linux, and the UB500 controller (requesting 5 ms returns HCI 0x12 Invalid Parameters). On current hardware, the lowest practical BLE latency comes from fixing the interval at 7.5 ms, enabling LE 2M PHY, keeping latency=30 (which ZMK cancels on outgoing keypresses), and switching to 0 ms eager press debounce."
---

My wireless split keyboard—a 38-key GEIGEIGEIST TOTEM running [ZMK](https://zmk.dev/) on two Seeed XIAO nRF52840 boards—kept refusing to connect to my Arch/CachyOS desktop over a TP-Link UB500 (`RTL8761BU`) Bluetooth dongle. Half the time it connected on the first try. The other half it hung in a loop of `le-connection-abort-by-local`, `read_pnpid_cb`, and HCI disconnect reason `0x3e` (*Connection Failed to be Established*).

Every forum thread on Linux Bluetooth + Realtek dongles points at the same suspects: *"Realtek RTL8761BU is broken on Linux,"* *"install the Windows firmware blob,"* *"force legacy `LE Create Connection` with a kernel quirk,"* or *"disable LE 2M PHY."*

I didn't want a legacy kernel hack or a cargo-culted workaround. I wanted the actual root cause—measured, not guessed—and a clean fix I could upstream.

What started as a "why won't my keyboard connect" debug session turned into raw HCI probes, live nRF52840 radio-ISR instrumentation, an A/B firmware rejection, four separate real bugs across Zephyr RTOS and ZMK (including a silent `.bss` out-of-bounds write corrupting the Bluetooth Link Layer scheduler on every host disconnect), and three upstream pull requests:

- **Zephyr RTOS ([zephyrproject-rtos/zephyr#130179](https://github.com/zephyrproject-rtos/zephyr/pull/130179)):** `Bluetooth: Controller: Preserve peripheral setup and connectable adv RX`
- **ZMK Firmware ([zmkfirmware/zmk#3593](https://github.com/zmkfirmware/zmk/pull/3593)):** `fix(split): fix peripheral ADV_TIMEOUT race and retry advertising`
- **ZMK Firmware ([zmkfirmware/zmk#3594](https://github.com/zmkfirmware/zmk/pull/3594)):** `fix(split): ignore non-peripheral disconnects and reset battery handle`

This post walks through the full investigation—including the false leads that looked convincing until hard measurements killed them.

---

## The Setup

- **Host:** Linux `7.3.9` (Arch/CachyOS), BlueZ `5.88`, `linux-firmware-realtek` stock `rtl8761bu_fw.bin` (`0xdfc6d922`, BT 5.1) on a TP-Link UB500 (`2357:0604`).
- **Keyboard:** GEIGEIGEIST TOTEM (`xiao_ble//zmk`, nRF52840). Left half is the BLE **central** for the right half (over a `7.5 ms` split link) and simultaneously a BLE **peripheral** to the Linux host. Originally running Mechboards ZMK `v0.3` (Zephyr `3.5.0`), upgraded during diagnosis to ZMK `main` (`603bc3c7`) / Zephyr `v4.1.0+zmk-fixes` (`10ba6d0cb38b`).

Right away, one obvious host bug showed up in `journalctl -u bluetooth`: `/etc/bluetooth/main.conf` had `ReconnectAttempts` and `ReconnectIntervals` placed under `[General]` instead of `[Policy]`, where `bluetoothd` logged `Unknown key` and ignored them. Moving them to `[Policy]` cleaned up the logs, but changed nothing about the `0x3e` storms.

---

## Hypothesis 1 (Killed): "It's the Realtek UB500 Dongle or Linux Extended Connect"

Before blaming either side, I wrote a small raw-HCI C harness (`hci_raw_probe_v2`, using `HCI_CHANNEL_USER` with `bluetoothd` stopped) that drove the UB500 directly across five connection modes:

- `ext_15_ce0`: `LE Extended Create Connection` (`0x0043`), `15 ms` interval (`6..12`), `ce_len=0`
- `leg_15_ce0`: legacy `LE Create Connection` (`0x000d`), `15 ms` interval
- `ext_75_ce0`: extended, fixed `7.5 ms` (`6..6`)
- `leg_75_ce0`: legacy, fixed `7.5 ms` (`6..6`)
- `ext_15_ce4`: extended, `15 ms` (`12..12`), `ce_len=4..12`

Each trial logged `dt_csa` (time from `LE Connection Complete` to the controller's `Channel Selection Algorithm` event, a proxy for where the connection anchor landed inside the interval) and whether the link completed feature exchange or died with `0x3e` after 6 connection events (`~90 ms` at `15 ms`, `~45 ms` at `7.5 ms`).

Two patterns jumped off the screen immediately:

1. **The failures were strongly correlated with anchor phase (`dt_csa`).** When `dt_csa <= 0.65 * interval`, connections mostly succeeded. When `dt_csa > 0.65 * interval` (`hi`), `ext_15` failed **0/20** across both dongles' firmwares.
2. **Swapping in TP-Link's official Windows BT 5.4 firmware (`0xddd5c761`) made things worse, not better.**

| UB500 Firmware | Raw HCI (75 trials) | `ext_15` high-offset (`hi`) | Direct `bluetoothctl connect` (no scan) | Notes |
|---|---:|---:|---:|---|
| Stock `0xdfc6d922` (BT 5.1) + stock ZMK | `69/90` (90-trial run) | `0/12` on `ext` | Works when not `0x3e` | `ll-privacy` off |
| Windows `0xddd5c761` (BT 5.4) + stock ZMK | `51/75` (32% fail) | `0/8` on `ext_15` | **0/1 (hung 6 s)** | Enabled `ll-privacy`, added 2–4 event stalls at `7.5 ms` |

That A/B test was worth its weight in gold. Updating `rtl8761bu_fw.bin` to the newer Windows BT 5.4 blob (`0xddd5c761`) **did not fix `0x3e`**, introduced multi-event stalls at `7.5 ms`, and advertised `HCI_LE_LL_PRIVACY`. Linux `7.3` enables controller address resolution (`0x002d`) unconditionally when a controller advertises LL Privacy, which combined with accept-list filtering (`Filter policy = 0x01`) caused the dongle to drop advertisements from the static-random TOTEM—breaking direct `bluetoothctl connect` and background auto-reconnect completely.

We reverted to stock `0xdfc6d922` and moved the microscope to the other side of the air interface: the keyboard itself.

---

## Finding the Real Culprit: Instrumenting Zephyr's Radio ISR

If the UB500 was failing on specific anchor offsets, was it sending malformed `CONNECT_IND` packets, or was the nRF52840 failing to receive the first packet?

Instead of guessing, I built a diagnostic ZMK `4.1` image for the left half with USB logging on `ttyACM1` and placed minimal telemetry inside Zephyr's `ll_sw` (`ull_peripheral.c` and `ull_conn.c`) to record every incoming `CONNECT_IND` and each of the 6 establishment events: `interval`, `win_size`, `win_offset`, `sca`, `trx_cnt`, and `is_aborted`.

The very first capture settled the debate permanently:

- **The UB500 was innocent.** Every `CONNECT_IND` arriving at the nRF52840 was completely spec-valid and identical: `iv=12` (`15 ms`), `ws=8` (`10.0 ms`), `wo=6` (`7.5 ms`), `sca=0` (`500 ppm`), `cs=1`.
- **The nRF52840 was killing its own receiver.** Across **4/4 `0x3e` failures**, the firmware logged **`is_aborted=1` on 24 out of 24 establishment events**. Every single time the peripheral opened its `10 ms` RX transmit window waiting for the host's first packet, Zephyr's own radio scheduler aborted it before the packet arrived.

Here is why it happened:

```mermaid
sequenceDiagram
    participant Host as "Linux Host (UB500, 15 ms)"
    participant Left as "TOTEM Left (nRF52840 ll_sw)"
    participant Right as "TOTEM Right (7.5 ms split)"

    Host->>Left: "CONNECT_IND (iv=15 ms, win_size=10 ms)"
    Note over Left: "ull_periph_setup() reserves 1.19 ms, not 10 ms"
    loop "Events 0..5 (connect_expire = 6)"
        Left->>Left: "Open 10 ms RX window for Host"
        Right-->>Left: "7.5 ms central link ticker fires mid-window"
        Note over Left: "lll_conn_peripheral_is_abort_cb() -> -ECANCELED (is_aborted=1)"
        Left->>Right: "Service 7.5 ms split link (Host packet missed)"
    end
    Note over Host,Left: "6/6 events aborted -> HCI 0x3e Connection Failed to be Established"
```

Two bugs in Zephyr's `subsys/bluetooth/controller/ll_sw/` conspired together:

1. **Transmit-window preemption (`ull_peripheral.c` + `nordic/lll/lll_conn.c`):** `ull_periph_setup()` only reserves a single normal event slot (`~1.19 ms`), not the full `10 ms` transmit window. Meanwhile, `ull_conn_done()` only sets `lll->forced = 1` when `supervision_expire <= 6`—never during the initial 6-event `connect_expire` countdown. When the concurrent `7.5 ms` central link to the right half (or a passive scan when the right half is off) fires inside that `10 ms` RX window, `lll_conn_peripheral_is_abort_cb()` returns `-ECANCELED` and tears down the radio. Worse, because `7.5 ms` divides `15 ms` evenly (2:1), once the split link falls inside the host's transmit window, it stays **phase-locked inside the window on all 6 consecutive events** until `0x3e` fires.
2. **Connectable advertising RX preemption (`nordic/lll/lll_adv.c`):** After patching Bug 1, `67/67` (100%) of received `CONNECT_IND` packets succeeded on event 0—yet `8/75` (10.7%) of host trials still failed with `0x3e` and **zero** `CONNECT_IND` logged on the keyboard. The math matched `~878 us / 7500 us = 11.7%`: in `lll_adv.c:is_abort_cb()`, non-HDCD connectable advertising unconditionally returns `-ECANCELED` whenever `next != curr` (right under a `/* TODO: prio check */` comment still present on Zephyr `main`), aborting the `ADV_IND TX -> CONNECT_IND RX` sequence mid-channel and dropping unacked `CONNECT_IND` packets.

### Designing the Proper Upstream Fix (Without Starvation or DoS)

A quick hack—setting `lll->forced = 1` during `ull_periph_setup()`—proved the root cause (`67/67` received `CONNECT_IND`s succeeded on `e0`), but overloading `lll->forced` is unsafe for upstream Zephyr: an external device flooding bogus `CONNECT_IND` packets could force the radio to starve an established link or an ISO audio stream.

Instead, we built a lock-free 4-tier priority check ([zephyrproject-rtos/zephyr#130179](https://github.com/zephyrproject-rtos/zephyr/pull/130179)):

```mermaid
flowchart TD
    A["Preemption request (next != curr)"] --> B{"Is current event forced<br/>near supervision timeout?"}
    B -- "Yes (Tier 3)" --> K["Keep current event (return 0)"]
    B -- "No" --> C{"In periph TX window (tx_cnt == 0)<br/>or connectable ADV_IND -> CONNECT_IND?"}
    C -- "No" --> Y["Abort current event (-ECANCELED)"]
    C -- "Yes (Tier 2)" --> D{"Does next pass lll_conn_next_can_yield?"}
    D -- "Scan / Scan Aux" --> K2["Keep (adv clears chan_map_curr = 0)"]
    D -- "Healthy conn: !forced, connect_expire == 0,<br/>supervision margin > max(6, half_timeout)" --> K2
    D -- "Forced / ISO / establishing / degraded conn" --> Y
```

- `ull_conn_lll_is_valid_get()` (`ull_conn.c`) validates that `next` falls within `conn_pool[]` with exact `sizeof(struct ll_conn)` stride before any dereference.
- `ull_conn_lll_can_yield()` (`ull_conn.c`) returns `true` only for a live, non-forced, already-established connection (`connect_expire == 0`) with healthy supervision margin (`supervision_expire == 0` or `> max(6, half_supervision_timeout)`). Forced links, ISO streams, concurrently establishing links, and degraded links return `false` and preempt immediately.
- `lll_conn_next_can_yield()` (`nordic/lll/lll_conn.c`) allows passive/aux scans (`ull_scan_lll_is_valid_get` / `ull_scan_aux_lll_is_valid_get`) and healthy connections to yield.
- `lll_conn_peripheral_is_abort_cb()` protects the transmit window only while `window_size_event_us != 0U && tx_cnt < 1U` (which clears automatically on the first synced packet).
- `lll_adv.c:is_abort_cb()` clears `lll->chan_map_curr = 0U` and returns `0` when preempted by a yielding role during connectable advertising, finishing only the current channel's `~0.58 ms` `ADV_IND TX -> CONNECT_IND RX` before yielding.

On stock UB500 `0xdfc6d922` with this fix flashed onto the TOTEM left half:
- **Raw HCI 75-trial probe:** `75/75` (100%, `0` `0x3e`, `lo` `53/53`, `hi` `22/22`, `15/15` across all 5 modes).
- **Direct `bluetoothctl connect` (no scan):** `15/15` (100%).
- **Live encrypted BlueZ `btmon`:** `16/16` (`0` `0x3e`, `7.50 ms` interval, `latency=30`, `LE 2M PHY`), zero right-half drops.

---

## Cutting Latency to the Spec Floor

With stability solved, I audited every millisecond between switch contact and HID report:

- **BLE connection interval (`7.5 ms`):** Setting `CONFIG_BT_PERIPHERAL_PREF_MIN_INT=6`, `MAX_INT=6`, `LATENCY=30`, `TIMEOUT=400` and updating BlueZ's cached `MaxInterval=6` locks the link to `7.50 ms` (`133.3 Hz`) instead of `15 ms`. On Linux `7.3` + BT 5.1, `7.5 ms` is a hard floor (`5 ms` is rejected with `0x12 Invalid Parameters`). Keeping `latency=30` saves idle battery without adding keypress latency because Zephyr calls `ull_periph_latency_cancel()` as soon as an outgoing HID packet queues.
- **Radio & scan path:** Verified edge-interrupt `kscan` (`POLLING` off, `WAIT_BEFORE_INPUTS=0`, `WAIT_BETWEEN_OUTPUTS=0`), `LE 2M PHY` enabled, `+8 dBm` TX power, and `1000 Hz` USB HID (`bInterval=1`).
- **Eager press debounce (`0 ms` press / `5 ms` release):** Setting `CONFIG_ZMK_KSCAN_DEBOUNCE_PRESS_MS=0` and `CONFIG_ZMK_KSCAN_DEBOUNCE_RELEASE_MS=5` cuts `5 ms` off every keypress (registering on first contact, debouncing on release) without touching the split link. That drops average BLE keypress latency from `~12.5 ms` to `~3.75 ms` on the left half (`~7.5 ms` on the right).

Re-running the full verification suite with `lowlat` firmware confirmed **`75/75` raw HCI**, **`15/15` direct connect**, and **`16/16` live encrypted `btmon`** (`0` `0x3e`, `7.50 ms`, `LE 2M PHY`).

---

## Then Three More Bugs Showed Up

Adding two quality-of-life features—**dual-half battery reporting** and **30-minute deep sleep**—exposed three real bugs in ZMK and the shield config.

### Bug 2: Out-of-Bounds `.bss` Write Corrupting Zephyr's `preempt_req` (`zmkfirmware/zmk#3594`)

Enabling peripheral battery proxy (`CONFIG_ZMK_SPLIT_BLE_CENTRAL_BATTERY_LEVEL_FETCHING=y` + `PROXY=y`) immediately exposed both halves as separate `0x180f` / `0x2a19` GATT characteristics (`bas` before `bas_aux`), so my Waybar script (`TotemBattery.sh`) read `93%` / `89%` on the first try.

**Except** the very next 75-trial raw HCI run suddenly dropped from two consecutive `75/75` runs to **`72/75`** (`3` unexpected `0x3e` failures on low-offset trials).

Why would enabling battery fetching break link-layer preemption?

Auditing `app/src/split/bluetooth/central.c` found it in seconds: `split_central_disconnected()` is registered as a global `bt_conn_cb` and fires for **host** (`archbox`) disconnects too—not just split peripherals. Unlike `split_central_connected()`, it never checked `peripheral_slot_index_for_conn(conn) >= 0`:

```c
// app/src/split/bluetooth/central.c (upstream)
struct peripheral_event_wrapper ev = {
    .source = peripheral_slot_index_for_conn(conn), // returns -EINVAL (-22) for host!
    .event = {.type = ZMK_SPLIT_TRANSPORT_PERIPHERAL_EVENT_TYPE_BATTERY_EVENT,
              .data = {.battery_event = { .level = 0 }}}};
```

Storing `-22` in `uint8_t source` silently wrapped it to **`234`**. Then `app/src/split/central.c` executed:

```c
peripheral_battery_levels[source] = ev.data.battery_event.level; // NO bounds check!
```

Running `nm -n` on our two compiled ELFs showed **exact memory addresses** where `&peripheral_battery_levels + 234` landed:

- In `build-left-final` (the `72/75` run): `0x20009f7e + 234 = 0x2000a068` = **`preempt_stop_ack`** in Zephyr `ll_sw`!
- In `build-left-repo`: `0x20009fb2 + 234 = 0x2000a09c` = **`preempt_req`** in Zephyr `ll_sw`!

Every single time the Linux host disconnected, ZMK zeroed out Zephyr's BLE radio preemption state machine in `.bss`.

Checking upstream showed [zmkfirmware/zmk#3522](https://github.com/zmkfirmware/zmk/issues/3522) and [zmkfirmware/zmk#3556](https://github.com/zmkfirmware/zmk/pull/3556) already added a defensive bounds check in `app/src/split/central.c`, and [#3539](https://github.com/zmkfirmware/zmk/pull/3539) guarded `split_central_connected()`, while [#3538](https://github.com/zmkfirmware/zmk/pull/3538) fixed `start_scanning()` retries—but **nothing** guarded `split_central_disconnected()` itself, nor cleared `slot->batt_lvl_subscribe_params.value_handle = 0` in `release_peripheral_slot()` (which can short-circuit GATT discovery on peripheral reconnect before BAS re-subscribes). I opened [zmkfirmware/zmk#3594](https://github.com/zmkfirmware/zmk/pull/3594) to fix both cleanly with zero conflict against `#3556`, `#3539`, and `#3538`.

### Bug 3: Missing `wakeup-source;` Would Have Bricked Deep Sleep Wake

Before turning on `CONFIG_ZMK_SLEEP=y`, checking `kscan_gpio_matrix.c` and `totem.dtsi` caught a silent trap: the stock Mechboards `totem.dtsi` omits `wakeup-source;` on `&kscan0`. Without it, `zmk_pm_suspend_devices()` calls `kscan_matrix_pm_action(PM_DEVICE_ACTION_SUSPEND)`, which explicitly sets every matrix row and column to `GPIO_DISCONNECTED` before `sys_poweroff()`—making keypress wake impossible.

Adding a 4-line `config/default.overlay` (`&kscan0 { wakeup-source; };`) and verifying `PM_DEVICE_FLAG_WS_CAPABLE` (`0x08`) and `pm_device_wakeup_enable()` in both compiled ELFs fixed that before flashing.

### Bug 4: Peripheral `BT_HCI_ERR_ADV_TIMEOUT` Race With `CONFIG_BT_MAX_CONN=1` (`zmkfirmware/zmk#3593`)

After flashing deep sleep to both halves and letting the keyboard idle for ~50 minutes, pressing keys woke the left half cleanly (`08:01:16`)—while the right half stayed completely unresponsive (`--` in Waybar) even when pressing keys on the right half.

Instead of guessing, one 5-second test isolated it: tapping the physical reset button **once** on the right half brought it back instantly (proving left's scanner was fine)—and its battery had dropped from `89%` (pre-USB) to `84%`, faster than the central left half (`93% -> 90%`).

Reading `app/src/split/bluetooth/peripheral.c` alongside Zephyr's `subsys/bluetooth/host/hci_core.c` revealed a deterministic thread-priority race whenever the central sleeps first (or the peripheral wakes before the central):

1. Right starts 1.28 s high-duty directed advertising (`BT_LE_ADV_CONN_DIR`, `+8 dBm`), occupying its only `acl_conns[0]` slot (`CONFIG_BT_MAX_CONN=1`).
2. After 1.28 s, `le_conn_complete_adv_timeout()` runs on the BT RX thread (prio `8`):
   - First it calls `bt_conn_set_state(conn, BT_CONN_DISCONNECTED)`, invoking `connected(conn, BT_HCI_ERR_ADV_TIMEOUT)` **while `conn` still holds `acl_conns[0]`**.
   - `connected()` sets `low_duty_advertising = true` and submits `advertising_work` to the cooperative system workqueue (prio `-1`).
   - System workqueue immediately **preempts BT RX before `bt_conn_unref(conn)` runs** → `bt_le_adv_start(BT_LE_ADV_CONN_DIR_LOW_DUTY)` fails with `-ENOMEM`.
3. BT RX resumes and calls `bt_conn_unref(conn)`, freeing `acl_conns[0]` and triggering `recycled()`.
4. `recycled()` unconditionally overwrites `low_duty_advertising = false` and restarts high-duty `+8 dBm` directed advertising—locking the peripheral in an endless 1.28 s high-duty burn loop. Worse, `advertising_cb()` has **zero retry**: if `start_advertising()` ever fails transiently inside `recycled()`, the peripheral stops advertising permanently until physically reset.

The fix ([zmkfirmware/zmk#3593](https://github.com/zmkfirmware/zmk/pull/3593)) is surgical: on `BT_HCI_ERR_ADV_TIMEOUT`, only set `low_duty_advertising = true` in `connected()` and let `recycled()` start low-duty advertising once `acl_conns[0]` is free; reset `low_duty_advertising = false` on `connected(..., 0)` and `disconnected()`; and switch `advertising_work` to `K_WORK_DELAYABLE_DEFINE` so transient errors (`err < 0 && err != -EALREADY`) retry after `500 ms` instead of dying silently.

---

## Results and What Remains Unverified

All fixes now live in a self-contained reproducible build repo (`totem-zmk-config`) with pinned ZMK/Zephyr commits, idempotent patch application, automated `.config` / DTS / ELF / UF2 verification, and a clean Waybar script that renders sleeping peripherals as `--` instead of red `0%`.

| Stage | Raw HCI (75 trials) | Encrypted BlueZ Reconnects | Live Latency & Features |
|---|---:|---:|---|
| Stock UB500 `0xdfc6d922` + ZMK `v0.3` | `69/90` (`0/12` `ext` `hi`) | Frequent `0x3e` storms | `15 ms`, `5 ms` debounce, 1 battery |
| Windows UB500 `0xddd5c761` + ZMK `v0.3` | `51/75` (32% fail) | `0/1` direct connect (broken by `ll-privacy`) | Worse stalls at `7.5 ms` |
| Stock UB500 + Zephyr 4-tier fix + `lowlat` | **`75/75` (100%)** | **`16/16` (`0` `0x3e`)** | `7.50 ms`, `LE 2M PHY`, `0 ms` press |
| + Dual battery proxy *(before ZMK OOB fix)* | `72/75` (`preempt_stop_ack` hit) | `16/16` | Both halves live (`93%` / `89%`) |
| + Both ZMK split fixes + 30 min deep sleep | — *(not re-run)* | **`11/11` HID binds (`0` errors)** | `7.50 ms`, `LE 2M PHY`, `0 ms` press, `93%` / `93%`, Studio lock |

**Honest caveat:** Everything above is verified on real hardware except one item—the next full 30-minute deep-sleep/keypress-wake cycle on the right half with the `peripheral.c` fix live. If the right half wakes cleanly on keypress, the `ADV_TIMEOUT` race was the sole cause; if it still needs a reset tap, that isolates a right-half `SYSTEM OFF` hardware wake issue independently of BLE.

## Takeaways

1. **Measure both ends of the wire.** Blaming Realtek + Linux looked completely reasonable from `btmon` alone. Ten lines of instrumentation inside Zephyr's radio ISR proved the dongle's `CONNECT_IND` packets were valid and the keyboard was aborting its own RX window `24/24` times.
2. **A/B test firmware "upgrades."** The newer Windows BT 5.4 blob broke Linux auto-reconnect via `ll-privacy` while fixing zero `0x3e` drops.
3. **Never ignore a `75/75 -> 72/75` regression.** That 3-trial dip looked like RF noise until `nm -n` proved `&peripheral_battery_levels + 234` landed straight on `preempt_stop_ack` in `.bss`.
4. **Check upstream before opening PRs.** Checking `zmkfirmware/zmk` first caught `#3522`, `#3556`, `#3538`, and `#3539`, letting us file cleanly scoped, non-conflicting PRs ([Zephyr #130179](https://github.com/zephyrproject-rtos/zephyr/pull/130179), [ZMK #3593](https://github.com/zmkfirmware/zmk/pull/3593), [ZMK #3594](https://github.com/zmkfirmware/zmk/pull/3594)) instead of duplicating work.
