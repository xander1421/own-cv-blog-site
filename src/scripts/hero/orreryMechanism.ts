// 3D Mechanical Brass & Sapphire Clockwork Orrery Renderer for the Hero Solar System.
// Shares the EXACT same 3D perspective camera projection (`projectOrreryPoint`) with
// `ProductOrbit.astro` so every planet stays pixel-locked (`0.00 px` drift) atop its
// cantilevered curved brass arm & cradle across all angles, spins, and viewport sizes.

const TAU = Math.PI * 2;

export interface OrreryCamera {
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

export interface OrreryArmTarget {
  ring: number;
  angle: number;
  ringR: number;
  planetH: number;     // +Y height above Sun equatorial plane in local px
  planetRadius: number;
  attached: boolean;   // false when planet has been grabbed/flung loose
  accent: 'teal' | 'coral' | 'sand';
}

// Single source of truth for 3D->2D perspective projection used by both the mechanical
// brass orrery AND the 6 photoreal Sculta planets in `ProductOrbit.astro`.
export function projectOrreryPoint(
  xr: number,
  h: number,
  zr: number,
  cam: OrreryCamera,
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

// Planet vertical elevations (in units of `shadowR`) giving the classic stepped horological silhouette
export const RING_HEIGHT_FACTORS = [0.16, -0.02, 0.28] as const;

function brassTone(zNorm: number): string {
  // Subtle depth shading from deep antique bronze in back to sunlit champagne brass in front
  const t = Math.max(0, Math.min(1, 0.5 + zNorm * 0.5));
  const r = Math.round(118 + t * 108);
  const g = Math.round(92 + t * 94);
  const b = Math.round(42 + t * 56);
  return `rgb(${r},${g},${b})`;
}

function drawProjectedLoop(
  ctx: CanvasRenderingContext2D,
  pts: Projected3D[],
  closed = true,
) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  if (closed) ctx.closePath();
}

// Draw a 3D-extruded involute-toothed brass spur gear with spoked cutouts & ruby jewel hub
function drawBrassGear(
  ctx: CanvasRenderingContext2D,
  cam: OrreryCamera,
  cx3: number,
  h3: number,
  cz3: number,
  radius: number,
  thickness: number,
  teeth: number,
  rot: number,
  spokes: number,
  rubyHub: boolean,
) {
  const outerR = radius;
  const rootR = radius * 0.87;
  const innerRimR = radius * 0.72;
  const hubR = radius * 0.28;
  const steps = teeth * 4;

  const buildToothPts = (yH: number): Projected3D[] => {
    const out: Projected3D[] = new Array(steps);
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const ang = rot + t * TAU;
      const phase = i % 4;
      // Trapezoidal machined involute tooth profile
      const r = phase === 1 || phase === 2 ? outerR : rootR;
      out[i] = projectOrreryPoint(cx3 + Math.cos(ang) * r, yH, cz3 + Math.sin(ang) * r, cam);
    }
    return out;
  };

