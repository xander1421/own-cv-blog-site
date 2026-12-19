---
title: "Debugging BLE 0x3e in Zephyr and ZMK: Five Bugs, Two Red Herrings, and Four Upstream PRs"
seoTitle: "Fixing BLE 0x3e & 5 Bugs in Zephyr & ZMK"
date: "2026-12-19"
description: "How a flaky BLE 0x3e split keyboard led to five real bugs across Zephyr and ZMK, two falsified red herrings, an ARM Thumb-2 NULL jump, and four upstream PRs."
tags: ["Bluetooth", "BLE", "Zephyr", "ZMK", "Embedded", "Linux", "C", "Debugging", "ARM", "Split Keyboards"]
image: "./debugging-ble-0x3e-in-zephyr-and-zmk-split-keyboards.webp"
faqs:
  - q: "Why do dual-role ZMK split keyboards fail with BLE HCI disconnect reason 0x3e on Linux?"
    a: "On a dual-role nRF52840 central running Zephyr ll_sw, two radio-scheduler bugs preempt host establishment. First, ull_periph_setup() only reserves a normal ~1.19 ms slot rather than the host's 10 ms transmit window and never marks connect_expire events forced, so a concurrent 7.5 ms split link phase-locks 2:1 across all six establishment events until 0x3e. Second, non-HDCD connectable advertising in lll_adv.c unconditionally returns -ECANCELED under a TODO priority check, aborting ADV_IND TX to CONNECT_IND RX turn-arounds ~11.7% of the time. A 4-tier lock-free priority fix (zephyrproject-rtos/zephyr#130179) took raw HCI establishment from ~68-77% to 75/75 (100%)."
  - q: "Does flashing TP-Link's Windows Bluetooth 5.4 firmware (0xddd5c761) fix BLE 0x3e on the UB500 under Linux?"
    a: "No. An A/B raw-HCI benchmark against stock linux-firmware-realtek rtl8761bu_fw.bin (0xdfc6d922, BT 5.1) showed the Windows 0xddd5c761 blob failed 32% of trials (51/75), added 2-4 event stalls at 7.5 ms, and advertised HCI_LE_LL_PRIVACY. Linux 7.3 enables controller address resolution (0x002d) unconditionally when LL Privacy is advertised, which combined with accept-list filtering (Filter policy 0x01) dropped advertisements from the static-random keyboard and broke direct bluetoothctl connect and background auto-reconnect."
  - q: "How did enabling ZMK split battery proxying cause BLE 0x3e regressions?"
    a: "In ZMK app/src/split/bluetooth/central.c, split_central_disconnected() is a global bt_conn_cb that fires on host disconnects without verifying peripheral_slot_index_for_conn(conn) >= 0. For a host link it returns -EINVAL (-22), which wraps to uint8_t 234 and writes peripheral_battery_levels[234] = 0 out of bounds. In compiled nRF52840 ELFs, offset +234 landed directly on Zephyr ll_sw's preempt_stop_ack (0x2000a068) and preempt_req (0x2000a09c) in .bss, silently zeroing the radio preemption state machine on every host disconnect (fixed in zmkfirmware/zmk#3594)."
  - q: "Why can a ZMK split peripheral refuse to reconnect after deep sleep and drain battery faster than the central?"
    a: "Two separate issues compound here. First, if the keyboard shield omits wakeup-source; on &kscan0, zmk_pm_suspend_devices() sets every matrix row and column to GPIO_DISCONNECTED before sys_poweroff(), preventing keypress wakeup. Second, in app/src/split/bluetooth/peripheral.c under CONFIG_BT_MAX_CONN=1, BT_HCI_ERR_ADV_TIMEOUT runs on the BT RX thread (prio 8) while acl_conns[0] is still occupied; submitting advertising_work to cooperative sysworkq (prio -1) preempts BT RX before bt_conn_unref(), failing low-duty advertising with -ENOMEM before recycled() resets low_duty_advertising = false and traps the peripheral in an endless +8 dBm high-duty burn loop (fixed in zmkfirmware/zmk#3593)."
  - q: "Why does CONFIG_ZMK_KSCAN_DEBOUNCE_PRESS_MS=0 with CONFIG_ZMK_SLEEP=y hard-crash a ZMK keyboard on wake?"
    a: "In ZMK app/src/physical_layouts.c, zmk_physical_layouts_select_layout() calls pm_device_action_run(active->kscan, PM_DEVICE_ACTION_RESUME) before kscan_config() installs the callback. Resume immediately runs kscan_matrix_read(). With eager 0 ms press debounce, any key still held or tapped at t ≈ 385 ms triggers changed = true and executes blx r7 with data->callback == NULL, causing a Cortex-M4 UsageFault into arch_system_halt() before USB initializes. Fixed in zmkfirmware/zmk#3595 by calling kscan_config() before PM resume and adding NULL guards across all five ZMK kscan drivers."
  - q: "What BLE latency and deep-sleep battery life are achievable on an nRF52840 split keyboard after these fixes?"
    a: "Locking the ACL interval to the BLE 5.x spec floor of 7.50 ms (133.3 Hz) with LE 2M PHY, +8 dBm TX power, latency=30 (cancelled immediately on outgoing HID packets via ull_periph_latency_cancel()), and 0 ms eager press / 5 ms release debounce cuts average BLE keypress latency from ~12.5 ms to ~3.75 ms (left) and ~7.5 ms (right). With all five fixes applied and pure stock sys_poweroff(), a 7-hour-20-minute deep-sleep soak dropped 0% battery on the left half (92% before and after, versus -5% in 48 minutes while halted) and woke instantaneously on keypress."
---

Every time I powered on my 38-key GEIGEIGEIST TOTEM split wireless keyboard on Linux, connecting was a coin flip. Half the time it paired cleanly and typed without a hitch. The other half devolved into a reconnect storm: `bluetoothd` cycling through `le-connection-abort-by-local`, `read_pnpid_cb`, and the infamous Bluetooth LE disconnect reason **`0x3e`** (*Connection Failed to be Established*).

My setup was ordinary: Linux `7.3.9` (Arch/CachyOS), BlueZ `5.88`, a TP-Link UB500 USB Bluetooth dongle (`2357:0604`, Realtek `RTL8761BU`) running stock `linux-firmware-realtek` (`rtl8761bu_fw.bin`, `0xdfc6d922`, BT 5.1), and two Seeed Studio XIAO nRF52840 controllers (`xiao_ble//zmk`) starting on MechboardsLTD ZMK `v0.3` (Zephyr `3.5.0`). In a ZMK split topology, the left half acts as a dual-role node — maintaining a `7.5 ms` BLE central link to the right half while simultaneously acting as a BLE peripheral to the Linux host. The right half runs as a single-connection peripheral (`CONFIG_BT_MAX_CONN=1`).

