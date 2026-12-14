// BLAME! (Tsutomu Nihei) Brutalist Megastructure Planet Bridges, Cable-Slung Box-Girder
// Causeways, Docking Gantries & Vertical Drop-Pylons for the Hero Dyson Megastructure.
// Shares the EXACT 3D perspective camera (`projectDysonPoint`) with `ProductOrbit.astro`
// so every brutalist bridge & docking gantry stays pixel-locked (`0.00 px` drift) to all 6 worlds.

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
  x: number;
  y: number;
  orbitX: number;
  orbitY: number;
  z: number;
  persp: number;
  radiusPx: number;
  mode: 'orbit' | 'grabbed' | 'free' | 'returning';
  highlighted: boolean;
  tint: [number, number, number];
}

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

// Monumental dark-steel brutalist megastructure perimeter transit rails (replacing bright neon tracks)
function drawMegastructureRails(
  ctx: CanvasRenderingContext2D,
  cam: DysonCamera,
  ringFactors: readonly number[],
  spinPhase: number,
) {
  const segs = 88;
  ctx.save();
  ctx.lineCap = 'butt';

  // 1. Subtle technical architectural elevation rails in Nihei graphite-ink + pale steel hairlines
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
    ctx.strokeStyle = rIdx === 1 ? 'rgba(130, 142, 160, 0.22)' : 'rgba(98, 108, 124, 0.14)';
    ctx.lineWidth = rIdx === 1 ? 1.25 : 0.85;
    ctx.stroke();
  }

  // 2. Colossal segmented outer brutalist structural gantry ring with rib brackets
  const outerR = cam.maxRingR * 1.26;
  const blocks = 12;
  const span = (TAU / blocks) * 0.72;
  for (let b = 0; b < blocks; b++) {
    const a0 = spinPhase * 0.15 + (b / blocks) * TAU;
    const sub = 10;
    const pts: Projected3D[] = [];
    for (let k = 0; k <= sub; k++) {
      const a = a0 + (k / sub) * span;
      pts.push(projectDysonPoint(Math.cos(a) * outerR, 0, Math.sin(a) * outerR, cam));
    }

    // Ink-black structural underside shadow
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y + 1.5);
    for (let k = 1; k <= sub; k++) ctx.lineTo(pts[k].x, pts[k].y + 1.5);
    ctx.strokeStyle = 'rgba(8, 9, 12, 0.78)';
    ctx.lineWidth = 4.2;
    ctx.stroke();

    // Concrete-steel box girder body
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k <= sub; k++) ctx.lineTo(pts[k].x, pts[k].y);
    ctx.strokeStyle = 'rgba(54, 61, 74, 0.72)';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Crisp cold-steel top architectural drafting highlight
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y - 1.0);
    for (let k = 1; k <= sub; k++) ctx.lineTo(pts[k].x, pts[k].y - 1.0);
    ctx.strokeStyle = 'rgba(176, 188, 206, 0.34)';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Vertical structural rib stanchion dropping briefly into chasm mist at every 3rd segment
    if (b % 3 === 0) {
      const mid = pts[Math.floor(sub / 2)];
      const dropLen = (cam.isMobile ? 28 : 44) * mid.persp;
      const g = ctx.createLinearGradient(mid.x, mid.y, mid.x, mid.y + dropLen);
      g.addColorStop(0, 'rgba(26, 30, 38, 0.82)');
      g.addColorStop(0.55, 'rgba(64, 72, 86, 0.32)');
      g.addColorStop(1, 'rgba(19, 20, 24, 0)');
      ctx.beginPath();
      ctx.moveTo(mid.x, mid.y);
      ctx.lineTo(mid.x, mid.y + dropLen);
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  ctx.restore();
}

