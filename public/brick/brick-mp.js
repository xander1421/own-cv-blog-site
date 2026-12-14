// Brick Tetris Multiplayer Client — 100k Battle Royale (QUIC/WSS) & 2-10p Private Rooms (Worker/QUIC).
// Zero external dependencies; passwords travel only inside encrypted streams, never in URLs.

export function createTetrisMultiplayer(callbacks = {}) {
  const workerBase =
    location.origin === "http://localhost:18793"
      ? "ws://localhost:18793/"
      : "wss://kayber-rooms.alexpruteanu.workers.dev/";
  const pin =
    ["127.0.0.1", "localhost"].includes(location.hostname) &&
    (document.documentElement.dataset.racePin ||
      sessionStorage.getItem("kayber-local-pin"));
  const quic = pin
    ? "https://127.0.0.1:4433/"
    : document.documentElement.dataset.raceH3 || "";
  const wssBase =
    document.documentElement.dataset.raceWss ||
    (!pin && quic && typeof WebTransport === "undefined"
      ? quic.replace(/^https:/, "wss:")
      : "");
  const hasNative100k = !!(quic || wssBase);

  const textDecoder = new TextDecoder("utf-8", { fatal: true });
  const textEncoder = new TextEncoder();

  let socket = null;
  let state = null;
  let status = "";
  let authRequired = false;
  let authTarget = "";
  let activeStreamId = "";
  let activeRoomId = "";
  let bannedList = [];
  let lastGarbageNibble = -1;
  let lastRound = 0;
  let lastSentLines = -1;
  let lastSentAt = -Infinity;
  let lastTelemetry = null;
  let timing = "";
  let boardWin = null;

  function randomHex32() {
    if (crypto?.randomUUID) return crypto.randomUUID().replaceAll("-", "");
    let s = "";
    for (let i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  }

  function clientIdHex() {
    try {
      let id = localStorage.getItem("kayber-client-id");
      if (!/^[a-f0-9]{32}$/.test(id || "")) {
        id = randomHex32();
        localStorage.setItem("kayber-client-id", id);
      }
      return id;
    } catch {
      return randomHex32();
    }
  }

  function buildAuthHello(innerHello, password) {
    const cidHex = clientIdHex();
    const pwBytes = textEncoder.encode(password || "");
    if (pwBytes.length > 64) throw Error("Password must be 64 bytes or fewer.");
    const out = new Uint8Array(19 + pwBytes.length);
    out[0] = 5;
    out[1] = innerHello;
    for (let i = 0; i < 16; i++)
      out[2 + i] = parseInt(cidHex.slice(i * 2, i * 2 + 2), 16);
    out[18] = pwBytes.length;
    out.set(pwBytes, 19);
    return out;
  }

  function decodeState(bytes, previous) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    const [round, flags, me, count] = bytes;
    const isCrowd = !!(flags & 2);
    let offset = isCrowd ? 18 : 10;
    if (flags > 7 || !count || count > 10 || bytes.length < offset + count * 6)
      throw Error("Invalid Tetris frame");
    const players = [];
    for (let i = 0; i < count; i++, offset += 6) {
      const id = bytes[offset];
      players.push({
        id,
        pos: bytes[offset + 1],
        finish: view.getUint32(offset + 2, true),
      });
    }
    const text =
      bytes.length > offset
        ? textDecoder.decode(bytes.subarray(offset))
        : previous?.round === round
          ? previous.text
          : "";
    const out = {
      round,
      ended: !!(flags & 1),
      locked: !!(flags & 4),
      me,
      players,
      text,
      serial: view.getUint16(4, true),
      elapsed: view.getInt32(6, true),
    };
    if (isCrowd) {
      out.crowd = view.getUint32(10, true);
      out.place = view.getUint32(14, true);
    }
    return out;
  }

  function parseSeed(hex) {
    if (!/^[a-f0-9]{16}$/i.test(hex || "")) return [1, 1];
    const hi = parseInt(hex.slice(0, 8), 16) >>> 0;
    const lo = parseInt(hex.slice(8, 16), 16) >>> 0;
    return [lo, hi];
  }

  function emit() {
    callbacks.onState?.({
      connected: !!socket && socket.readyState === 1,
      status,
      authRequired,
      state,
      banned: bannedList,
      telemetry: lastTelemetry,
      timing,
      link: getLink(),
      hasNative100k,
      isCrowd: !!state?.crowd,
      isHost: state
        ? state.crowd
          ? state.me === 3
          : state.players[0]?.id === state.me
        : false,
    });
    renderObsBoard();
  }

  function getLink() {
    const base = location.origin + location.pathname;
    if (activeStreamId) return base + "#tetris=" + activeStreamId;
    if (activeRoomId) return base + "#room=" + activeRoomId;
    return "";
  }

  function crowdSvg() {
    const t = lastTelemetry || {
      crowd: state?.crowd || 1,
      finished: 0,
      beatingStreamer: 0,
      leader: 0,
      median: 0,
      wave: new Array(32).fill(0),
    };
    const me = state?.players?.find((p) => p.id === 3) || { pos: 0 };
    const phase = !state?.round ? "Lobby" : state.ended ? "Results" : "Live 100k PvP";
    const pct = t.crowd ? ((t.beatingStreamer * 100) / t.crowd).toFixed(1) : "0.0";
    const bars = t.wave
      .map((v, i) => {
        const h = Math.max(2, Math.round((v * 76) / 255));
        return `<rect x="${24 + i * 16}" y="${186 - h}" width="13" height="${h}" rx="2" fill="#f97316" fill-opacity="${v ? "0.62" : "0.14"}"/>`;
      })
      .join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 236" font-family="ui-monospace,monospace" fill="#ededef">
      <rect width="560" height="236" fill="#0c0d10"/>
      <text x="20" y="30" font-weight="700" font-size="18">BRICK E-9999 · TETRIS 100K</text>
      <text x="540" y="30" fill="#f97316" font-size="13" text-anchor="end">${phase} · R${state?.round || "–"}</text>
      <g font-size="11" fill="#8b8f9c">
        <text x="24" y="58">PLAYERS</text>
        <text x="190" y="58">BEATING STREAMER</text>
        <text x="396" y="58">STREAMER LINES</text>
      </g>
      <g font-size="22" font-weight="700">
        <text x="24" y="84">${t.crowd.toLocaleString("en-US")}</text>
        <text x="190" y="84" fill="#f97316">${t.beatingStreamer.toLocaleString("en-US")} <tspan font-size="12" fill="#8b8f9c">(${pct}%)</tspan></text>
        <text x="396" y="84" fill="#38bdf8">${me.pos} lines</text>
      </g>
      ${bars}
      <text x="24" y="216" font-size="12" fill="#38bdf8">Leader: ${t.leader} lines · Median: ${t.median} · Topped out: ${t.finished.toLocaleString("en-US")}</text>
    </svg>`;
  }

  function renderObsBoard() {
    if (!boardWin || boardWin.closed) return;
    const main = boardWin.document.querySelector("main");
    if (main) main.innerHTML = crowdSvg();
  }

  function openObsBoard() {
    if (!state?.crowd) return "OBS Crowd Wave is available in 100k Stream PvP.";
    if (boardWin && !boardWin.closed) {
      boardWin.focus();
      return "";
    }
    boardWin = window.open("", "_blank", "popup,width=580,height=300");
    if (!boardWin) return "Allow pop-ups to open OBS Crowd Wave.";
    boardWin.document.title = "Brick Tetris 100k · OBS Overlay";
    boardWin.document.body.style.cssText = "margin:0;background:#0c0d10;overflow:hidden";
    boardWin.document.body.innerHTML = "<main></main>";
    renderObsBoard();
    return "";
  }

  function handleStateUpdate(next, isBinary) {
    authRequired = false;
    authTarget = "";
    status = "";
    if (
      next.crowd &&
      next.me === 3 &&
      next.round === 0 &&
      /^[a-f0-9]{16}$/.test(next.text)
    ) {
      activeStreamId = next.text;
      history.replaceState(null, "", "#tetris=" + activeStreamId);
    }
    const newRound = next.round > 0 && next.round !== lastRound;
    if (newRound) {
      lastRound = next.round;
      lastSentLines = -1;
      lastGarbageNibble = -1;
      const [lo, hi] = parseSeed(next.text);
      callbacks.onRoundStart?.({ round: next.round, seedLo: lo, seedHi: hi, elapsed: next.elapsed });
    }
    if (!isBinary) {
      bannedList = Array.isArray(next.banned) ? next.banned : [];
    } else if (!next.crowd && next.players[0]?.id === next.me) {
      if (bannedList.length) next.banned = bannedList;
    } else {
      bannedList = [];
    }
    state = next;
    emit();
  }

  function handleV4Delta(value, rttMs) {
    if (!state || !state.crowd) return;
    const serial = value[0] | ((value[1] & 63) << 8);
    if (serial <= state.serial) return;
    state.serial = serial;
    state.place = value[4] | (value[5] << 8) | ((value[1] & 64) << 10);
    state.crowd = value[6] | (value[7] << 8) | ((value[1] & 128) << 9);
    for (const p of state.players) {
      if (p.finish) continue;
      if (p.id === state.me) p.pos = value[2];
      else if (p.id === 2) p.pos = value[3];
      else if (p.id === 3 && value.length === 10) p.pos = value[8];
    }
    if (value.length === 10 && state.me !== 3) {
      const nib = (value[9] >> 4) & 0x0f;
      if (lastGarbageNibble < 0) lastGarbageNibble = nib;
      else if (nib !== lastGarbageNibble) {
        const diff = (nib - lastGarbageNibble) & 0x0f;
        lastGarbageNibble = nib;
        if (diff > 0) callbacks.onGarbage?.(Math.min(6, diff * 2), "Streamer");
      }
    }
    if (rttMs != null) timing = `RTT ${Math.round(rttMs)} ms`;
    emit();
  }

  function handlePrivateDatagram(value) {
    if (!state || state.crowd || state.ended || value.length !== 13 || value[0] !== state.round)
      return;
    const serial = value[1] | (value[2] << 8);
    if (serial <= state.serial) return;
    state.serial = serial;
    for (const p of state.players) {
      if (!p.finish) p.pos = value[p.id + 2];
    }
    emit();
  }

  function handleNotice(id, code, reason) {
    status = reason;
    if (code === 1 || code === 2) {
      authRequired = true;
      authTarget = id;
    } else {
      authRequired = false;
      authTarget = "";
    }
    emit();
  }

  class QuicAdapter {
    readyState = 0;
    seq = 0;
    samples = [];
    constructor(id, password) {
      this.id = id;
      this.isCrowd = id === "tetris/host" || id.startsWith("tetris/host?") || /^tetris\/[a-f0-9]{16}$/.test(id);
      this.password = password || "";
      this.open().catch(() => this.close("HTTP/3 server unavailable."));
    }
    async open() {
      const opts = pin
        ? { serverCertificateHashes: [{ algorithm: "sha-256", value: Uint8Array.from(JSON.parse(pin)) }] }
        : {};
      const session = (this.session = new WebTransport(quic + this.id, opts));
      session.closed.then(
        (info) => this.close(info.reason),
        () => this.close("HTTP/3 session closed."),
      );
      await session.ready;
      const control = await session.createBidirectionalStream();
      if (this.readyState === 3) return;
      this.writer = control.writable.getWriter();
      this.dgram = session.datagrams.writable.getWriter();
      const hello = this.isCrowd ? 4 : 2;
      const useAuth = !this.isCrowd || !!this.password;
      await this.writer.write(useAuth ? buildAuthHello(hello, this.password) : Uint8Array.of(hello));
      if (this.readyState === 3) return;
      this.readyState = 1;
      this.readDatagrams(session.datagrams.readable.getReader()).catch(() => {});
      const reader = control.readable.getReader();
      let rest = new Uint8Array(0);
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        let data = value;
        if (rest.length) {
          data = new Uint8Array(rest.length + value.length);
          data.set(rest);
          data.set(value, rest.length);
        }
        while (data.length >= 2) {
          const size = data[0] + 256 * data[1];
          const echo = (size === 8 || size === 10) && state?.crowd;
          const telemetry = size === 48 && data.length >= 3 && data[2] === 0xfe;
          const notice = size >= 3 && data.length >= 4 && data[2] === 0xfd && data[3] === 0xfd;
          const banList = size >= 3 && data.length >= 4 && data[2] === 0xfd && data[3] === 0xfc;
          const atk = size === 4 && data.length >= 4 && data[2] === 0xfd && data[3] === 0xfb;
          if (!echo && !telemetry && !notice && !banList && !atk && (size < 10 || size > 512))
            throw Error("Invalid frame length");
          if (data.length < size + 2) break;
          if (notice) {
            this.noticed = true;
            handleNotice(this.id, data[4], textDecoder.decode(data.subarray(5, size + 2)));
            this.close();
            return;
          }
          if (banList) {
            const cnt = data[4];
            bannedList = [];
            for (let i = 0; i < cnt && 5 + i * 2 + 1 < size + 2; i++)
              bannedList.push({ id: data[5 + i * 2], seat: data[6 + i * 2] });
            if (state) state = { ...state, banned: bannedList };
            emit();
            data = data.subarray(size + 2);
            continue;
          }
          if (atk) {
            callbacks.onGarbage?.(data[5], `Racer ${data[4]}`);
            data = data.subarray(size + 2);
            continue;
          }
          if (telemetry) {
            const view = new DataView(data.buffer, data.byteOffset + 2, 48);
            lastTelemetry = {
              ended: !!(data[3] & 1),
              streamerFinished: !!(data[3] & 2),
              crowd: view.getUint32(2, true),
              finished: view.getUint32(6, true),
              beatingStreamer: view.getUint32(10, true),
              leader: data[16],
              median: data[17],
              wave: Array.from(data.subarray(18, 50)),
            };
            emit();
            data = data.subarray(50);
            continue;
          }
          if (echo) {
            let rtt = null;
            const idx = this.samples.findIndex((s) => s.pos === data[4]);
            if (idx >= 0) {
              rtt = performance.now() - this.samples[idx].sent;
              this.samples.splice(0, idx + 1);
            }
            handleV4Delta(data.subarray(2, size + 2), rtt);
            data = data.subarray(size + 2);
            continue;
          }
          handleStateUpdate(decodeState(data.subarray(2, size + 2), state), true);
          data = data.subarray(size + 2);
        }
        rest = data.slice();
      }
      this.close();
    }
    async readDatagrams(reader) {
      while (true) {
        const { value, done } = await reader.read();
        if (done) return;
        if (state?.crowd) handleV4Delta(value, null);
        else handlePrivateDatagram(value);
      }
    }
    sendRaw(bytes) {
      if (this.readyState !== 1) return;
      this.writer.write(bytes).catch(() => this.close());
    }
    sendStart() {
      this.sendRaw(Uint8Array.of(this.isCrowd ? 0xff : 2));
    }
    sendProgress(lines) {
      const clamped = Math.max(0, Math.min(250, lines | 0));
      if (this.isCrowd) {
        if (this.samples.length === 32) this.samples.shift();
        this.samples.push({ pos: clamped, sent: performance.now() });
        this.sendRaw(Uint8Array.of(clamped));
      } else if (state?.round) {
        const seq = ++this.seq;
        this.dgram
          .write(Uint8Array.of(state.round, seq & 0xff, seq >> 8, clamped))
          .catch(() => {});
      }
    }
    sendTopOut(lines) {
      if (this.isCrowd) {
        this.sendRaw(Uint8Array.of(0xfc));
      } else if (state?.round) {
        const seq = ++this.seq;
        this.sendRaw(Uint8Array.of(3, state.round, seq & 0xff, seq >> 8, 0xfc));
      }
    }
    sendAttack(lines) {
      const n = Math.max(1, Math.min(4, lines | 0));
      if (this.isCrowd) {
        if (state?.me === 3) this.sendRaw(Uint8Array.of(0xfb));
      } else {
        this.sendRaw(Uint8Array.of(8, n));
      }
    }
    sendKick(id) {
      this.sendRaw(Uint8Array.of(4, id & 0xff));
    }
    sendBan(id) {
      this.sendRaw(Uint8Array.of(5, id & 0xff));
    }
    sendUnban(id) {
      this.sendRaw(Uint8Array.of(7, id & 0xff));
    }
    sendPassword(pw) {
      const b = textEncoder.encode(pw || "");
      if (b.length > 64) return;
      const out = new Uint8Array(2 + b.length);
      out[0] = this.isCrowd ? 0xfd : 6;
      out[1] = b.length;
      out.set(b, 2);
      this.sendRaw(out);
    }
    close(reason) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.session?.close();
      if (this === socket && !this.noticed) {
        status = reason || "Disconnected from server.";
        emit();
      }
    }
  }

  class WssAdapter {
    readyState = 0;
    samples = [];
    constructor(id, password) {
      this.id = id;
      this.isCrowd = true;
      this.password = password || "";
      const ws = (this.ws = new WebSocket(wssBase + id));
      ws.binaryType = "arraybuffer";
      ws.onopen = () => {
        if (this.readyState === 3) return;
        this.readyState = 1;
        ws.send(this.password ? buildAuthHello(4, this.password) : Uint8Array.of(4));
      };
      ws.onmessage = ({ data: raw }) => {
        if (this !== socket) return;
        const data = new Uint8Array(raw);
        if (data.length < 2) return;
        const size = data[0] + 256 * data[1];
        if (data.length < size + 2) return;
        if (size >= 3 && data[2] === 0xfd && data[3] === 0xfd) {
          this.noticed = true;
          handleNotice(this.id, data[4], textDecoder.decode(data.subarray(5, size + 2)));
          this.close();
          return;
        }
        if (size === 48 && data[2] === 0xfe) {
          const view = new DataView(data.buffer, data.byteOffset + 2, 48);
          lastTelemetry = {
            ended: !!(data[3] & 1),
            streamerFinished: !!(data[3] & 2),
            crowd: view.getUint32(2, true),
            finished: view.getUint32(6, true),
            beatingStreamer: view.getUint32(10, true),
            leader: data[16],
            median: data[17],
            wave: Array.from(data.subarray(18, 50)),
          };
          emit();
          return;
        }
        if ((size === 8 || size === 10) && state?.crowd) {
          let rtt = null;
          const idx = this.samples.findIndex((s) => s.pos === data[4]);
          if (idx >= 0) {
            rtt = performance.now() - this.samples[idx].sent;
            this.samples.splice(0, idx + 1);
          }
          handleV4Delta(data.subarray(2, size + 2), rtt);
          return;
        }
        handleStateUpdate(decodeState(data.subarray(2, size + 2), state), true);
      };
      ws.onclose = (e) => this.close(e.reason || "WSS session closed.");
      ws.onerror = () => this.close("WSS connection unavailable.");
    }
    sendStart() {
      if (this.readyState === 1) this.ws.send(Uint8Array.of(0xff));
    }
    sendProgress(lines) {
      if (this.readyState !== 1) return;
      const clamped = Math.max(0, Math.min(250, lines | 0));
      if (this.samples.length === 32) this.samples.shift();
      this.samples.push({ pos: clamped, sent: performance.now() });
      this.ws.send(Uint8Array.of(clamped));
    }
    sendTopOut() {
      if (this.readyState === 1) this.ws.send(Uint8Array.of(0xfc));
    }
    sendAttack() {
      if (this.readyState === 1 && state?.me === 3) this.ws.send(Uint8Array.of(0xfb));
    }
    sendPassword(pw) {
      if (this.readyState !== 1) return;
      const b = textEncoder.encode(pw || "");
      if (b.length > 64) return;
      const out = new Uint8Array(2 + b.length);
      out[0] = 0xfd;
      out[1] = b.length;
      out.set(b, 2);
      this.ws.send(out);
    }
    sendKick() {}
    sendBan() {}
    sendUnban() {}
    close(reason) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.ws?.close();
      if (this === socket && !this.noticed) {
        status = reason || "Disconnected from server.";
        emit();
      }
    }
  }

  class WorkerAdapter {
    readyState = 0;
    constructor(id, password) {
      this.id = id;
      const ws = (this.ws = new WebSocket(workerBase + id + "?v=2"));
      ws.onopen = () => {
        if (this !== socket) return;
        this.readyState = 1;
        ws.send(JSON.stringify({ join: true, cid: clientIdHex(), pw: password || "" }));
      };
      ws.onmessage = ({ data }) => {
        if (this !== socket) return;
        const msg = JSON.parse(data);
        if (msg.error) {
          this.noticed = true;
          handleNotice(this.id, msg.error, msg.status);
          this.close();
          return;
        }
        if (msg.attack) {
          const fromLabel = typeof msg.from === "string" ? msg.from : `Racer ${msg.from}`;
          callbacks.onGarbage?.(msg.attack, fromLabel);
          return;
        }
        if (msg.telemetry) lastTelemetry = msg.telemetry;
        handleStateUpdate(msg, !!msg.crowd);
      };
      ws.onclose = (e) => this.close(e.reason || "Room closed.");
      ws.onerror = () => this.close("Room server unavailable.");
    }
    sendStr(s) {
      if (this.readyState === 1) this.ws.send(s);
    }
    sendStart() {
      this.sendStr("start");
    }
    sendProgress(lines) {
      if (state?.round) this.sendStr(`${state.round}:${Math.max(0, Math.min(250, lines | 0))}`);
    }
    sendTopOut(lines) {
      if (state?.round) this.sendStr(`topout:${state.round}:${Math.max(0, Math.min(250, lines | 0))}`);
    }
    sendAttack(lines) {
      this.sendStr(`atk:${Math.max(1, Math.min(4, lines | 0))}`);
    }
    sendKick(id) {
      this.sendStr(`kick:${id}`);
    }
    sendBan(id) {
      this.sendStr(`ban:${id}`);
    }
    sendUnban(id) {
      this.sendStr(`unban:${id}`);
    }
    sendPassword(pw) {
      this.sendStr(`pw:${pw || ""}`);
    }
    close(reason) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.ws?.close();
      if (this === socket && !this.noticed) {
        status = reason || "Disconnected from room.";
        emit();
      }
    }
  }

  function connect(id, password = "") {
    disconnect(false);
    const isCrowd =
      id === "tetris/host" ||
      id.startsWith("tetris/host?") ||
      /^(?:tetris|tetris-stream)\/[a-f0-9]{16}$/.test(id);
    status = "Connecting…";
    authRequired = false;
    state = null;
    lastTelemetry = null;
    lastRound = 0;
    lastSentLines = -1;
    lastGarbageNibble = -1;
    bannedList = [];
    timing = "";

    if (isCrowd) {
      activeRoomId = "";
      activeStreamId = /^(?:tetris|tetris-stream)\/([a-f0-9]{16})$/.exec(id)?.[1] || "";
      if (!hasNative100k) {
        if (!activeStreamId) activeStreamId = randomHex32().slice(0, 16);
        history.replaceState(null, "", "#tetris=" + activeStreamId);
        socket = new WorkerAdapter("tetris-stream/" + activeStreamId, password);
      } else {
        socket = wssBase ? new WssAdapter(id, password) : new QuicAdapter(id, password);
      }
    } else {
      activeStreamId = "";
      activeRoomId = id.replace(/^tetris\//, "");
      history.replaceState(null, "", "#room=" + activeRoomId);
      socket = quic ? new QuicAdapter(id, password) : new WorkerAdapter(id, password);
    }
    emit();
  }

  function disconnect(clearHash = true) {
    const prev = socket;
    socket = null;
    prev?.close();
    state = null;
    status = "";
    authRequired = false;
    authTarget = "";
    activeStreamId = "";
    activeRoomId = "";
    bannedList = [];
    lastTelemetry = null;
    timing = "";
    if (boardWin && !boardWin.closed) boardWin.close();
    boardWin = null;
    if (clearHash) history.replaceState(null, "", location.pathname + location.search);
    emit();
  }

  function routeFromHash() {
    const mStream = location.hash.match(/^#tetris=([a-f0-9]{16})$/);
    if (mStream) {
      connect("tetris/" + mStream[1]);
      return true;
    }
    const mRoom = location.hash.match(/^#room=([a-f0-9]{32})$/);
    if (mRoom) {
      connect("tetris/" + mRoom[1]);
      return true;
    }
    return false;
  }

  window.addEventListener("hashchange", routeFromHash);

  return {
    hasNative100k,
    routeFromHash,
    createPrivateRoom(password = "") {
      connect("tetris/" + randomHex32(), password);
    },
    hostStream100k(password = "") {
      const key = sessionStorage.getItem("kayber-stream-key");
      connect(key ? "tetris/host?key=" + encodeURIComponent(key) : "tetris/host", password);
    },
    unlock(password = "") {
      if (authTarget) connect(authTarget, password);
    },
    start() {
      socket?.sendStart();
    },
    reportLines(lines) {
      if (!socket || socket.readyState !== 1 || !state || state.ended || !state.round) return;
      const now = performance.now();
      const interval = state.crowd
        ? state.me === 3
          ? 120
          : Math.max(200, Math.min(1000, Math.ceil((state.crowd || 0) / 100)))
        : 180;
      if (lines !== lastSentLines && now - lastSentAt >= interval) {
        lastSentLines = lines;
        lastSentAt = now;
        socket.sendProgress(lines);
      }
    },
    reportTopOut(lines) {
      if (!socket || socket.readyState !== 1 || !state || state.ended || !state.round) return;
      socket.sendTopOut(lines);
    },
    sendAttack(lines) {
      if (!socket || socket.readyState !== 1 || !state || state.ended || !state.round) return;
      socket.sendAttack(lines);
    },
    kick(id) {
      socket?.sendKick(id);
    },
    ban(id) {
      socket?.sendBan(id);
    },
    unban(id) {
      socket?.sendUnban(id);
    },
    setPassword(pw) {
      socket?.sendPassword(pw);
    },
    openObsBoard,
    leave() {
      disconnect(true);
    },
  };
}