Search the web for Linux + Realtek UB500 + `0x3e`, and every thread prescribes the same folklore: the Linux firmware blob is broken, grab TP-Link's Windows Bluetooth 5.4 `.bin`, toggle a few BlueZ keys, and move on.

I refused to take a forum superstition on faith. Instead, I instrumented both ends of the radio link — from raw HCI sockets in C on the host down to Zephyr's link-layer ISRs, `.bss` symbol tables, and a six-instruction ARM Thumb-2 watchdog handler on the nRF52840. One afternoon's bug hunt turned into **five distinct bugs**, **two cleanly falsified red herrings**, and **four upstream pull requests** across Zephyr RTOS and ZMK Firmware — ending with a zero-day NULL-callback UsageFault hiding inside ZMK's boot sequence.

---

## Act I — Killing False Lead #1: The Innocent Dongle

Before touching firmware, I cleared one minor host hygiene issue: `/etc/bluetooth/main.conf` had `ReconnectAttempts=7` and `ReconnectIntervals=1,2,4,8,16,32,64` placed under `[General]` instead of `[Policy]`, causing `bluetoothd` to log `Unknown key` and ignore both settings. Moving them under `[Policy]` cleaned up the daemon startup logs and changed the `0x3e` failure rate by exactly zero.

To isolate the Realtek dongle from BlueZ userspace entirely, I stopped `bluetoothd` and wrote a raw-HCI C harness (`hci_raw_probe_v2`) bound directly to `HCI_CHANNEL_USER`. The harness drove the UB500 through five connection-parameter matrices (15 trials per mode = 75 trials per run, plus a 90-trial baseline):

- `ext_15_ce0`: `LE Extended Create Connection` (`0x0043`), `15 ms` (`6..12`), `ce_len=0`
- `leg_15_ce0`: legacy `LE Create Connection` (`0x000d`), `15 ms` (`6..12`)
- `ext_75_ce0`: extended, fixed `7.5 ms` (`6..6`)
- `leg_75_ce0`: legacy, fixed `7.5 ms` (`6..6`)
- `ext_15_ce4`: extended, `15 ms` (`12..12`), `ce_len=4..12`

For every trial, the probe logged `dt_csa` — the elapsed time between `LE Connection Complete` and the `Channel Selection Algorithm` event, acting as a proxy for where the connection anchor landed inside the interval — and whether feature exchange completed or aborted with `0x3e` after six connection events (`~90 ms` at `15 ms`, `~45 ms` at `7.5 ms`).

The numbers immediately ruled out random RF interference. Failures were sharply phase-correlated with `dt_csa`:

- When `dt_csa <= 0.65 * interval` (`lo`), connections generally succeeded.
- When `dt_csa > 0.65 * interval` (`hi`), `ext_15` failed **0/20** across both dongle firmwares.

Next, I ran the A/B test everyone online skips: stock `linux-firmware-realtek` `0xdfc6d922` (BT 5.1) versus TP-Link's official Windows BT 5.4 firmware (`0xddd5c761`), both against stock ZMK:

| UB500 Firmware | Raw HCI Pass Rate | `ext_15` High-Phase (`hi`) | 7.5 ms Behavior | Direct `bluetoothctl connect` & Auto-Reconnect |
|---|---:|---:|---|---|
| Stock Linux `0xdfc6d922` (BT 5.1) | **69/90** (76.7%) | **0/12** (`0%`) | Clean when synced | Works whenever not `0x3e` (`ll-privacy` off) |
| Windows `0xddd5c761` (BT 5.4) | **51/75** (68.0%, 32% fail) | **0/8** (`0%`) | Added 2–4 event stalls | **Broken** (`0/1`, hung 6 s) |

Not only did TP-Link's Windows BT 5.4 firmware fail *more* often (`51/75`), it actively broke Linux Bluetooth reconnection. Because `0xddd5c761` advertises `HCI_LE_LL_PRIVACY`, Linux `7.3` unconditionally enables controller address resolution (`0x002d`). Combined with BlueZ's accept-list filtering (`Filter policy = 0x01`), the dongle silently dropped advertisements from the static-random TOTEM, hanging direct `bluetoothctl connect` for 6 seconds and breaking background auto-reconnect completely.

I reverted to stock `0xdfc6d922`, confirmed it active in the kernel log, and closed the book on False Lead #1. Whatever was killing `hi`-phase connections lived on the nRF52840.

---

## Act II — Inside Zephyr's Radio ISR (Bug #1: [zephyrproject-rtos/zephyr#130179](https://github.com/zephyrproject-rtos/zephyr/pull/130179))

I rebased the keyboard onto ZMK `main` (`603bc3c75759ae59ead26d7e772f91157833a2e8`), which imports `zmkfirmware/zephyr` `v4.1.0+zmk-fixes` (`10ba6d0cb38b`), and instrumented Zephyr's open-source link layer (`subsys/bluetooth/controller/ll_sw/ull_peripheral.c` and `ull_conn.c`) on the left nRF52840 over USB CDC (`ttyACM1`). For every incoming `CONNECT_IND` and each of the six establishment events, the firmware logged `interval`, `win_size`, `win_offset`, `sca`, `trx_cnt`, and `is_aborted`.

The very first failure ended all speculation:

- Every `CONNECT_IND` transmitted by the UB500 was spec-valid and identical: `iv=12` (`15 ms`), `ws=8` (`10.0 ms`), `wo=6` (`7.5 ms`), `sca=0` (`500 ppm`), `cs=1`.
- Across **4/4 `0x3e` failures**, the left nRF52840 logged **`is_aborted=1` on 24/24 establishment events** (`6 × 4`).

The host was transmitting fine. The keyboard's own radio scheduler was killing its receiver before the host packet arrived — and there were **two** separate bugs in `subsys/bluetooth/controller/ll_sw/` conspiring to do it.

### Sub-bug 1a: 2:1 Phase-Locked Transmit-Window Preemption

In `ull_peripheral.c`, `ull_periph_setup()` only reserves a normal `~1.19 ms` event slot on the ticker, not the full `10.0 ms` transmit window advertised in `CONNECT_IND`. Meanwhile, `ull_conn_done()` only marks a link non-preemptible (`lll->forced = 1`) once `supervision_expire <= 6` — never during the initial 6-event `connect_expire` establishment countdown.

Now put the left half's concurrent `7.5 ms` split central link (or a passive scan when the right half is powered off) on the same radio. Whenever that `7.5 ms` event lands inside the host's `10.0 ms` RX transmit window, Zephyr invokes `lll_conn_peripheral_is_abort_cb()`, which returns `-ECANCELED` and aborts the host RX window on the spot.

Because `7.5 ms` divides `15.0 ms` evenly (`2:1`), the collision is not transient. Once the split link lands inside the host's transmit window on Event 0, it stays **phase-locked inside the window across all six consecutive establishment events** until both peers time out with `0x3e`:

```mermaid
sequenceDiagram
    participant Host as Linux Host (UB500, 15.0 ms interval)
    participant LeftRX as Left nRF52840 (Host Peripheral RX, 10.0 ms win)
    participant LeftSplit as Left nRF52840 (Split Central, 7.5 ms)

    Host->>LeftRX: CONNECT_IND (iv=12 / 15 ms, ws=8 / 10 ms, wo=6 / 7.5 ms)
    Note over LeftRX: Event 0 opens 10 ms RX transmit window (connect_expire=6)
    LeftSplit->>LeftRX: Split tick fires inside window -> is_abort_cb() returns -ECANCELED
    Note over LeftRX: is_aborted=1 (Host packet missed)
    LeftSplit->>LeftSplit: Next split tick (+7.5 ms, between host events)
    Note over LeftRX: Event 1 (+15.0 ms) opens RX window (connect_expire=5)
    LeftSplit->>LeftRX: Split tick (+15.0 ms = 2 x 7.5 ms) -> phase-locked abort!
    Note over LeftRX: Repeats across Events 2..5 -> 6/6 is_aborted=1
    Host--xLeftRX: Disconnect Reason 0x3e (Connection Failed to be Established)
```

That 2:1 phase-lock directly explained the `dt_csa > 0.65 * interval` cliff (`0/20`) from Act I.

### Sub-bug 1b: The `/* TODO: prio check */` Blind Spot in Connectable Advertising

As a quick diagnostic proof, I temporarily forced `lll->forced = 1` during establishment and re-ran the 75-trial raw HCI suite. Every single `CONNECT_IND` that the keyboard received now succeeded on Event 0: **67/67 (100%)**.

Yet **8/75 (10.7%)** host trials *still* failed with `0x3e` — and for all eight, the nRF52840 logged **zero** `CONNECT_IND` packets.

Check the airtime ratio: an advertising turn-around occupies roughly `878 µs` against a `7,500 µs` split interval (`878 / 7500 = 11.7%`). Opening `subsys/bluetooth/controller/ll_sw/nordic/lll/lll_adv.c`, right inside `is_abort_cb()`, revealed the culprit sitting directly under a literal comment:

```c
/* subsys/bluetooth/controller/ll_sw/nordic/lll/lll_adv.c */
static int is_abort_cb(void *next, void *curr, lll_prepare_cb_t *resume_cb)
{
	/* TODO: prio check */
	if (next != curr) {
		if (0) {
#if defined(CONFIG_BT_PERIPHERAL)
		} else if (lll->is_hdcd) {
			/* ... */
			return -EAGAIN;
#endif /* CONFIG_BT_PERIPHERAL */
		} else {
			return -ECANCELED;
		}
	}
```

For non-HDCD connectable advertising, `is_abort_cb()` returned `-ECANCELED` unconditionally whenever `next != curr`. Whenever the split central link fired during the `ADV_IND TX -> CONNECT_IND RX` turn-around, the nRF52840 tore down its receiver right after broadcasting `ADV_IND`. The UB500 dutifully transmitted `CONNECT_IND` into an empty room, entered connection state, and six events later logged `0x3e`.

### Why `lll->forced = 1` Is Unsafe — and the 4-Tier Lock-Free Fix

Leaving `lll->forced = 1` enabled during setup would fix my keyboard, and it would also introduce an upstream denial-of-service vector: an external attacker flooding bogus `CONNECT_IND` packets could force repeated unpreemptible `10 ms` RX windows and starve an established link or an ISO audio stream.