// Draw a monumental BLAME! segmented concrete-steel box-girder planet-to-planet bridge
// with expansion joints, structural underside shadow, slung corrugated cables & crawling transit light!
function drawBlamePlanetBridge(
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
  depthScale: number,
) {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  if (dist < 32 || dist > 620) return;

  // Sweep outward like Panel 2's colossal cantilevered highway snaking through the void!
  const midX = (ax + bx) * 0.5;
  const midY = (ay + by) * 0.5;
  let outX = midX - cx;
  let outY = midY - cy;
  const outLen = Math.hypot(outX, outY) || 1;
  outX /= outLen;
  outY /= outLen;
  const bow = Math.min(dist * 0.20, 48);
  const ctrlX = midX + outX * bow;
  const ctrlY = midY + outY * bow;

  const evalQ = (t: number): [number, number, number, number] => {
    const omt = 1 - t;
    const px = omt * omt * ax + 2 * omt * t * ctrlX + t * t * bx;
    const py = omt * omt * ay + 2 * omt * t * ctrlY + t * t * by;
    const tx = 2 * omt * (ctrlX - ax) + 2 * t * (bx - ctrlX);
    const ty = 2 * omt * (ctrlY - ay) + 2 * t * (by - ctrlY);
    const tl = Math.hypot(tx, ty) || 1;
    // Outward normal pointing generally "down/away" for underside truss thickness
    let nx = -ty / tl;
    let ny = tx / tl;
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    return [px, py, nx, ny];
  };

  const fadeDist = Math.max(0.18, 1.0 - Math.max(0, dist - 340) / 280);
  const deckW = (4.8 + boost * 1.4) * depthScale;
  const N = 24;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  ctx.globalAlpha = fadeDist;

  // 1. Heavy slung corrugated industrial cable bundles drooping underneath the bridge (Panel 2!)
  for (let c = 0; c < 2; c++) {
    const sag = (7.5 + c * 5.2) * depthScale;
    ctx.beginPath();
    for (let k = 0; k <= N; k++) {
      const t = k / N;
      const [px, py, nx, ny] = evalQ(t);
      const droop = Math.sin(t * Math.PI) * sag + deckW * 0.55;
      if (k === 0) ctx.moveTo(px + nx * droop, py + ny * droop);
      else ctx.lineTo(px + nx * droop, py + ny * droop);
    }
    ctx.strokeStyle = c === 0 ? 'rgba(10, 12, 16, 0.92)' : 'rgba(18, 21, 28, 0.78)';
    ctx.lineWidth = (2.1 - c * 0.55) * depthScale;
    ctx.stroke();

    // Faint pale corrugated metallic sheen on cable crest
    ctx.setLineDash([2.5, 2.5]);
    ctx.strokeStyle = c === 0 ? 'rgba(132, 144, 162, 0.34)' : 'rgba(106, 118, 134, 0.24)';
    ctx.lineWidth = 0.85 * depthScale;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 2. Deep ink-black structural girder underside wall
  ctx.beginPath();
  for (let k = 0; k <= N; k++) {
    const [px, py, nx, ny] = evalQ(k / N);
    const ox = px + nx * (deckW * 0.55);
    const oy = py + ny * (deckW * 0.55);
    if (k === 0) ctx.moveTo(ox, oy);
    else ctx.lineTo(ox, oy);
  }
  ctx.strokeStyle = 'rgba(7, 8, 11, 0.96)';
  ctx.lineWidth = deckW * 1.18;
  ctx.stroke();

  // 3. Solid brutalist concrete-titanium bridge box deck
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.quadraticCurveTo(ctrlX, ctrlY, bx, by);
  ctx.strokeStyle = boost > 0.2 ? '#4b5566' : '#2a303c';
  ctx.lineWidth = deckW * 0.82;
  ctx.stroke();

  // 4. Crisp pale Nihei sunlit concrete top cornice edge (catches artificial starlight!)
  ctx.beginPath();
  for (let k = 0; k <= N; k++) {
    const [px, py, nx, ny] = evalQ(k / N);
    const ox = px - nx * (deckW * 0.34);
    const oy = py - ny * (deckW * 0.34);
    if (k === 0) ctx.moveTo(ox, oy);
    else ctx.lineTo(ox, oy);
  }
  ctx.strokeStyle = boost > 0.2 ? 'rgba(232, 238, 248, 0.88)' : 'rgba(176, 186, 202, 0.52)';
  ctx.lineWidth = Math.max(0.9, deckW * 0.22);
  ctx.stroke();

  // 5. Sharp ink-black precast architectural block expansion joints + vertical clamp brackets (Panel 2!)
  const joints = Math.max(6, Math.min(18, Math.floor(dist / 16)));
  for (let j = 1; j < joints; j++) {
    const t = j / joints;
    const [px, py, nx, ny] = evalQ(t);
    const isMajorClamp = j % 4 === 0;
    const halfSpan = deckW * (isMajorClamp ? 0.95 : 0.52);
    ctx.beginPath();
    ctx.moveTo(px - nx * (deckW * 0.48), py - ny * (deckW * 0.48));
    ctx.lineTo(px + nx * halfSpan, py + ny * halfSpan);
    ctx.strokeStyle = isMajorClamp ? 'rgba(7, 8, 11, 0.96)' : 'rgba(10, 12, 16, 0.82)';
    ctx.lineWidth = isMajorClamp ? 2.1 : 1.1;
    ctx.stroke();

    if (isMajorClamp) {
      // Crisp sunlit edge of structural support rib bracket
      ctx.beginPath();
      ctx.moveTo(px - nx * (deckW * 0.42) + 1.2, py - ny * (deckW * 0.42));
      ctx.lineTo(px + nx * (halfSpan * 0.85) + 1.2, py + ny * (halfSpan * 0.85));
      ctx.strokeStyle = 'rgba(162, 174, 192, 0.36)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  }

  // 6. Tiny crawling amber/ivory transit carriage light creeping along the monumental bridge
  const tCar = (time * (0.14 + boost * 0.20) + seed * 0.31) % 1;
  const [tx, ty] = evalQ(tCar);
  const fadeCar = Math.sin(tCar * Math.PI);
  if (fadeCar > 0.05) {
    const cr = 2.6 + boost * 1.4;
    const cg = ctx.createRadialGradient(tx, ty, 0.2, tx, ty, cr * 2.8);
    cg.addColorStop(0, `rgba(255, 234, 192, ${(0.95 * fadeCar).toFixed(3)})`);
    cg.addColorStop(0.4, `rgba(255, 134, 48, ${(0.55 * fadeCar).toFixed(3)})`);
    cg.addColorStop(1, 'rgba(255, 100, 32, 0)');
    ctx.beginPath();
    ctx.arc(tx, ty, cr * 2.8, 0, TAU);
    ctx.fillStyle = cg;
    ctx.fill();
  }

  ctx.restore();
}

// Draw heavy brutalist X-truss radial girder causeway + tension cables from Dyson Core -> Planet!
function drawRadialTrussCauseway(
  ctx: CanvasRenderingContext2D,
  cam: DysonCamera,
  node: DysonNode,
  time: number,
) {
  const dx = node.x - cam.cx;
  const dy = node.y - cam.cy;
  const dist = Math.hypot(dx, dy);
  const startR = cam.shadowR * 1.06;
  if (dist <= startR + 14) return;

  // Snaps cleanly when planet is dragged far across the page
  if (node.mode === 'free' && dist > 420) return;
  const stretch = node.mode === 'orbit' ? 0 : Math.min(1, Math.max(0, (dist - cam.maxRingR * 1.12) / 260));

  const ux = dx / dist;
  const uy = dy / dist;
  const perpX = -uy;
  const perpY = ux;

  const sx = cam.cx + ux * startR;
  const sy = cam.cy + uy * startR;
  const ex = node.x - ux * (node.radiusPx * 0.88);
  const ey = node.y - uy * (node.radiusPx * 0.88);

  const halfW = (2.6 + (node.highlighted ? 0.8 : 0)) * node.persp * (1 - stretch * 0.45);
  const alpha = (0.78 + (node.highlighted ? 0.22 : 0)) * (1 - stretch * 0.72);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'butt';

  // 1. Twin dark steel girder chords
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx + perpX * side * halfW, sy + perpY * side * halfW);
    ctx.lineTo(ex + perpX * side * halfW, ey + perpY * side * halfW);
    ctx.strokeStyle = 'rgba(10, 12, 16, 0.92)';
    ctx.lineWidth = 2.0;
    ctx.stroke();

    ctx.strokeStyle = side < 0 ? 'rgba(156, 168, 186, 0.48)' : 'rgba(62, 70, 84, 0.65)';
    ctx.lineWidth = 0.95;
    ctx.stroke();
  }

  // 2. Industrial cross-braced X-truss diagonal struts along the causeway (Panel 1!)
  const bays = Math.max(4, Math.min(16, Math.floor(Math.hypot(ex - sx, ey - sy) / 14)));
  ctx.beginPath();
  for (let b = 0; b < bays; b++) {
    const t0 = b / bays;
    const t1 = (b + 1) / bays;
    const x0 = sx + (ex - sx) * t0;
    const y0 = sy + (ey - sy) * t0;
    const x1 = sx + (ex - sx) * t1;
    const y1 = sy + (ey - sy) * t1;
    ctx.moveTo(x0 - perpX * halfW, y0 - perpY * halfW);
    ctx.lineTo(x1 + perpX * halfW, y1 + perpY * halfW);
    ctx.moveTo(x0 + perpX * halfW, y0 + perpY * halfW);
    ctx.lineTo(x1 - perpX * halfW, y1 - perpY * halfW);
  }
  ctx.strokeStyle = node.highlighted ? 'rgba(182, 194, 212, 0.56)' : 'rgba(92, 102, 118, 0.40)';
  ctx.lineWidth = 0.75;
  ctx.stroke();

  // 3. Sagging underside catenary suspension cable + warm molten starlight bleed near Dyson core
  const midX = (sx + ex) * 0.5;
  const midY = (sy + ey) * 0.5 + 10 * node.persp * (1 - stretch);
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.quadraticCurveTo(midX, midY, ex, ey);
  ctx.strokeStyle = 'rgba(14, 16, 22, 0.78)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Brief Safeguard electrical tension spark when user pulls a planet off its megastructure gantry
  if (stretch > 0.15) {
    const pt = (time * 3.2 + node.index * 0.4) % 1;
    const px = sx + (ex - sx) * pt + (Math.sin(time * 38 + node.index) * 3.5);
    const py = sy + (ey - sy) * pt + (Math.cos(time * 42 + node.index) * 3.5);
    ctx.beginPath();
    ctx.arc(px, py, 2.2, 0, TAU);
    ctx.fillStyle = 'rgba(255, 196, 130, 0.85)';
    ctx.fill();
  }

  ctx.restore();
}

// Brutalist orbital docking clamp gantry + vertical drop-pylon plunging beneath each orbiting world (Panel 3!)
function drawPlanetDockingGantry(
  ctx: CanvasRenderingContext2D,
  node: DysonNode,
  time: number,
) {
  if (node.mode !== 'orbit') return;
  const r = node.radiusPx * (1.26 + (node.highlighted ? 0.08 : 0));

  ctx.save();

  // 1. Vertical brutalist anchor drop-pylon + hair-thin elevator cable plunging into the misty abyss below the planet
  const pylonTop = node.y + node.radiusPx * 0.72;
  const pylonLen = (24 + node.ring * 12) * node.persp;
  const pg = ctx.createLinearGradient(node.x, pylonTop, node.x, pylonTop + pylonLen);
  pg.addColorStop(0.0, 'rgba(18, 21, 28, 0.92)');
  pg.addColorStop(0.45, 'rgba(66, 74, 88, 0.45)');
  pg.addColorStop(1.0, 'rgba(19, 20, 24, 0)');
  ctx.beginPath();
  ctx.moveTo(node.x - 1.6, pylonTop);
  ctx.lineTo(node.x - 0.8, pylonTop + pylonLen);
  ctx.lineTo(node.x + 0.8, pylonTop + pylonLen);
  ctx.lineTo(node.x + 1.6, pylonTop);
  ctx.closePath();
  ctx.fillStyle = pg;
  ctx.fill();

  // Thin crisp left sunlit rim on the vertical anchor spire
  ctx.beginPath();
  ctx.moveTo(node.x - 1.5, pylonTop);
  ctx.lineTo(node.x - 0.8, pylonTop + pylonLen * 0.72);
  ctx.strokeStyle = 'rgba(176, 188, 206, 0.42)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // 2. Heavy brutalist segmented steel docking collar bracketing the planet
  ctx.translate(node.x, node.y);
  ctx.rotate(-0.22);
  ctx.scale(1, 0.36);

  const rot = time * (node.ring % 2 === 0 ? 0.24 : -0.20) + node.index * 1.1;
  for (let s = 0; s < 4; s++) {
    const a0 = rot + (s / 4) * TAU;
    const a1 = a0 + 0.92;
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a1);
    ctx.strokeStyle = 'rgba(8, 9, 12, 0.88)';
    ctx.lineWidth = node.highlighted ? 4.4 : 3.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a1);
    ctx.strokeStyle = node.highlighted ? 'rgba(218, 226, 238, 0.85)' : 'rgba(128, 138, 154, 0.56)';
    ctx.lineWidth = node.highlighted ? 1.8 : 1.25;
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

    // 1. Monumental dark-steel architectural rails & outer segmented megastructure gantry
    drawMegastructureRails(ctx, cam, ringFactors, spinPhase);

    // 2. Heavy radial X-truss girder causeways radiating from Dyson Core -> Each Planet
    for (let i = 0; i < nodes.length; i++) {
      drawRadialTrussCauseway(ctx, cam, nodes[i], time);
    }

    // 3. Colossal BLAME! segmented concrete-steel box-girder bridges + slung cables between adjacent worlds
    const sorted = [...nodes].sort((a, b) => a.angle - b.angle);
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      const b = sorted[(i + 1) % sorted.length];
      const boost = a.highlighted || b.highlighted ? 1.0 : 0.0;
      const depthScale = (a.persp + b.persp) * 0.5;
      drawBlamePlanetBridge(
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
        depthScale,
      );
    }

    // 4. Brutalist orbital docking gantries & vertical abyss drop-pylons under each planet
    for (let i = 0; i < nodes.length; i++) {
      drawPlanetDockingGantry(ctx, nodes[i], time);
    }
  }
}