  // 1. Extruded lower brass rim thickness (dark bronze underside)
  const botPts = buildToothPts(h3 - thickness);
  drawProjectedLoop(ctx, botPts, true);
  ctx.fillStyle = '#3a2b10';
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 14, 6, 0.75)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 2. Top machined brass face with brushed metallic gradient
  const topPts = buildToothPts(h3);
  const centerP = projectOrreryPoint(cx3, h3, cz3, cam);
  const grad = ctx.createLinearGradient(
    centerP.x - radius * centerP.persp,
    centerP.y - radius * 0.5,
    centerP.x + radius * centerP.persp,
    centerP.y + radius * 0.5,
  );
  grad.addColorStop(0.0, '#6e5220');
  grad.addColorStop(0.28, '#c9a350');
  grad.addColorStop(0.52, '#f5dc8f');
  grad.addColorStop(0.76, '#9c7830');
  grad.addColorStop(1.0, '#5a4218');

  drawProjectedLoop(ctx, topPts, true);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 241, 194, 0.52)';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // 3. Recessed spoked inner wheel cutouts (horological skeletonization)
  if (spokes > 0) {
    for (let s = 0; s < spokes; s++) {
      const a0 = rot + (s / spokes) * TAU + 0.16;
      const a1 = rot + ((s + 1) / spokes) * TAU - 0.16;
      const holePts: Projected3D[] = [];
      const arcN = 6;
      for (let k = 0; k <= arcN; k++) {
        const a = a0 + (a1 - a0) * (k / arcN);
        holePts.push(projectOrreryPoint(cx3 + Math.cos(a) * innerRimR, h3 + 0.2, cz3 + Math.sin(a) * innerRimR, cam));
      }
      for (let k = arcN; k >= 0; k--) {
        const a = a0 + (a1 - a0) * (k / arcN);
        holePts.push(projectOrreryPoint(cx3 + Math.cos(a) * (hubR * 1.18), h3 + 0.2, cz3 + Math.sin(a) * (hubR * 1.18), cam));
      }
      drawProjectedLoop(ctx, holePts, true);
      ctx.fillStyle = 'rgba(12, 13, 18, 0.82)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(220, 185, 102, 0.34)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  }

  // 4. Machined center brass bushing & crimson ruby jewel pivot
  const hubPts: Projected3D[] = [];
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU;
    hubPts.push(projectOrreryPoint(cx3 + Math.cos(a) * hubR, h3 + 0.5, cz3 + Math.sin(a) * hubR, cam));
  }
  drawProjectedLoop(ctx, hubPts, true);
  ctx.fillStyle = '#c89e48';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 245, 204, 0.65)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  if (rubyHub) {
    const rPin = Math.max(2.2, hubR * 0.45 * centerP.persp);
    const rg = ctx.createRadialGradient(
      centerP.x - rPin * 0.3,
      centerP.y - rPin * 0.3,
      0.3,
      centerP.x,
      centerP.y,
      rPin,
    );
    rg.addColorStop(0, '#ffd4de');
    rg.addColorStop(0.35, '#e11d48');
    rg.addColorStop(1, '#580a1c');
    ctx.beginPath();
    ctx.arc(centerP.x, centerP.y, rPin, 0, TAU);
    ctx.fillStyle = rg;
    ctx.fill();
  }
}

// Draw glowing cyan-white optical light-guide ring on the plinth base
function drawCyanOpticalRing(
  ctx: CanvasRenderingContext2D,
  cam: OrreryCamera,
  r: number,
  h: number,
  intensity: number,
) {
  const segs = 80;
  const pts: Projected3D[] = new Array(segs);
  for (let k = 0; k < segs; k++) {
    const a = (k / segs) * TAU;
    pts[k] = projectOrreryPoint(Math.cos(a) * r, h, Math.sin(a) * r, cam);
  }

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Wide atmospheric teal-cyan glow halo
  drawProjectedLoop(ctx, pts, true);
  ctx.strokeStyle = `rgba(42, 232, 224, ${(0.18 * intensity).toFixed(3)})`;
  ctx.lineWidth = cam.isMobile ? 10 : 15;
  ctx.stroke();

  // Mid optical tube bloom
  drawProjectedLoop(ctx, pts, true);
  ctx.strokeStyle = `rgba(98, 246, 242, ${(0.45 * intensity).toFixed(3)})`;
  ctx.lineWidth = cam.isMobile ? 4.5 : 6.5;
  ctx.stroke();

  // Crisp incandescent cyan-white filament core
  drawProjectedLoop(ctx, pts, true);
  ctx.strokeStyle = `rgba(228, 255, 255, ${(0.92 * intensity).toFixed(3)})`;
  ctx.lineWidth = cam.isMobile ? 1.5 : 2.1;
  ctx.stroke();
  ctx.restore();
}