Instead, I designed a lock-free **4-tier priority check** in [zephyrproject-rtos/zephyr#130179](https://github.com/zephyrproject-rtos/zephyr/pull/130179) (alongside cherry-picking upstream commit `6a5fa60a` in `ull_peripheral.c` to subtract `lll->periph.window_widening_periodic_us` on Event 0):

```mermaid
flowchart TD
    A["Radio preemption request in is_abort_cb(next, curr)"] --> B{"Is curr Tier 3 forced?"}
    B -- "Yes" --> KEEP["Return 0 (keep radio)"]
    B -- "No" --> C{"Is curr in active setup window or connectable ADV_IND->CONNECT_IND?"}
    C -- "No" --> YIELD["Return -ECANCELED (yield)"]
    C -- "Yes" --> D{"Is next a passive or aux scan?"}
    D -- "Yes" --> ADVCHECK{"Is curr connectable adv?"}
    D -- "No" --> E{"Is next a valid conn_pool link?"}
    E -- "No (ISO / unknown)" --> YIELD
    E -- "Yes" --> F{"Non-forced, connect_expire==0, supervision_expire > max(6, half_to)?"}
    F -- "No (degraded / establishing)" --> YIELD
    F -- "Yes (healthy link)" --> ADVCHECK
    ADVCHECK -- "Yes" --> FIN["Set lll->chan_map_curr = 0U, return 0 (finish ~0.58 ms channel)"]
    ADVCHECK -- "No" --> KEEP
```

Because `is_abort_cb()` executes in radio ISR context and `next` is an opaque `void *` that could point to an advertising set, scanner, ISO stream, or connection, `ull_conn_lll_is_valid_get()` validates both pointer bounds and `sizeof(struct ll_conn)` stride against `conn_pool[]` before dereferencing anything:

```c
/* subsys/bluetooth/controller/ll_sw/ull_conn.c */
struct lll_conn *ull_conn_lll_is_valid_get(struct lll_conn *lll)
{
	uintptr_t ptr = (uintptr_t)lll;
	uintptr_t start = (uintptr_t)&conn_pool[0].lll;
	uintptr_t end = (uintptr_t)&conn_pool[CONFIG_BT_MAX_CONN - 1U].lll;

	if ((ptr < start) || (ptr > end) ||
	    (((ptr - start) % sizeof(struct ll_conn)) != 0U)) {
		return NULL;
	}

	return lll;
}

bool ull_conn_lll_can_yield(struct lll_conn *lll)
{
	uint16_t supervision_expire;
	uint32_t conn_interval_us;
	struct ll_conn *conn;
	uint16_t half_to;

	lll = ull_conn_lll_is_valid_get(lll);
	if (!lll || (lll->handle >= CONFIG_BT_MAX_CONN) ||
	    lll->forced || !lll->interval) {
		return false;
	}

	conn = CONTAINER_OF(lll, struct ll_conn, lll);
	if (*(const volatile uint16_t *)&conn->connect_expire != 0U) {
		return false;
	}

	supervision_expire = *(const volatile uint16_t *)&conn->supervision_expire;
	if (supervision_expire == 0U) {
		return true;
	}

	if (lll->interval >= BT_HCI_LE_INTERVAL_MIN) {
		conn_interval_us = (uint32_t)lll->interval * CONN_INT_UNIT_US;
	} else {
		conn_interval_us = ((uint32_t)lll->interval + 1U) *
				   CONN_LOW_LAT_INT_UNIT_US;
	}

	/* Keep at least half the supervision timeout (and > 6 events) in reserve
	 * so repeated incoming CONNECT_INDs cannot starve an active link.
	 */
	half_to = RADIO_CONN_EVENTS((conn->supervision_timeout * 10U * USEC_PER_MSEC),
				    conn_interval_us) >> 1U;
	return (supervision_expire > CONN_ESTAB_COUNTDOWN) &&
	       (supervision_expire > half_to);
}
```

Then `lll_conn_next_can_yield()` approves yielding for passive/aux scans (`ull_scan_lll_is_valid_get` / `ull_scan_aux_lll_is_valid_get`) and healthy connections. In `lll_conn_peripheral_is_abort_cb()`, the transmit window is preserved only while `lll->periph.window_size_event_us && (tx_cnt < 1U)` — automatically releasing priority on the very first synced packet. And in `lll_adv.c:is_abort_cb()`, connectable advertising clears `lll->chan_map_curr = 0U` and returns `0`, finishing only the current channel's `~0.58 ms` `ADV_IND TX -> CONNECT_IND RX` turn-around before yielding:

```c
/* subsys/bluetooth/controller/ll_sw/nordic/lll/lll_adv.c */
		} else if (lll->conn && !lll->conn->periph.cancelled &&
			   !lll->conn->periph.initiated &&
			   lll_conn_next_can_yield(next)) {
			/* Finish only the current channel's ADV_IND TX -> CONNECT_IND RX
			 * (~0.58 ms) so an unacked CONNECT_IND is not missed, then skip
			 * remaining channels. Yield immediately to forced/ISO/degraded links.
			 */
			lll->chan_map_curr = 0U;
			return 0;
```

Back on the stock UB500 `0xdfc6d922`, the numbers flipped from coin-flip to rock-solid:

- **Raw HCI 75-trial probe:** **`75/75` (100%)** — `0` `0x3e`, `lo` `53/53`, `hi` `22/22`, `15/15` across all five modes.
- **Direct `bluetoothctl connect` (no scan):** **`15/15` (100%)**.
- **Live encrypted BlueZ `btmon`:** **`16/16`** (`0` `0x3e`, `7.50 ms` interval, `latency=30`, `LE 2M PHY`), zero right-half drops.

---

## Act III — Cutting Latency to the Spec Floor (and Planting a Time Bomb)

With `0x3e` eliminated, I pushed wireless input latency down to the BLE 5.x ACL specification floor in `config/totem.conf`:

```ini
# Lowest BLE spec connection interval (7.5 ms = 133.3 Hz; halves avg wait vs 15 ms).
# Latency=30 saves idle battery without delaying outgoing keystrokes (wakes on next 7.5 ms slot).
CONFIG_BT_PERIPHERAL_PREF_MIN_INT=6
CONFIG_BT_PERIPHERAL_PREF_MAX_INT=6
CONFIG_BT_PERIPHERAL_PREF_LATENCY=30
CONFIG_BT_PERIPHERAL_PREF_TIMEOUT=400

# BLE 5 2M PHY (shorter on-air time) and +8 dBm TX power for RF margin.
CONFIG_BT_CTLR_PHY_2M=y
CONFIG_BT_CTLR_TX_PWR_PLUS_8=y

# Eager press debounce (0 ms press, 5 ms release; cuts 5 ms off keypress vs stock 5 ms defer).
CONFIG_ZMK_KSCAN_DEBOUNCE_PRESS_MS=0
CONFIG_ZMK_KSCAN_DEBOUNCE_RELEASE_MS=5
```

A few details worth calling out:

- **`7.50 ms` (`133.3 Hz`) is the true BLE 5.x ACL floor** (requesting `5 ms` is rejected with HCI `0x12 Invalid Parameters`). Pairing `MIN_INT=MAX_INT=6` with BlueZ's cached `MaxInterval=6` locks the link at `7.50 ms`.
- **Peripheral `latency=30` does not hurt keypress latency.** When idle, the nRF52840 sleeps through up to 30 intervals; the instant an outgoing HID report queues, Zephyr calls `ull_periph_latency_cancel()` and transmits on the very next `7.5 ms` anchor.
- Edge-interrupt `kscan` (`WAIT_BEFORE_INPUTS=0`, `WAIT_BETWEEN_OUTPUTS=0`), `1000 Hz` USB HID (`bInterval=1`), and eager `0 ms` press / `5 ms` release debouncing shaved `5 ms` off every keystroke — dropping average BLE keypress latency from `~12.5 ms` down to **`~3.75 ms` (left)** and **`~7.5 ms` (right)**.

I re-verified the entire `lowlat` build on hardware: **`75/75` raw HCI**, **`15/15` direct connect**, **`16/16` live encrypted `btmon`** (`0` `0x3e`, `7.50 ms`, `LE 2M PHY`).

Everything felt instantaneous. And `CONFIG_ZMK_KSCAN_DEBOUNCE_PRESS_MS=0` had just quietly armed a landmine that would not detonate until deep sleep entered the picture.

---

## Act IV — The Regression That Wasn't RF Noise (Bug #2: [zmkfirmware/zmk#3594](https://github.com/zmkfirmware/zmk/pull/3594))

Next, I enabled dual-half battery reporting in `config/totem_left.conf`:

```ini
CONFIG_ZMK_SPLIT_BLE_CENTRAL_BATTERY_LEVEL_FETCHING=y
CONFIG_ZMK_SPLIT_BLE_CENTRAL_BATTERY_LEVEL_PROXY=y
```

Waybar immediately showed both halves (`bas` and `bas_aux`, GATT `0x180f`/`0x2a19`) at `93%` and `89%`. Done, right?

Out of habit, I re-ran `hci_raw_probe_v2`. After two consecutive **`75/75`** passes, the new build dropped to **`72/75`** — three `0x3e` failures, and strangely, on *low-offset* trials that had never failed before.

A battery-reporting config option has no business disturbing BLE link establishment. Tracing what actually executes on host disconnect led straight to `app/src/split/bluetooth/central.c`:

```c
/* Original ZMK app/src/split/bluetooth/central.c */
static void split_central_disconnected(struct bt_conn *conn, uint8_t reason) {
    /* ... */
#if IS_ENABLED(CONFIG_ZMK_SPLIT_BLE_CENTRAL_BATTERY_LEVEL_FETCHING)
    struct peripheral_event_wrapper ev = {
        .source = peripheral_slot_index_for_conn(conn),
        .event = {.type = ZMK_SPLIT_TRANSPORT_PERIPHERAL_EVENT_TYPE_BATTERY_EVENT,
                  .data = {.battery_event = {
                               .level = 0,
                           }}}};

    k_msgq_put(&peripheral_event_msgq, &ev, K_NO_WAIT);
    k_work_submit(&peripheral_event_work);
#endif
```

`split_central_disconnected()` is registered via `bt_conn_cb_register(&conn_callbacks)`, a **global** `bt_conn_cb` that Zephyr invokes on *every* disconnect — including the Linux host link, not just split peripherals. It never checked whether `peripheral_slot_index_for_conn(conn) >= 0`.

Follow the arithmetic when the Linux host disconnects:

1. `peripheral_slot_index_for_conn(host_conn)` returns **`-EINVAL` (`-22`)**.
2. Assigning `-22` into `uint8_t source` wraps silently to **`234`**.
3. `app/src/split/central.c` receives `source = 234` and executes **`peripheral_battery_levels[234] = 0`** — writing a zero byte 234 bytes past the start of `uint8_t peripheral_battery_levels[ZMK_SPLIT_CENTRAL_PERIPHERAL_COUNT]` (a 1-byte array on a two-half split) in `.bss`.

Running `nm -n` on the compiled nRF52840 ELFs showed exactly what sat 234 bytes past `peripheral_battery_levels`:

| Build ELF | `&peripheral_battery_levels` | `+ 234` (`0xea`) Target | Symbol Corrupted in `.bss` |
|---|---:|---:|---|
| `build-left-final` (the `72/75` build) | `0x20009f7e` | **`0x2000a068`** | **`preempt_stop_ack`** (Zephyr `ll_sw`) |
| `build-left-repo` | `0x20009fb2` | **`0x2000a09c`** | **`preempt_req`** (Zephyr `ll_sw`) |

Every single time the Linux host disconnected during the 75-trial probe, ZMK's battery proxy silently wrote `0x00` straight onto Zephyr's BLE radio preemption state machine in `.bss`.

Before opening a PR, I audited related upstream issues and PRs (`#3522`, `#3556`, `#3539`, `#3538`); none guarded `split_central_disconnected()` itself, nor reset `slot->batt_lvl_subscribe_params.value_handle = 0` inside `release_peripheral_slot()` (a stale handle can short-circuit GATT discovery before BAS re-subscribes on peripheral reconnect). While auditing `central.c`, I also caught `start_scanning()` setting `is_scanning = true` *before* checking whether `bt_le_scan_start()` returned an error.

In [zmkfirmware/zmk#3594](https://github.com/zmkfirmware/zmk/pull/3594), I fixed all three and added a defensive bounds guard in `app/src/split/central.c`:

```c
/* app/src/split/bluetooth/central.c */
    int slot_idx = peripheral_slot_index_for_conn(conn);
    if (slot_idx < 0) {
        // Not a split peripheral (e.g. host BLE link disconnected); ignore.
        return;
    }

/* app/src/split/central.c */
    case ZMK_SPLIT_TRANSPORT_PERIPHERAL_EVENT_TYPE_BATTERY_EVENT: {
        if (source >= ARRAY_SIZE(peripheral_battery_levels)) {
            LOG_WRN("Ignoring out-of-range peripheral battery source %u", source);
            return -EINVAL;
        }
```

Had I skipped re-running the 75-trial probe after toggling two battery-proxy Kconfig lines, that `.bss` corruption would have lived on the board forever.

---

## Act V — Deep Sleep Traps (Bug #3 & Bug #4: [zmkfirmware/zmk#3593](https://github.com/zmkfirmware/zmk/pull/3593))

With Bluetooth rock-solid, the last feature to enable was 30-minute deep sleep (`CONFIG_ZMK_SLEEP=y`, `CONFIG_ZMK_IDLE_SLEEP_TIMEOUT=1800000`). Two bugs showed up immediately — one caught by code audit before flashing, and one caught on the desk after a 50-minute idle.

### Bug #3 (Shield DTS): Missing `wakeup-source;` on `&kscan0`

Auditing `totem.dtsi` alongside `kscan_gpio_matrix.c` before enabling `CONFIG_ZMK_SLEEP=y` caught a quiet trap: the stock TOTEM shield never marks `&kscan0` as a `wakeup-source;`.

Without that devicetree property, `zmk_pm_suspend_devices()` invokes `kscan_matrix_pm_action(PM_DEVICE_ACTION_SUSPEND)` right before `sys_poweroff()`, setting every matrix row and column to `GPIO_DISCONNECTED`. The keyboard enters `SYSTEM OFF` cleanly — and can never wake on a keypress again.

A four-line `config/default.overlay` fixed it:

```c
/* config/default.overlay */
&kscan0 {
    wakeup-source;
};
```

Inspecting both compiled ELFs confirmed `PM_DEVICE_FLAG_WS_CAPABLE` (`0x08`) and `pm_device_wakeup_enable()` were wired up for `kscan_0`.

### Bug #4 ([zmkfirmware/zmk#3593](https://github.com/zmkfirmware/zmk/pull/3593)): Peripheral `BT_HCI_ERR_ADV_TIMEOUT` Priority Inversion

After flashing deep sleep and letting the keyboard idle for ~50 minutes, the left half woke cleanly — while the right half stayed dead (`--`) and had lost noticeably more battery (`89% -> 84%` vs central `93% -> 90%`). A single tap on the right half's reset button reconnected it instantly, proving the left half's scanner was fine.

Tracing `app/src/split/bluetooth/peripheral.c` into Zephyr's `hci_core.c` uncovered a thread-priority inversion specific to `CONFIG_BT_MAX_CONN=1`:

1. When disconnected, the right half starts `1.28 s` high-duty directed advertising (`BT_LE_ADV_CONN_DIR` at `+8 dBm`), which allocates its sole `acl_conns[0]` slot.
2. When that `1.28 s` window times out, `le_conn_complete_adv_timeout()` runs on the **BT RX thread (priority `8`)** and calls `bt_conn_set_state(conn, BT_CONN_DISCONNECTED)` -> `connected(conn, BT_HCI_ERR_ADV_TIMEOUT)` — **while `conn` still holds `acl_conns[0]`**.
3. `connected()` sets `low_duty_advertising = true` and submits `advertising_work` to **cooperative `sysworkq` (priority `-1`)**. Because `-1` preempts `8`, `sysworkq` runs immediately *before* `bt_conn_unref(conn)` executes, and `bt_le_adv_start(BT_LE_ADV_CONN_DIR_LOW_DUTY)` fails with **`-ENOMEM`**.
4. BT RX finally resumes, calls `bt_conn_unref(conn)`, and triggers `recycled()` — which unconditionally resets **`low_duty_advertising = false`** and restarts high-duty `+8 dBm` directed advertising.

The right half was trapped in an endless `1.28 s` `+8 dBm` high-duty burn loop, never transitioning to low-duty advertising — and `advertising_cb()` had zero retry logic if any transient error occurred.

In [zmkfirmware/zmk#3593](https://github.com/zmkfirmware/zmk/pull/3593), `connected()` only latches `low_duty_advertising = true` on `BT_HCI_ERR_ADV_TIMEOUT` and lets `recycled()` launch low-duty advertising once `acl_conns[0]` is actually free; `low_duty_advertising` resets to `false` on `connected(..., 0)` and `disconnected()`; and `advertising_work` becomes a delayable work item (`K_WORK_DELAYABLE_DEFINE`) retrying after `500 ms` on transient errors (`err < 0 && err != -EALREADY`):

```c
/* app/src/split/bluetooth/peripheral.c */
static void connected(struct bt_conn *conn, uint8_t err) {
    is_connected = (err == 0);

    raise_zmk_split_peripheral_status_changed(
        (struct zmk_split_peripheral_status_changed){.connected = is_connected});

    if (err == BT_HCI_ERR_ADV_TIMEOUT) {
        // Wait for recycled() so the timed-out BT_CONN_ADV_DIR_CONNECTABLE slot is freed
        // before starting low-duty directed advertising (avoids -ENOMEM under BT_MAX_CONN=1).
        low_duty_advertising = true;
    } else if (err == 0) {
        low_duty_advertising = false;
    }
}

static void recycled(void) {
    if (enabled && !is_connected) {
        k_work_reschedule(&advertising_work, K_NO_WAIT);
    }
}
```

Four bugs fixed, three upstream PRs opened, and the keyboard went onto the desk for its first real 30-minute deep sleep on battery.

That is when everything broke.

---

## Act VI — The Plot Twist: Both Halves Die, False Lead #2 Dies, and Six Thumb-2 Instructions Catch a Zero-Day (Bug #5: [zmkfirmware/zmk#3595](https://github.com/zmkfirmware/zmk/pull/3595))

Between `08:23` and `08:53`, the keyboard sat idle on battery and crossed the 30-minute sleep threshold. When I returned and pressed a key, **both halves were completely dead**. Neither responded to keypresses. Both required physical reset button taps. Worse, the left half had lost **-5% battery in 48 minutes** (`93% -> 88%`).

An nRF52840 in `SYSTEM OFF` draws microamps. Burning 5% battery in 48 minutes proved the CPU was not asleep — it was trapped wide awake in `SYSTEM ON`.

### Eliminating Hardware and Register Configuration

First, I checked `_pm_device_slots_list` in the ELF (`0x20000ec8..0x20000f10`) to confirm ZMK `#3207` was already patched in Zephyr `10ba6d0c`. Then I built a 15-second idle diagnostic firmware that dumped GPIO and PM registers immediately before calling `sys_poweroff()`:

- `kscan_0` skipped suspension as intended (`rdy=1 cap=1 en=1`).
- `adc` and `p25q16h` suspended cleanly (`ret=0`).
- All 5 matrix columns were driven HIGH (`P0 OUT=02804030`, `P1 OUT=0000e000`).
- All 4 matrix rows were configured `0x00020004` (`INPUT | PULL_DOWN | SENSE_HIGH`), `LATCH=0`.

On USB power, both halves slept and woke cleanly from `SYSTEM OFF` (`RESETREAS=0x00010000`, `OFF` GPIO detect). On battery, the left half hung completely — dead to keypresses *and* **dead to USB plug-in** (zero USB enumeration in `dmesg`, proving the CPU was frozen in `SYSTEM ON` with USB never running).

### False Lead #2: The `bt_disable()` Trap

Next, I added a `GPREGRET2`/`RESETREAS` diagnostic to trace how far the chip got before freezing. After a battery hang and a single reset tap, the diagnostic printed:

```text
prev_RESETREAS=0x00000001
```

Bit 0 is `RESETPIN` only — **zero `0x10000` (`OFF`) bit**. That single register value pointed an accusing finger straight at `sys_poweroff()`: it looked like the chip had crashed *entering* sleep, never reaching `SYSTEM OFF`.

Two follow-up experiments seemed to confirm it:

1. Writing a diagnostic byte to NVS right before sleep (which runs `soc_flash_nrf_ticker` radio synchronization) passed **3/3** battery cycles.
2. Calling `bt_disable()` before `sys_poweroff()` passed **Cycle 1** on the left half and **Cycle 1** on the right half with a hardware watchdog armed (`boot_g2=0x06`, `boot_rr=0x00010000`, `cnt=0`).

This is the exact moment most debugging sessions stop, ship a workaround, and declare victory. Instead, I let the same `totem_left_btdis_15s` firmware run Cycle 2 (and tested `totem_right_btdis_15s` again).

On Cycle 2 on the left half — and Cycle 1 on the right half — **both halves froze again in `SYSTEM ON` with zero USB enumeration, even with `bt_disable()`**.

False Lead #2 was dead. Something was hanging the CPU without touching the sleep path at all — and whatever it was killed the processor before USB ever enumerated, leaving no live console.

### Catching the Fault Red-Handed in Silicon (Zero Kconfig Changes)

I didn't want to solder an SWD probe onto a finished XIAO build, and I didn't want to touch Kconfig options that could shift `.bss` layout or timing. Instead, I instrumented `activity.c` and `pm.c` using **zero Kconfig changes**, reusing existing `CONFIG_PRINTK=y` over `board_cdc_acm_uart` (`/dev/ttyACM0`):

1. **A 6-instruction ARM Thumb-2 naked priority-0 direct ISR** installed on `WDT_IRQn` (`_irq_vector_table[16]`). On nRF52840, the hardware `NRF_WDT` fires its interrupt `~61 µs` before resetting the chip; a 5-second watchdog would let those six instructions snapshot `{r0..r3, lr, pc, xpsr, sp, exc_ret, GPREGRET2, SCB->ICSR/CFSR/HFSR/BFAR, k_current_get(), RADIO, QSPI, USBREG, HFCLK}` into a `__noinit` RAM struct (nRF52840 Table 32 retains SRAM across `DOG` and `SREQ` resets).
2. **An override of Zephyr's `__weak void k_sys_fatal_error_handler(unsigned int reason, const struct arch_esf *esf)`** writing the exact same `__noinit` struct and immediately calling `NVIC_SystemReset()`.
3. **NVS persistence on reboot (`cdiag/r`)** so the captured crash record survives `SYSTEM OFF` and dumps over `/dev/ttyACM0` the next time USB is plugged in.

The very first hang caught the exact faulting instruction in silicon:

```text
CDIAG BOOT: up=1408 rr=00100000 g2=50 has=1 cnt=2
CDIAG REC1: src=2 rsn=35 rr=00000004 bg2=00 step=00 pc=00000000 lr=0005d807 sp=2000e380 xpsr=20000000 exc=00000000
CDIAG REC2: r0=00061360 r1=00000001 r2=00000002 r3=00000001 icsr=00000806 cfsr=00000000 hfsr=00000000 bfar=e000ed38
CDIAG REC3: thr=20004918 dev=00000000 btret=0 radio=00 qspi=0000000a usb=00 hf=00010000 up=385
```

Decoding those four lines with `llvm-addr2line`, `llvm-objdump`, and `nm` turned the entire mystery inside out:

- `g2=50`, `rr=00100000`, `src=2`: Sleep entry was **100% innocent**. The chip entered `SYSTEM OFF` cleanly, woke up on keypress, never tripped the 5 s WDT (`src=1`), and hit a fatal CPU fault (`src=2`) **`385 ms` after boot**.
- `icsr=0x00000806`: Active exception vector **6** — ARM Cortex-M4 **UsageFault**.
- `pc=0x00000000`, `lr=0x0005d807`: The CPU executed a jump straight to address `0x00000000` from `0x5d804: blx r7` inside **`kscan_matrix_read()` at `app/module/drivers/kscan/kscan_gpio_matrix.c:274`**, where **`r7 = data->callback = NULL`**.
- `r0=0x00061360` (`__device_dts_ord_11` = `kscan_0`), `r1=1` (row 1), `r2=2` (col 2), `r3=1` (`pressed = true`) — literally the wakeup keypress!
- `thr=0x20004918`: **`z_main_thread`** during `SYS_INIT`.

### The Causal Chain — and the `SYS_INIT` Table That Unified Every Anomaly

Open `app/src/physical_layouts.c` at lines `365–377` in unpatched ZMK:

```c
/* Unpatched ZMK app/src/physical_layouts.c:365-377 */
    if (active->kscan) {
#if IS_ENABLED(CONFIG_PM_DEVICE_RUNTIME)
        int err = pm_device_runtime_get(active->kscan);
        /* ... */
#elif IS_ENABLED(CONFIG_PM_DEVICE)
        pm_device_action_run(active->kscan, PM_DEVICE_ACTION_RESUME);  // line 373: scans matrix!
#endif
        kscan_config(active->kscan, zmk_physical_layout_kscan_callback); // line 375: sets callback!
        kscan_enable_callback(active->kscan);
    }
```

On every boot — and every wake from `SYSTEM OFF` — `zmk_physical_layouts_init()` calls `zmk_physical_layouts_select_layout()`. Line 373 resumes `kscan_0` **before** line 375 installs `data->callback`.

Look at what `kscan_matrix_pm_action(PM_DEVICE_ACTION_RESUME)` does (`kscan_gpio_matrix.c:479–481`):

```c
    case PM_DEVICE_ACTION_RESUME:
        kscan_matrix_setup_pins(dev);
        return kscan_matrix_enable(dev);  // calls kscan_matrix_read(dev) synchronously!
```

`kscan_matrix_enable()` immediately performs a synchronous matrix scan via `kscan_matrix_read()`.

With stock `CONFIG_ZMK_KSCAN_DEBOUNCE_PRESS_MS=5`, a single scan on a held key only increments the debounce counter from `0` to `1 < 5`, leaving `changed = false`. Microseconds later, line 375 calls `kscan_config()` and masks the bug forever.

With **`CONFIG_ZMK_KSCAN_DEBOUNCE_PRESS_MS=0`** (eager debouncing from Act III), if *any* key is held or tapped at `t ≈ 385 ms` — holding the wakeup key slightly too long, or tapping a second key while waiting for the board to wake — `zmk_debounce_update()` immediately sets `changed = true`, invoking `data->callback(dev, r, c, true)` while `data->callback == NULL`. The Cortex-M4 executes `blx 0x0`, takes a UsageFault, and traps permanently in `arch_system_halt()`.

Now check the `SYS_INIT` linker table from `nm -n`:

| Linker Address | `SYS_INIT` Entry | What Happened on Wakeup |
|---:|---|---|
| `0x60f88` | `__init_activity_init` | **Ran first** — cleared `NRF_POWER->RESETREAS` (erasing the `0x10000` `OFF` bit!) |
| `0x60f90` | `__init_zmk_physical_layouts_init` | **Ran ~5 ms later (`up=385 ms`)** — `blx 0x0` UsageFault -> `arch_system_halt()` |
| `0x60fc0` | `__init_zmk_usb_hid_init` | **Never reached** |
| `0x60fc8` | `__init_zmk_usb_init` | **Never reached** (zero USB enumeration on plug-in!) |

```mermaid
flowchart TD
    A["Keypress wakes nRF52840 from SYSTEM OFF (RESETREAS=0x10000)"] --> B["0x60f88: __init_activity_init clears NRF_POWER->RESETREAS"]
    B --> C["0x60f90 (t = 385 ms): __init_zmk_physical_layouts_init"]
    C --> D["Line 373: pm_device_action_run(kscan, RESUME) -> kscan_matrix_read()"]
    D --> E{"Any key pressed at t = 385 ms with DEBOUNCE_PRESS_MS=0?"}
    E -- "No (quick tap released < 300 ms)" --> F["Line 375: kscan_config() sets callback -> 0x60fc8: USB & BLE boot cleanly"]
    E -- "Yes (held wake key or 2nd tap)" --> G["data->callback(kscan_0, 1, 2, 1) -> blx r7 (r7 = 0x0)"]
    G --> H["Vector 6 UsageFault -> arch_system_halt() in SYSTEM ON (-5% / 48 min, USB never runs)"]
```

Every single mystery from the previous 24 hours clicked into place at once:

1. **Why `gpreg_diag` showed `RESETREAS=0x00000001` with no `OFF` bit:** `__init_activity_init` (`0x60f88`) had already cleared `RESETREAS` five milliseconds before `__init_zmk_physical_layouts_init` (`0x60f90`) crashed.
2. **Why plugging in USB showed nothing in `dmesg`:** `__init_zmk_usb_init` (`0x60fc8`) sat 56 bytes later in the init table and never ran.
3. **Why earlier battery tests looked flaky — and why `bt_disable()` fooled us on Cycle 1:** Pure human finger timing against a `385 ms` boot window. A crisp tap released under `~300 ms` booted cleanly; holding the wake key `>= 385 ms` or tapping a second key while waiting for wake crashed 100% deterministically.
4. **Why the left half drained `-5%` in 48 minutes:** `arch_system_halt()` locked the CPU awake in `SYSTEM ON`, never returning to `SYSTEM OFF`.

### Auditing All of ZMK and Shipping the Fix ([zmkfirmware/zmk#3595](https://github.com/zmkfirmware/zmk/pull/3595))

Once the pattern was clear, I audited every kscan caller and driver in ZMK and found the same bug repeated across the codebase:

- `app/src/kscan_sideband_behaviors.c:117-120`: the identical `PM_DEVICE_ACTION_RESUME` before `kscan_config()` inversion.
- `app/src/pm.c:122`: `zmk_pm_soft_off()` resumes `soft_off_wakeup_sources` kscan devices without ever calling `kscan_config()`.
- All five ZMK kscan drivers (`kscan_gpio_matrix.c`, `kscan_gpio_direct.c`, `kscan_gpio_charlieplex.c`, `kscan_gpio_demux.c`, `kscan_composite.c`) invoked `data->callback(...)` with no NULL guard.

The fix in [zmkfirmware/zmk#3595](https://github.com/zmkfirmware/zmk/pull/3595) touches 7 files (`+18/-8` lines):

1. Move `kscan_config()` ahead of `pm_device_runtime_get()` / `pm_device_action_run(..., PM_DEVICE_ACTION_RESUME)` in both `app/src/physical_layouts.c` and `app/src/kscan_sideband_behaviors.c` (every kscan `configure()` implementation only stores a function pointer and touches zero hardware).
2. Guard every `data->callback(...)` call with `if (data->callback)` across all five ZMK kscan drivers so callers like `zmk_pm_soft_off()` can never jump to `0x0`.

```c
/* app/src/physical_layouts.c */
    if (active->kscan) {
        kscan_config(active->kscan, zmk_physical_layout_kscan_callback);
#if IS_ENABLED(CONFIG_PM_DEVICE_RUNTIME)
        int err = pm_device_runtime_get(active->kscan);
        if (err < 0) {
            LOG_WRN("PM runtime get of kscan device to enable it %d", err);
            return err;
        }
#elif IS_ENABLED(CONFIG_PM_DEVICE)
        pm_device_action_run(active->kscan, PM_DEVICE_ACTION_RESUME);
#endif
        kscan_enable_callback(active->kscan);
    }
```

I deleted `bt_disable()` completely — pure stock `sys_poweroff()` needed zero workarounds.

### The 7-Hour-20-Minute Soak

I flashed both halves with pure stock `sys_poweroff()`, the 7-file kscan fix, and the 5-second WDT/fatal monitor still armed, then let the keyboard sleep untouched on battery for **7 hours and 20 minutes (`10:59 -> 18:19`)**:

- Pressing a key woke both halves immediately (`UHID 0126`), typing instantaneously from both left and right sides.
- Dual battery readouts came back **Left `92%` (`0%` drop over 7h20m, compared to `-5%` in 48 minutes while halted in `SYSTEM ON`)** and **Right `95%`**.
- Zero crashes, zero WDT trips, clean return to `SYSTEM OFF`.

I then built the clean production 30-minute firmware (`CONFIG_ZMK_IDLE_SLEEP_TIMEOUT=1800000`, `totem-zmk-config` commit `3db1de6`) and verified both ELFs directly (`kscan_config` ordered before `pm_device_action_run`, NULL guard present in `kscan_matrix_read`, all three patches applied, zero diagnostic symbols remaining).

---

## Complete Verification Ledger

| Stage | Firmware / Patch State | Raw HCI Probe | Direct Connect / `btmon` | Deep Sleep & Notes |
|---|---|---:|---|---|
| **0. Baseline** | Stock UB500 `0xdfc6d922` + stock ZMK `v0.3` | 69/90 (`0/12` `ext` `hi`) | Flaky (~50% `0x3e`) | `main.conf` `[Policy]` fix had zero effect on `0x3e` |
| **1. False Lead #1** | Windows UB500 `0xddd5c761` (BT 5.4) + stock ZMK | 51/75 (32% fail, `0/8` `hi`) | **Broken** (`0/1`, 6 s hang) | `HCI_LE_LL_PRIVACY` + Linux `0x002d` broke reconnect; reverted |
| **2. Bug #1 Fixed** | Zephyr `ll_sw` 4-tier priority ([zephyr#130179](https://github.com/zephyrproject-rtos/zephyr/pull/130179)) | **75/75** (`53/53` `lo`, `22/22` `hi`) | **15/15** direct, **16/16** `btmon` | `0` `0x3e`, zero right-half drops |
| **3. Low-Latency** | `7.50 ms`, `2M PHY`, `+8 dBm`, `latency=30`, `0 ms` press debounce | **75/75** | **15/15** direct, **16/16** `btmon` | Avg BLE latency `~12.5 ms -> ~3.75 ms` (L) / `~7.5 ms` (R) |
| **4. Bug #2 Caught** | Enabled dual battery proxy (unpatched ZMK `central.c`) | **72/75** (3 `0x3e` on `lo`) | Regressed | `-EINVAL` -> `uint8_t 234` overwrote `preempt_stop_ack` / `preempt_req` |
| **5. Bugs #2–#4 Fixed** | [zmk#3594](https://github.com/zmkfirmware/zmk/pull/3594) + `wakeup-source;` + [zmk#3593](https://github.com/zmkfirmware/zmk/pull/3593) + `CONFIG_ZMK_SLEEP=y` | — | Dual BAS `93%`/`89%`, right wake fixed | Hit Bug #5 on first 30-min battery sleep (`-5%` in 48 min); False Lead #2 (`bt_disable()`) killed on Cycle 2 |
| **6. Bug #5 Fixed** | Pure stock `sys_poweroff()` + [zmk#3595](https://github.com/zmkfirmware/zmk/pull/3595) (all 3 patches) | — | Instant wake (`UHID 0126`), both halves typing | **7h20m soak (`10:59 -> 18:19`):** **L `92%` (0% drop) / R `95%`**, 0 crashes, 0 WDT trips; clean ELFs verified |

### Upstream Pull Requests

1. **Zephyr RTOS — [zephyrproject-rtos/zephyr#130179](https://github.com/zephyrproject-rtos/zephyr/pull/130179):** `Bluetooth: Controller: Preserve peripheral setup and connectable adv RX`
2. **ZMK Firmware — [zmkfirmware/zmk#3593](https://github.com/zmkfirmware/zmk/pull/3593):** `fix(split): fix peripheral ADV_TIMEOUT race and retry advertising`
3. **ZMK Firmware — [zmkfirmware/zmk#3594](https://github.com/zmkfirmware/zmk/pull/3594):** `fix(split): ignore non-peripheral disconnects and reset battery handle`
4. **ZMK Firmware — [zmkfirmware/zmk#3595](https://github.com/zmkfirmware/zmk/pull/3595):** `fix(kscan): configure kscan callback before PM resume and guard NULL callbacks`

### Four Lessons Worth Keeping

1. **Instrument phase and causality before swapping firmware blobs.** Logging `dt_csa` killed the "bad Realtek Linux firmware" myth in five minutes and saved me from downgrading to a Windows blob that breaks Linux `ll-privacy` reconnection.
2. **Always re-run your stress probe after "harmless" feature flags.** Re-running a 75-trial raw HCI test after enabling battery reporting caught a `.bss` out-of-bounds write landing straight on Zephyr's radio preemption state machine.
3. **One passing cycle is an anecdote, not a root cause.** Stopping after Cycle 1 of `bt_disable()` would have shipped a bogus workaround while leaving a deterministic `blx 0x0` UsageFault alive in boot initialization.
4. **When a fault kills the console before enumeration, capture registers before reset.** Six Thumb-2 instructions in `WDT_IRQn`, a `k_sys_fatal_error_handler` override, and `__noinit` SRAM persisted to NVS turned an unobservable "dead board on battery" into a single exact source line (`kscan_gpio_matrix.c:274`) on the very first run.
