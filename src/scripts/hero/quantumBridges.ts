// Futuristic Kardashev Type-II Quantum Planet Bridges, Solar Siphon Conduits,
// and Holographic Orbital Telemetry Renderer for the Hero Dyson Sphere.
// Shares the EXACT 3D perspective camera (`projectDysonPoint`) with `ProductOrbit.astro`
// so every quantum bridge & energy conduit stays pixel-locked (`0.00 px` drift) to all 6 planets.

const TAU = Math.PI * 2;

export interface DysonCamera {
  cx: number;
  cy: number;
  shadowR: number;
  maxRingR: number;
  sinInc: number;
  cosInc: number;
  sinRoll: number;
  cosRoll: number;
  camD: number;
  isMobile: boolean;
}

export interface Projected3D {
  x: number;
  y: number;
  z: number;
  persp: number;
}

export interface DysonNode {
  index: number;
  ring: number;
  angle: number;
  ringR: number;
  planetH: number;
  // Current live viewport/canvas screen position (follows planet even while dragged!)
  x: number;
  y: number;
  // Orbital anchor point in current canvas coords
  orbitX: number;
  orbitY: number;
  z: number;
  persp: number;
  radiusPx: number;
  mode: 'orbit' | 'grabbed' | 'free' | 'returning';
  highlighted: boolean;
  tint: [number, number, number];
}

// Gentle futuristic harmonic elevation across the 3 orbital rings (units of shadowR)
export const DYSON_RING_HEIGHTS = [0.14, -0.06, 0.20] as const;

export function projectDysonPoint(
  xr: number,
  h: number,
  zr: number,
  cam: DysonCamera,
): Projected3D {
  const yScreen = zr * cam.sinInc - h * cam.cosInc;
  const zCam = zr * cam.cosInc + h * cam.sinInc;
  const sx = xr * cam.cosRoll - yScreen * cam.sinRoll;
  const sy = xr * cam.sinRoll + yScreen * cam.cosRoll;
  const persp = cam.camD / Math.max(cam.camD - zCam, cam.shadowR * 4.0);
  return {
    x: cam.cx + sx * persp,
    y: cam.cy + sy * persp,
    z: zCam,
    persp,
  };
}

function rgba(c: [number, number, number], a: number): string {
  return `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a.toFixed(3)})`;
}