// Draw dark reflective obsidian-bronze turntable plinth with dual glowing cyan optical rings
function drawPlinthBase(ctx: CanvasRenderingContext2D, cam: OrreryCamera, time: number) {
  const rPlatter = cam.maxRingR * 0.78;
  const rUpperCyan = cam.maxRingR * 0.83;
  const rLowerCyan = cam.maxRingR * 0.96;
  const hPlatter = -cam.shadowR * 1.92;
  const hLower = -cam.shadowR * 2.22;
  const segs = 72;

  const platterCenter = projectOrreryPoint(0, hPlatter, 0, cam);
  const pulse = 0.92 + 0.08 * Math.sin(time * 1.6);

  // 1. Soft cyan-teal floor bounce pool beneath the entire mechanism
  const poolRx = rLowerCyan * 1.25 * platterCenter.persp;
  const poolRy = poolRx * Math.max(0.28, cam.sinInc * 1.05);
  ctx.save();
  ctx.translate(platterCenter.x, platterCenter.y + cam.shadowR * 0.34);
  ctx.scale(1, poolRy / Math.max(1, poolRx));
  const floorGrad = ctx.createRadialGradient(0, 0, poolRx * 0.08, 0, 0, poolRx);
  floorGrad.addColorStop(0.0, 'rgba(64, 212, 206, 0.24)');
  floorGrad.addColorStop(0.45, 'rgba(32, 148, 152, 0.14)');
  floorGrad.addColorStop(0.78, 'rgba(18, 72, 82, 0.06)');
  floorGrad.addColorStop(1.0, 'rgba(19, 20, 24, 0)');
  ctx.beginPath();
  ctx.arc(0, 0, poolRx, 0, TAU);
  ctx.fillStyle = floorGrad;
  ctx.fill();
  ctx.restore();

  // 2. Lower glowing cyan optical ring (stepped plinth perimeter)
  drawCyanOpticalRing(ctx, cam, rLowerCyan, hLower, 0.72 * pulse);

  // 3. Dark stepped base pedestal skirt connecting lower ring to upper platter
  const lowerPts: Projected3D[] = [];
  const upperPts: Projected3D[] = [];
  for (let k = 0; k < segs; k++) {
    const a = (k / segs) * TAU;
    lowerPts.push(projectOrreryPoint(Math.cos(a) * (rPlatter * 1.04), hLower + cam.shadowR * 0.06, Math.sin(a) * (rPlatter * 1.04), cam));
    upperPts.push(projectOrreryPoint(Math.cos(a) * rPlatter, hPlatter, Math.sin(a) * rPlatter, cam));
  }
  drawProjectedLoop(ctx, lowerPts, true);
  ctx.fillStyle = 'rgba(11, 16, 22, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 232, 228, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 4. Upper glowing cyan optical ring framing the dark reflective platter
  drawCyanOpticalRing(ctx, cam, rUpperCyan, hPlatter - cam.shadowR * 0.03, 0.96 * pulse);

  // 5. Reflective dark slate-obsidian central turntable disc (catching golden Sun bounce + cyan rim!)
  drawProjectedLoop(ctx, upperPts, true);
  const discGrad = ctx.createRadialGradient(
    platterCenter.x,
    platterCenter.y - cam.shadowR * 0.14,
    cam.shadowR * 0.08,
    platterCenter.x,
    platterCenter.y,
    rPlatter * platterCenter.persp,
  );
  discGrad.addColorStop(0.0, 'rgba(66, 54, 30, 0.96)');    // Warm golden reflection under the Sun
  discGrad.addColorStop(0.36, 'rgba(24, 29, 36, 0.96)');   // Polished dark obsidian slate
  discGrad.addColorStop(0.84, 'rgba(16, 24, 30, 0.96)');
  discGrad.addColorStop(1.0, 'rgba(54, 152, 154, 0.55)');  // Cyan optical edge bounce
  ctx.fillStyle = discGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(196, 162, 86, 0.42)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Subtle concentric engraved astronomical azimuth hairlines on the platter
  for (const frac of [0.42, 0.68]) {
    const ringPts: Projected3D[] = [];
    for (let k = 0; k < 56; k++) {
      const a = (k / 56) * TAU;
      ringPts.push(projectOrreryPoint(Math.cos(a) * rPlatter * frac, hPlatter + 0.3, Math.sin(a) * rPlatter * frac, cam));
    }
    drawProjectedLoop(ctx, ringPts, true);
    ctx.strokeStyle = 'rgba(218, 186, 112, 0.14)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

// Compute a point on the wide tilted outer brass celestial horizon ring
function outerRingPoint3D(a: number, r: number, cam: OrreryCamera): [number, number, number] {
  const x0 = Math.cos(a) * r;
  const z0 = Math.sin(a) * r;
  // Sweeping horological tilt matching the reference mechanism: elevated gently at rear-left, dipping cleanly at front-right
  const tiltPitch = -0.15;
  const tiltRoll = 0.085;
  const h = -z0 * Math.sin(tiltPitch) + x0 * Math.sin(tiltRoll) - cam.shadowR * 0.24;
  return [x0, h, z0];
}

// Draw either the BACK half (z < splitZ) or FRONT half (z >= splitZ) of the sweeping outer brass horizon ring
function drawOuterCelestialRing(
  ctx: CanvasRenderingContext2D,
  cam: OrreryCamera,
  frontPass: boolean,
) {
  const rOuter = cam.maxRingR * 1.34;
  const rInner = cam.maxRingR * 1.285;
  const segs = 128;
  const hPlinth = -cam.shadowR * 2.02;
  const rPlinthAnchor = cam.maxRingR * 0.88;

  // 1. Curved brass support stanchions connecting the outer celestial ring down to the plinth
  const strutAngles = [0.62, 2.55, 4.72]; // 3 balanced tripod arches
  for (const sa of strutAngles) {
    const [tx, th, tz] = outerRingPoint3D(sa, rOuter * 0.99, cam);
    const isFrontStrut = tz >= 0;
    if (isFrontStrut !== frontPass) continue;

    const bx = Math.cos(sa) * rPlinthAnchor;
    const bz = Math.sin(sa) * rPlinthAnchor;
    const mx = Math.cos(sa) * (rOuter * 1.04);
    const mz = Math.sin(sa) * (rOuter * 1.04);
    const mh = (th + hPlinth) * 0.54;

    const curvePts: Projected3D[] = [];
    const N = 16;
    for (let k = 0; k <= N; k++) {
      const t = k / N;
      const omt = 1 - t;
      const px = omt * omt * bx + 2 * omt * t * mx + t * t * tx;
      const ph = omt * omt * hPlinth + 2 * omt * t * mh + t * t * th;
      const pz = omt * omt * bz + 2 * omt * t * mz + t * t * tz;
      curvePts.push(projectOrreryPoint(px, ph, pz, cam));
    }

    ctx.save();
    ctx.lineCap = 'round';
    drawProjectedLoop(ctx, curvePts, false);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = cam.isMobile ? 3.8 : 5.4;
    ctx.stroke();

    drawProjectedLoop(ctx, curvePts, false);
    ctx.strokeStyle = frontPass ? '#b89448' : '#7b622d';
    ctx.lineWidth = cam.isMobile ? 2.2 : 3.2;
    ctx.stroke();

    drawProjectedLoop(ctx, curvePts, false);
    ctx.strokeStyle = frontPass ? 'rgba(255, 246, 214, 0.55)' : 'rgba(235, 212, 152, 0.25)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }

  // 2. Wide beveled double-rail brass horizon ring rendered as smooth continuous arcs (zero segmentation!)
  const splitArcs = (r: number): Projected3D[][] => {
    const arcs: Projected3D[][] = [];
    let cur: Projected3D[] = [];
    for (let k = 0; k <= segs; k++) {
      const a = (k / segs) * TAU;
      const [x, h, z] = outerRingPoint3D(a, r, cam);
      const isFront = z >= 0;
      if (isFront === frontPass) {
        cur.push(projectOrreryPoint(x, h, z, cam));
      } else if (cur.length > 0) {
        arcs.push(cur);
        cur = [];
      }
    }
    if (cur.length > 0) arcs.push(cur);
    return arcs;
  };

  const outerArcs = splitArcs(rOuter);
  const innerArcs = splitArcs(rInner);
  const baseThick = cam.isMobile ? 4.2 : 6.2;

  const brassGrad = ctx.createLinearGradient(
    cam.cx - rOuter,
    cam.cy,
    cam.cx + rOuter,
    cam.cy,
  );
  if (frontPass) {
    brassGrad.addColorStop(0.0, '#fff4cf');
    brassGrad.addColorStop(0.14, '#d9b562');
    brassGrad.addColorStop(0.36, '#87672a');
    brassGrad.addColorStop(0.50, '#b58e42');
    brassGrad.addColorStop(0.68, '#7d5f26');
    brassGrad.addColorStop(0.86, '#e2c06e');
    brassGrad.addColorStop(1.0, '#fff4cf');
  } else {
    brassGrad.addColorStop(0.0, '#dfc072');
    brassGrad.addColorStop(0.22, '#7d612a');
    brassGrad.addColorStop(0.50, '#59441c');
    brassGrad.addColorStop(0.78, '#7d612a');
    brassGrad.addColorStop(1.0, '#dfc072');
  }

  const specGrad = ctx.createLinearGradient(
    cam.cx - rOuter,
    cam.cy,
    cam.cx + rOuter,
    cam.cy,
  );
  specGrad.addColorStop(0.0, 'rgba(255, 252, 236, 0.92)');
  specGrad.addColorStop(0.18, 'rgba(255, 244, 206, 0.45)');
  specGrad.addColorStop(0.50, frontPass ? 'rgba(255, 240, 196, 0.28)' : 'rgba(255, 240, 196, 0.14)');
  specGrad.addColorStop(0.82, 'rgba(255, 244, 206, 0.45)');
  specGrad.addColorStop(1.0, 'rgba(255, 252, 236, 0.92)');

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Secondary recessed inner meridian trim rail
  for (const arc of innerArcs) {
    drawProjectedLoop(ctx, arc, false);
    ctx.strokeStyle = frontPass ? 'rgba(196, 162, 92, 0.50)' : 'rgba(148, 120, 66, 0.34)';
    ctx.lineWidth = Math.max(1.0, baseThick * 0.28);
    ctx.stroke();
  }

  // Outer beveled brass rail (continuous underside -> polished brass body -> mirror specular ridge)
  for (const arc of outerArcs) {
    ctx.save();
    ctx.translate(0, 1.5);
    drawProjectedLoop(ctx, arc, false);
    ctx.strokeStyle = 'rgba(20, 15, 7, 0.88)';
    ctx.lineWidth = baseThick * 1.15;
    ctx.stroke();
    ctx.restore();

    drawProjectedLoop(ctx, arc, false);
    ctx.strokeStyle = brassGrad;
    ctx.lineWidth = baseThick * 0.82;
    ctx.stroke();

    ctx.save();
    ctx.translate(0, -0.8);
    drawProjectedLoop(ctx, arc, false);
    ctx.strokeStyle = specGrad;
    ctx.lineWidth = Math.max(1.0, baseThick * 0.24);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

// Draw one tilted gilded brass armillary gimbal ring encircling the central glowing Sun
function drawSunGimbalRing(
  ctx: CanvasRenderingContext2D,
  cam: OrreryCamera,
  r: number,
  tiltX: number,
  tiltZ: number,
  spinY: number,
  frontPass: boolean,
) {
  const segs = 72;
  const cxS = Math.cos(spinY), sxS = Math.sin(spinY);
  const cX = Math.cos(tiltX), sX = Math.sin(tiltX);
  const cZ = Math.cos(tiltZ), sZ = Math.sin(tiltZ);

  const ringPt = (a: number): [number, number, number] => {
    const x0 = Math.cos(a) * r;
    const z0 = Math.sin(a) * r;
    // Tilt around X then Z, then precess around Y
    const y1 = -z0 * sX;
    const z1 = z0 * cX;
    const x2 = x0 * cZ - y1 * sZ;
    const y2 = x0 * sZ + y1 * cZ;
    const x3 = x2 * cxS + z1 * sxS;
    const z3 = -x2 * sxS + z1 * cxS;
    return [x3, y2, z3];
  };

  // Continuous smooth gimbal arcs (zero per-segment seams)
  const arcs: Projected3D[][] = [];
  let cur: Projected3D[] = [];
  for (let k = 0; k <= segs; k++) {
    const a = (k / segs) * TAU;
    const [x, h, z] = ringPt(a);
    const p = projectOrreryPoint(x, h, z, cam);
    if ((p.z >= 0) === frontPass) {
      cur.push(p);
    } else if (cur.length > 0) {
      arcs.push(cur);
      cur = [];
    }
  }
  if (cur.length > 0) arcs.push(cur);

  const gGrad = ctx.createLinearGradient(cam.cx - r, cam.cy - r, cam.cx + r, cam.cy + r);
  if (frontPass) {
    gGrad.addColorStop(0.0, '#fff0be');
    gGrad.addColorStop(0.35, '#d6af58');
    gGrad.addColorStop(0.70, '#8d6b28');
    gGrad.addColorStop(1.0, '#f2d586');
  } else {
    gGrad.addColorStop(0.0, '#8f6e2d');
    gGrad.addColorStop(0.5, '#594218');
    gGrad.addColorStop(1.0, '#8f6e2d');
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const baseW = cam.isMobile ? 2.4 : 3.4;

  for (const arc of arcs) {
    drawProjectedLoop(ctx, arc, false);
    ctx.strokeStyle = 'rgba(20, 14, 6, 0.55)';
    ctx.lineWidth = baseW * 1.25;
    ctx.stroke();

    drawProjectedLoop(ctx, arc, false);
    ctx.strokeStyle = gGrad;
    ctx.lineWidth = baseW;
    ctx.stroke();

    if (frontPass) {
      ctx.save();
      ctx.translate(0, -0.6);
      drawProjectedLoop(ctx, arc, false);
      ctx.strokeStyle = 'rgba(255, 248, 218, 0.72)';
      ctx.lineWidth = Math.max(0.8, baseW * 0.28);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

// Draw the tiered central brass clockwork gear tower, counter-rotating escapement gears,
// vertical central brass spindle, and cupped brass Sun pedestal
function drawCentralGearTower(
  ctx: CanvasRenderingContext2D,
  cam: OrreryCamera,
  spinAngle: number,
) {
  const s = cam.shadowR;
  const hBase = -s * 1.88;
  const hMid = -s * 1.56;
  const hTop = -s * 1.26;
  const hCup = -s * 0.72;

  // 1. Central heavy brass drive shaft rising from the turntable platter to the Sun pedestal cup
  const pBot = projectOrreryPoint(0, hBase, 0, cam);
  const pCup = projectOrreryPoint(0, hCup, 0, cam);
  const shaftW = Math.max(5, s * 0.14);
  const shaftGrad = ctx.createLinearGradient(pBot.x - shaftW, pBot.y, pBot.x + shaftW, pBot.y);
  shaftGrad.addColorStop(0, '#4f3a15');
  shaftGrad.addColorStop(0.35, '#e8ca78');
  shaftGrad.addColorStop(0.65, '#fff0be');
  shaftGrad.addColorStop(1, '#5c4419');
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pBot.x - shaftW * 0.6, pBot.y);
  ctx.lineTo(pCup.x - shaftW * 0.44, pCup.y);
  ctx.lineTo(pCup.x + shaftW * 0.44, pCup.y);
  ctx.lineTo(pBot.x + shaftW * 0.6, pBot.y);
  ctx.closePath();
  ctx.fillStyle = shaftGrad;
  ctx.fill();
  ctx.restore();

  // 2. Three offset satellite brass escapement gears meshing around the main column
  //    (sorted back-to-front by projected z so overlap is exact!)
  const satellites = [
    { ang: 0.45, dist: s * 0.92, h: -s * 1.72, r: s * 0.40, teeth: 18, ratio: -1.8 },
    { ang: 2.55, dist: s * 0.88, h: -s * 1.68, r: s * 0.36, teeth: 16, ratio: -2.1 },
    { ang: 4.55, dist: s * 0.84, h: -s * 1.62, r: s * 0.34, teeth: 15, ratio: -2.3 },
  ].map((g) => {
    const gx = Math.cos(g.ang) * g.dist;
    const gz = Math.sin(g.ang) * g.dist;
    const zp = projectOrreryPoint(gx, g.h, gz, cam).z;
    return { ...g, gx, gz, zp };
  });

  // Back satellite gear first
  for (const g of satellites.filter((q) => q.zp < 0)) {
    drawBrassGear(ctx, cam, g.gx, g.h, g.gz, g.r, s * 0.08, g.teeth, spinAngle * g.ratio, 4, true);
  }

  // 3. Lower wide brass base spur gear (Tier 3)
  drawBrassGear(ctx, cam, 0, hBase, 0, s * 0.94, s * 0.12, 32, spinAngle * 0.65, 6, false);

  // 4. Mid main brass drive gear (Tier 2)
  drawBrassGear(ctx, cam, 0, hMid, 0, s * 0.72, s * 0.11, 26, -spinAngle * 1.15, 5, false);

  // Front satellite escapement gears
  for (const g of satellites.filter((q) => q.zp >= 0)) {
    drawBrassGear(ctx, cam, g.gx, g.h, g.gz, g.r, s * 0.08, g.teeth, spinAngle * g.ratio, 4, true);
  }

  // 5. Upper precision brass turret collar gear (Tier 1)
  drawBrassGear(ctx, cam, 0, hTop, 0, s * 0.50, s * 0.10, 20, spinAngle * 1.85, 4, true);

  // 6. Flared gilded brass Sun pedestal cup right beneath the glowing Sun's South Pole
  const cupPts: Projected3D[] = [];
  const cupR = s * 0.28;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * TAU;
    cupPts.push(projectOrreryPoint(Math.cos(a) * cupR, hCup, Math.sin(a) * cupR, cam));
  }
  drawProjectedLoop(ctx, cupPts, true);
  ctx.fillStyle = '#c89e48';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 245, 200, 0.85)';
  ctx.lineWidth = 1.25;
  ctx.stroke();
}

// Draw a sweeping cantilevered curved brass planetary arm from the central gear tower
// up to a machined brass planetary cradle collar directly under the planet!
function drawPlanetaryArm(
  ctx: CanvasRenderingContext2D,
  cam: OrreryCamera,
  arm: OrreryArmTarget,
  time: number,
) {
  const s = cam.shadowR;
  const cosA = Math.cos(arm.angle);
  const sinA = Math.sin(arm.angle);

  // Origin hub collar on stepped gear tower (each ring gets its own clean vertical step!)
  const rStart = s * (0.42 + arm.ring * 0.14);
  const hStart = -s * (1.30 + arm.ring * 0.22);

  // Tip position: brass planetary cradle directly below the planet's South Pole
  const cradleDrop = arm.planetRadius * 0.92;
  const rEnd = arm.ringR;
  const hEnd = arm.planetH - cradleDrop;

  // Swan-neck cantilevered cubic Bezier profile in (radial r, vertical h):
  // sweeps horizontally outward from the gear tower, dips softly, then curves gracefully UP!
  const r1 = rStart + (rEnd - rStart) * 0.56;
  const h1 = hStart - s * 0.08;
  const r2 = rEnd * 0.96;
  const h2 = hStart + (hEnd - hStart) * 0.34;

  const N = 20;
  const pts: Projected3D[] = new Array(N + 1);
  for (let k = 0; k <= N; k++) {
    const t = k / N;
    const omt = 1 - t;
    const r =
      omt * omt * omt * rStart +
      3 * omt * omt * t * r1 +
      3 * omt * t * t * r2 +
      t * t * t * rEnd;
    const h =
      omt * omt * omt * hStart +
      3 * omt * omt * t * h1 +
      3 * omt * t * t * h2 +
      t * t * t * hEnd;
    pts[k] = projectOrreryPoint(cosA * r, h, sinA * r, cam);
  }

  const tip = pts[N];
  const zNorm = tip.z / Math.max(1, cam.maxRingR);
  const thick = (cam.isMobile ? 2.4 : 3.4) * tip.persp;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Soft metallic depth drop-shadow under arm
  drawProjectedLoop(ctx, pts, false);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.lineWidth = thick * 1.65;
  ctx.stroke();

  // 2. Solid machined brass tubular arm
  drawProjectedLoop(ctx, pts, false);
  ctx.strokeStyle = brassTone(zNorm + 0.15);
  ctx.lineWidth = thick;
  ctx.stroke();

  // 3. Crisp top champagne specular highlight streak along the curve
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y - 0.7);
  for (let k = 1; k <= N; k++) {
    ctx.lineTo(pts[k].x, pts[k].y - 0.7);
  }
  ctx.strokeStyle = `rgba(255, 248, 222, ${(0.34 + Math.max(0, zNorm) * 0.42).toFixed(3)})`;
  ctx.lineWidth = Math.max(0.8, thick * 0.30);
  ctx.stroke();

  // 4. Precision brass planetary cradle collar directly under the planet!
  const cradleR = Math.max(7, arm.planetRadius * 0.48);
  const collarPts: Projected3D[] = [];
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * TAU;
    collarPts.push(
      projectOrreryPoint(
        cosA * rEnd + Math.cos(a) * cradleR,
        hEnd,
        sinA * rEnd + Math.sin(a) * cradleR,
        cam,
      ),
    );
  }
  drawProjectedLoop(ctx, collarPts, true);
  ctx.fillStyle = arm.attached ? '#b58d3e' : 'rgba(56, 232, 226, 0.18)';
  ctx.fill();
  ctx.strokeStyle = arm.attached
    ? 'rgba(255, 242, 196, 0.85)'
    : `rgba(114, 242, 236, ${(0.45 + 0.35 * Math.sin(time * 5.0)).toFixed(3)})`;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Tiny vertical brass pin stem rising 4px into the planet's South Pole
  if (arm.attached) {
    const pole = projectOrreryPoint(cosA * rEnd, arm.planetH - arm.planetRadius * 0.55, sinA * rEnd, cam);
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(pole.x, pole.y);
    ctx.strokeStyle = '#f2d88b';
    ctx.lineWidth = Math.max(1.4, thick * 0.55);
    ctx.stroke();
  }

  ctx.restore();
}

export class OrreryMechanismRenderer {
  private backCanvas: HTMLCanvasElement;
  private frontCanvas: HTMLCanvasElement;
  private backCtx: CanvasRenderingContext2D | null;
  private frontCtx: CanvasRenderingContext2D | null;
  private cssW = 1;
  private cssH = 1;
  private dpr = 1;

  constructor(backCanvas: HTMLCanvasElement, frontCanvas: HTMLCanvasElement) {
    this.backCanvas = backCanvas;
    this.frontCanvas = frontCanvas;
    this.backCtx = backCanvas.getContext('2d');
    this.frontCtx = frontCanvas.getContext('2d');
  }

  resize(backW: number, backH: number, frontW = backW, frontH = backH) {
    this.cssW = Math.max(1, backW);
    this.cssH = Math.max(1, backH);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bpw = Math.max(1, Math.round(this.cssW * this.dpr));
    const bph = Math.max(1, Math.round(this.cssH * this.dpr));
    if (this.backCanvas.width !== bpw || this.backCanvas.height !== bph) {
      this.backCanvas.width = bpw;
      this.backCanvas.height = bph;
    }
    const fw = Math.max(1, frontW);
    const fh = Math.max(1, frontH);
    const fpw = Math.max(1, Math.round(fw * this.dpr));
    const fph = Math.max(1, Math.round(fh * this.dpr));
    if (this.frontCanvas.width !== fpw || this.frontCanvas.height !== fph) {
      this.frontCanvas.width = fpw;
      this.frontCanvas.height = fph;
    }
  }

  clearFront() {
    if (!this.frontCtx) return;
    this.frontCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.frontCtx.clearRect(0, 0, this.frontCanvas.width, this.frontCanvas.height);
  }

  clearAll() {
    if (this.backCtx) {
      this.backCtx.setTransform(1, 0, 0, 1, 0, 0);
      this.backCtx.clearRect(0, 0, this.backCanvas.width, this.backCanvas.height);
    }
    this.clearFront();
  }

  render(
    backCam: OrreryCamera,
    frontCam: OrreryCamera,
    heroClip: { left: number; top: number; width: number; height: number } | null,
    arms: OrreryArmTarget[],
    spinAngle: number,
    time: number,
  ) {
    const bCtx = this.backCtx;
    const fCtx = this.frontCtx;
    if (!bCtx || !fCtx) return;

    const sunR = backCam.shadowR * 0.68;

    // --- PASS 1: BACK LAYER (inside #hero, behind photoreal Sculta planets; clips rear metal behind WebGL2 Sun) ---
    bCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    bCtx.clearRect(0, 0, this.cssW, this.cssH);

    // 1. Glowing cyan-ringed dark turntable plinth base
    drawPlinthBase(bCtx, backCam, time);

    // 2. Elements physically BEHIND the Sun's glowing sphere (clipped outside Sun's opaque circle!)
    bCtx.save();
    bCtx.beginPath();
    bCtx.rect(0, 0, this.cssW, this.cssH);
    bCtx.arc(backCam.cx, backCam.cy, sunR * 0.96, 0, TAU, true);
    bCtx.clip('evenodd');

    // Back half of wide outer brass celestial horizon ring & rear stanchions
    drawOuterCelestialRing(bCtx, backCam, false);

    // Back-side curved brass planetary arms (sorted far-to-near)
    const backArms = arms
      .map((arm) => ({
        arm,
        z: projectOrreryPoint(Math.cos(arm.angle) * arm.ringR, arm.planetH, Math.sin(arm.angle) * arm.ringR, backCam).z,
      }))
      .filter((a) => a.z < 0)
      .sort((a, b) => a.z - b.z);
    for (const item of backArms) {
      drawPlanetaryArm(bCtx, backCam, item.arm, time);
    }

    // Back halves of the twin gilded brass Sun armillary gimbal rings
    drawSunGimbalRing(bCtx, backCam, sunR * 1.38, 0.56, 0.42, spinAngle * 0.72 + time * 0.14, false);
    drawSunGimbalRing(bCtx, backCam, sunR * 1.56, -0.44, -0.52, -spinAngle * 0.55 - time * 0.11, false);
    bCtx.restore();

    // 3. Central stepped brass clockwork gear tower, counter-rotating escapement gears & Sun pedestal
    drawCentralGearTower(bCtx, backCam, spinAngle);

    // 4. Front halves of the twin gilded brass Sun gimbal rings gleaming across the glowing Sun!
    drawSunGimbalRing(bCtx, backCam, sunR * 1.38, 0.56, 0.42, spinAngle * 0.72 + time * 0.14, true);
    drawSunGimbalRing(bCtx, backCam, sunR * 1.56, -0.44, -0.52, -spinAngle * 0.55 - time * 0.11, true);

    // 5. Front-side curved brass planetary arms sweeping smoothly out to foreground planets
    const frontArms = arms
      .map((arm) => ({
        arm,
        z: projectOrreryPoint(Math.cos(arm.angle) * arm.ringR, arm.planetH, Math.sin(arm.angle) * arm.ringR, backCam).z,
      }))
      .filter((a) => a.z >= 0)
      .sort((a, b) => a.z - b.z);
    for (const item of frontArms) {
      drawPlanetaryArm(bCtx, backCam, item.arm, time);
    }

    // --- PASS 2: FRONT HORIZON RIM (viewport fixed layer above planets-gl, clipped cleanly to #hero!) ---
    fCtx.setTransform(1, 0, 0, 1, 0, 0);
    fCtx.clearRect(0, 0, this.frontCanvas.width, this.frontCanvas.height);
    if (!heroClip || heroClip.height <= 0) return;
    fCtx.save();
    fCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    fCtx.beginPath();
    fCtx.rect(heroClip.left, heroClip.top, heroClip.width, heroClip.height);
    fCtx.clip();
    drawOuterCelestialRing(fCtx, frontCam, true);
    fCtx.restore();
  }
}