// Subtle sci-fi holographic telemetry phase tracks & outer quantum containment boundary
function drawOrbitalTelemetry(
  ctx: CanvasRenderingContext2D,
  cam: DysonCamera,
  ringFactors: readonly number[],
  spinPhase: number,
  time: number,
) {
  const segs = 84;
  ctx.save();
  ctx.lineCap = 'round';

  // 1. Three precision segmented holographic orbital phase rails
  for (let rIdx = 0; rIdx < 3; rIdx++) {
    const r = cam.maxRingR * ringFactors[rIdx];
    const h = DYSON_RING_HEIGHTS[rIdx] * cam.shadowR;
    ctx.beginPath();
    for (let k = 0; k <= segs; k++) {
      const a = (k / segs) * TAU;
      const p = projectDysonPoint(Math.cos(a) * r, h, Math.sin(a) * r, cam);
      if (k === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.setLineDash(rIdx === 1 ? [] : rIdx === 0 ? [12, 8] : [3, 9]);
    ctx.lineDashOffset = -time * (rIdx === 1 ? 0 : rIdx === 0 ? 14 : -10);
    ctx.strokeStyle = rIdx === 1
      ? 'rgba(56, 226, 248, 0.20)'
      : 'rgba(114, 198, 224, 0.13)';
    ctx.lineWidth = rIdx === 1 ? 1.15 : 0.9;
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // 2. Outer wide Kardashev telemetry containment ring (segmented hard-light arcs + degree ticks)
  const outerR = cam.maxRingR * 1.24;
  const arcCount = 6;
  const arcSpan = (TAU / arcCount) * 0.74;
  for (let g = 0; g < arcCount; g++) {
    const aStart = spinPhase * 0.22 + (g / arcCount) * TAU;
    const sub = 18;
    ctx.beginPath();
    for (let k = 0; k <= sub; k++) {
      const a = aStart + (k / sub) * arcSpan;
      const p = projectDysonPoint(Math.cos(a) * outerR, 0, Math.sin(a) * outerR, cam);
      if (k === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = 'rgba(72, 222, 244, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Terminal capacitor node ticks at arc endpoints
    for (const endA of [aStart, aStart + arcSpan]) {
      const pIn = projectDysonPoint(Math.cos(endA) * (outerR - 6), 0, Math.sin(endA) * (outerR - 6), cam);
      const pOut = projectDysonPoint(Math.cos(endA) * (outerR + 5), 0, Math.sin(endA) * (outerR + 5), cam);
      ctx.beginPath();
      ctx.moveTo(pIn.x, pIn.y);
      ctx.lineTo(pOut.x, pOut.y);
      ctx.strokeStyle = 'rgba(255, 178, 84, 0.42)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
  }
  ctx.restore();
}

// Draw a curved futuristic quantum planet-to-planet bridge (twin hard-light rails +
// phase-gate rungs + live streaming light packets)
function drawQuantumPlanetBridge(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  boost: number,
  time: number,
  seed: number,
  cA: [number, number, number],
  cB: [number, number, number],
) {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  if (dist < 28 || dist > 640) return;

  // Curve gently outward away from the Dyson core like a curved spacetime / mag-rail conduit!
  const midX = (ax + bx) * 0.5;
  const midY = (ay + by) * 0.5;
  let outX = midX - cx;
  let outY = midY - cy;
  const outLen = Math.hypot(outX, outY) || 1;
  outX /= outLen;
  outY /= outLen;
  const bow = Math.min(dist * 0.22, 54);
  const ctrlX = midX + outX * bow;
  const ctrlY = midY + outY * bow;

  const evalQ = (t: number): [number, number, number, number] => {
    const omt = 1 - t;
    const px = omt * omt * ax + 2 * omt * t * ctrlX + t * t * bx;
    const py = omt * omt * ay + 2 * omt * t * ctrlY + t * t * by;
    // Unit normal perpendicular to curve tangent for twin parallel energy rails + phase rungs
    const tx = 2 * omt * (ctrlX - ax) + 2 * t * (bx - ctrlX);
    const ty = 2 * omt * (ctrlY - ay) + 2 * t * (by - ctrlY);
    const tl = Math.hypot(tx, ty) || 1;
    return [px, py, -ty / tl, tx / tl];
  };

  const alphaBase = (0.30 + boost * 0.52) * Math.max(0.15, 1.0 - Math.max(0, dist - 340) / 300);
  const railGap = 2.6 + boost * 1.1;
  const N = 22;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  const grad = ctx.createLinearGradient(ax, ay, bx, by);
  grad.addColorStop(0.0, rgba(cA, alphaBase * 0.95));
  grad.addColorStop(0.5, `rgba(92, 236, 255, ${(alphaBase * 1.05).toFixed(3)})`);
  grad.addColorStop(1.0, rgba(cB, alphaBase * 0.95));

  // 1. Soft volumetric plasma corridor glow
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.quadraticCurveTo(ctrlX, ctrlY, bx, by);
  ctx.strokeStyle = `rgba(56, 220, 248, ${(alphaBase * 0.26).toFixed(3)})`;
  ctx.lineWidth = 7.5 + boost * 4.0;
  ctx.stroke();

  // 2. Twin parallel hard-light conduit rails
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let k = 0; k <= N; k++) {
      const t = k / N;
      const [px, py, nx, ny] = evalQ(t);
      // Taper gently into docking nodes at both planets
      const pinch = Math.sin(t * Math.PI);
      const off = side * railGap * (0.35 + 0.65 * pinch);
      if (k === 0) ctx.moveTo(px + nx * off, py + ny * off);
      else ctx.lineTo(px + nx * off, py + ny * off);
    }
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.0 + boost * 0.45;
    ctx.stroke();
  }

  // 3. Impossible future-tech floating phase-gate rungs spaced evenly along the bridge
  const rungCount = Math.max(4, Math.min(12, Math.floor(dist / 26)));
  ctx.beginPath();
  for (let r = 1; r < rungCount; r++) {
    const t = r / rungCount;
    const [px, py, nx, ny] = evalQ(t);
    const w = railGap * (0.65 + 0.55 * Math.sin(t * Math.PI));
    ctx.moveTo(px - nx * w, py - ny * w);
    ctx.lineTo(px + nx * w, py + ny * w);
  }
  ctx.strokeStyle = `rgba(180, 246, 255, ${(alphaBase * 0.55).toFixed(3)})`;
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // 4. Two counter-streaming luminous quantum energy packets traversing the bridge!
  const speed = 0.34 + boost * 0.35;
  for (let pIdx = 0; pIdx < 2; pIdx++) {
    const rawT = (time * speed + seed * 0.37 + pIdx * 0.5) % 1;
    const pt = pIdx === 0 ? rawT : 1 - rawT;
    const [px, py] = evalQ(pt);
    const fade = Math.sin(pt * Math.PI);
    const pR = (2.2 + boost * 1.4) * (0.6 + 0.4 * fade);
    const pg = ctx.createRadialGradient(px, py, 0.2, px, py, pR * 3.4);
    pg.addColorStop(0.0, `rgba(245, 255, 255, ${(0.95 * fade).toFixed(3)})`);
    pg.addColorStop(0.35, `rgba(82, 236, 255, ${(0.65 * fade).toFixed(3)})`);
    pg.addColorStop(1.0, 'rgba(56, 200, 255, 0)');
    ctx.beginPath();
    ctx.arc(px, py, pR * 3.4, 0, TAU);
    ctx.fillStyle = pg;
    ctx.fill();
  }

  ctx.restore();
}

// Draw curved Solar Energy Siphon Beam streaming from the Dyson Sphere collector shell -> Planet!
function drawDysonSiphonBeam(
  ctx: CanvasRenderingContext2D,
  cam: DysonCamera,
  node: DysonNode,
  time: number,
) {
  const dx = node.x - cam.cx;
  const dy = node.y - cam.cy;
  const dist = Math.hypot(dx, dy);
  const startR = cam.shadowR * 1.05;
  if (dist <= startR + 12) return;

  // If planet is dragged far away (> 420px), tether snaps cleanly
  const tension = node.mode === 'orbit' ? 0 : Math.min(1, Math.max(0, (dist - cam.maxRingR * 1.1) / 280));
  if (node.mode === 'free' && dist > 440) return;

  const ux = dx / dist;
  const uy = dy / dist;
  const sx = cam.cx + ux * startR;
  const sy = cam.cy + uy * startR;
  const ex = node.x - ux * (node.radiusPx * 0.85);
  const ey = node.y - uy * (node.radiusPx * 0.85);

  // Subtle curved magnetic flux-tube arc
  const perpX = -uy;
  const perpY = ux;
  const curveAmt = (node.ring === 1 ? -1 : 1) * Math.min(28, dist * 0.12) * (1 - tension * 0.8);
  const ctrlX = (sx + ex) * 0.5 + perpX * curveAmt;
  const ctrlY = (sy + ey) * 0.5 + perpY * curveAmt;

  const boost = node.highlighted ? 1.0 : 0.0;
  const alpha = (0.28 + boost * 0.45) * (1.0 - tension * 0.65);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  const grad = ctx.createLinearGradient(sx, sy, ex, ey);
  grad.addColorStop(0.0, `rgba(255, 176, 68, ${(alpha * 1.15).toFixed(3)})`); // Golden solar plasma at Dyson Shell
  grad.addColorStop(0.42, tension > 0.25
    ? `rgba(232, 121, 249, ${(alpha * 0.95).toFixed(3)})`
    : `rgba(72, 232, 255, ${(alpha * 0.92).toFixed(3)})`);
  grad.addColorStop(1.0, rgba(node.tint, alpha * 0.95));

  // Soft volumetric beam sheath
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.quadraticCurveTo(ctrlX, ctrlY, ex, ey);
  ctx.strokeStyle = grad;
  ctx.lineWidth = (4.8 + boost * 2.8) * (1 - tension * 0.4);
  ctx.globalAlpha = 0.26;
  ctx.stroke();

  // Crisp energy filament core
  ctx.globalAlpha = 1.0;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.quadraticCurveTo(ctrlX, ctrlY, ex, ey);
  ctx.strokeStyle = grad;
  ctx.lineWidth = (1.15 + boost * 0.55) * (1 - tension * 0.3);
  ctx.stroke();

  // Outward-streaming solar plasma energy packet (Dyson -> Planet)
  const pt = (time * (0.52 + boost * 0.35) + node.index * 0.21) % 1;
  const omt = 1 - pt;
  const px = omt * omt * sx + 2 * omt * pt * ctrlX + pt * pt * ex;
  const py = omt * omt * sy + 2 * omt * pt * ctrlY + pt * pt * ey;
  const fade = Math.sin(pt * Math.PI);
  const pg = ctx.createRadialGradient(px, py, 0.2, px, py, 7.5);
  pg.addColorStop(0, `rgba(255, 250, 224, ${(0.95 * fade).toFixed(3)})`);
  pg.addColorStop(0.4, `rgba(255, 174, 68, ${(0.60 * fade).toFixed(3)})`);
  pg.addColorStop(1, 'rgba(56, 220, 255, 0)');
  ctx.beginPath();
  ctx.arc(px, py, 7.5, 0, TAU);
  ctx.fillStyle = pg;
  ctx.fill();

  ctx.restore();
}

// Sleek floating futuristic holographic warp-relay stabilizer ring around each orbiting planet
function drawPlanetRelayHalo(
  ctx: CanvasRenderingContext2D,
  node: DysonNode,
  time: number,
) {
  if (node.mode !== 'orbit') return;
  const r = node.radiusPx * (1.28 + (node.highlighted ? 0.10 : 0));
  const rot = time * (node.ring % 2 === 0 ? 0.75 : -0.65) + node.index * 1.1;

  ctx.save();
  ctx.translate(node.x, node.y);
  ctx.rotate(-0.26);
  ctx.scale(1, 0.40);
  ctx.globalCompositeOperation = 'lighter';

  // 3 segmented futuristic hard-light arcs orbiting the planet
  const alpha = node.highlighted ? 0.82 : 0.42;
  for (let s = 0; s < 3; s++) {
    const a0 = rot + (s / 3) * TAU;
    const a1 = a0 + 1.18;
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a1);
    ctx.strokeStyle = rgba(node.tint, alpha);
    ctx.lineWidth = node.highlighted ? 2.4 : 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

export class DysonBridgesRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private cssW = 1;
  private cssH = 1;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  resize(width: number, height: number) {
    this.cssW = Math.max(1, width);
    this.cssH = Math.max(1, height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.max(1, Math.round(this.cssW * this.dpr));
    const ph = Math.max(1, Math.round(this.cssH * this.dpr));
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
  }

  clear() {
    if (!this.ctx) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  render(
    cam: DysonCamera,
    ringFactors: readonly number[],
    nodes: DysonNode[],
    spinPhase: number,
    time: number,
  ) {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);

    // 1. Precision holographic orbital phase tracks & outer containment arcs
    drawOrbitalTelemetry(ctx, cam, ringFactors, spinPhase, time);

    // 2. Solar Energy Siphon Conduits (Dyson Collector Shell -> Each Planet)
    for (let i = 0; i < nodes.length; i++) {
      drawDysonSiphonBeam(ctx, cam, nodes[i], time);
    }

    // 3. Inter-Planetary Quantum Bridges linking planets in ascending orbital angle order!
    const sorted = [...nodes].sort((a, b) => a.angle - b.angle);
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      const b = sorted[(i + 1) % sorted.length];
      // Connect both orbiting planets AND nearby detached planets (live stretching quantum bridges!)
      const boost = a.highlighted || b.highlighted ? 1.0 : 0.0;
      drawQuantumPlanetBridge(
        ctx,
        a.x,
        a.y,
        b.x,
        b.y,
        cam.cx,
        cam.cy,
        boost,
        time,
        i,
        a.tint,
        b.tint,
      );
    }

    // 4. Secondary cross-ring quantum resonance relay chords (between opposing high-tier nodes)
    for (let i = 0; i < 3; i++) {
      const a = sorted[i];
      const b = sorted[i + 2];
      if (!a || !b) continue;
      if (a.mode !== 'orbit' || b.mode !== 'orbit') continue;
      const boost = a.highlighted || b.highlighted ? 0.65 : -0.18;
      if (boost > -0.25) {
        drawQuantumPlanetBridge(
          ctx,
          a.x,
          a.y,
          b.x,
          b.y,
          cam.cx,
          cam.cy,
          Math.max(0, boost),
          time * 0.8,
          i + 7,
          a.tint,
          b.tint,
        );
      }
    }

    // 5. Sleek floating holographic orbital stabilizer halos around each orbiting planet
    for (let i = 0; i < nodes.length; i++) {
      drawPlanetRelayHalo(ctx, nodes[i], time);
    }
  }
}
