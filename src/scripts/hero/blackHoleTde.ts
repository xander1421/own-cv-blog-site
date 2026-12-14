// Astrophysical Tidal Disruption Event (TDE) & Relativistic Jet Ejection Engine
// Drives the lurking upper-right Relativistic Black Hole in the Hero:
//   1. Idle: 1x1 canvas (0 MiB idle VRAM), uninitialized 2D context until first capture
//   2. Capturing: locks onto a passing planet (or any user-flung planet!) into a logarithmic inspiral
//   3. Eating (Spaghettification): Roche-lobe stretch + braided plasma streams + flat SoA debris pool
//   4. Digesting: vanishes inside Schwarzschild horizon & supercharges photon ring
//   5. Ejecting: twin relativistic polar jets catapult superheated planet + comet tail across arena

const TAU = Math.PI * 2;

export type TdePhase = 'idle' | 'capturing' | 'eating' | 'digesting' | 'ejecting';

export interface BlackHolePlacement {
  heroX: number;
  heroY: number;
  vpX: number;
  vpY: number;
  r: number;
}

export function computeBlackHolePlacement(
  heroRect: DOMRect,
  cxHero: number,
  cyHero: number,
  shadowR: number,
  maxRingR: number,
  isMobile: boolean,
  out?: BlackHolePlacement,
): BlackHolePlacement {
  let heroX: number;
  let heroY: number;
  let r: number;

  if (isMobile) {
    heroX = Math.min(heroRect.width - 52, cxHero + maxRingR * 0.84);
    heroY = Math.max(54, cyHero - maxRingR * 0.68);
    r = Math.max(15, Math.min(shadowR * 0.62, 18));
  } else {
    heroX = Math.min(heroRect.width - Math.max(108, shadowR * 2.2), cxHero + Math.max(maxRingR * 0.86, shadowR * 5.2));
    heroY = Math.max(Math.max(88, shadowR * 1.75), cyHero - Math.max(maxRingR * 0.54, shadowR * 3.1));
    r = Math.max(24, Math.min(shadowR * 0.58, 31));
  }

  const target = out ?? { heroX: 0, heroY: 0, vpX: 0, vpY: 0, r: 0 };
  target.heroX = heroX;
  target.heroY = heroY;
  target.vpX = heroRect.left + heroX;
  target.vpY = heroRect.top + heroY;
  target.r = r;
  return target;
}

export interface TdePlanetSample {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  iconOpacity: number;
  tidalDirX: number;    // +right screen space
  tidalDirY: number;    // +up WebGL local space
  tidalStretch: number; // [0..1]
  tidalHeat: number;    // [0..1]
  extraSpinVel: number;
}

export interface TdeEjectionEvent {
  planetIdx: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tint: [number, number, number];
}

export interface TdeShaderUniforms {
  feed: number;
  jet: number;
  feedCol: [number, number, number];
}

export interface TdeStepResult {
  planetSample: TdePlanetSample | null;
  ejection: TdeEjectionEvent | null;
}

const CAPTURING_DUR = 2.0;
const EATING_DUR = 3.15;
const DIGESTING_DUR = 0.55;
const EJECTING_DUR = 1.15;

// Fixed Struct-of-Arrays pools: 7.5 KiB total RAM, zero per-frame GC allocations
const MAX_PARTICLES = 160;
const P_STRIDE = 11; // x, y, vx, vy, age, maxAge, size, hot, r, g, b
const KIND_INFALL = 0;
const KIND_JET = 1;
const KIND_EMBER = 2;

const MAX_TRAIL = 24;
const T_STRIDE = 3; // x, y, age
const FX_SCALE = 0.65; // soft glowing plasma streams/jets stay silky at 0.65x while cutting active VRAM 2.4x

export class BlackHoleTdeSystem {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null = null;
  private cssW = 1;
  private cssH = 1;
  private bufW = 1;
  private bufH = 1;
  private visible = false;

  public phase: TdePhase = 'idle';
  public phaseAge = 0;
  public targetIdx = -1;
  public targetTint: [number, number, number] = [0.32, 0.92, 0.86];

  private nextEventCooldown = 5.2;

  private startAngle = 0;
  private startRadius = 200;
  private spinSign = 1;

  private feed = 0;
  private jet = 0;
  private feedCol: [number, number, number] = [0.32, 0.92, 0.86];

  public cometPlanetIdx = -1;
  public cometTimer = 0;
  private cometTint: [number, number, number] = [0.32, 0.92, 0.86];
  private trail = new Float32Array(MAX_TRAIL * T_STRIDE);
  private trailCount = 0;

  private pData = new Float32Array(MAX_PARTICLES * P_STRIDE);
  private pKind = new Uint8Array(MAX_PARTICLES);
  private pCount = 0;
  private spawnAccum = 0;
  private emberAccum = 0;

  private eatenX = 0;
  private eatenY = 0;
  private eatenStretch = 0;
  private eatenHeat = 0;

  // Reusable return objects (zero heap allocations per tick)
  private shaderUniforms: TdeShaderUniforms = { feed: 0, jet: 0, feedCol: this.feedCol };
  private planetSampleBuf: TdePlanetSample = {
    x: 0,
    y: 0,
    scale: 1,
    opacity: 1,
    iconOpacity: 1,
    tidalDirX: 1,
    tidalDirY: 0,
    tidalStretch: 0,
    tidalHeat: 0,
    extraSpinVel: 0,
  };
  private ejectionBuf: TdeEjectionEvent = {
    planetIdx: -1,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    tint: [0.32, 0.92, 0.86],
  };
  private stepResult: TdeStepResult = { planetSample: null, ejection: null };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.canvas.width = 1;
    this.canvas.height = 1;
    this.canvas.style.display = 'none';
  }

  public resize(cssW: number, cssH: number) {
    this.cssW = Math.max(1, Math.round(cssW));
    this.cssH = Math.max(1, Math.round(cssH));
    this.bufW = Math.max(1, Math.round(this.cssW * FX_SCALE));
    this.bufH = Math.max(1, Math.round(this.cssH * FX_SCALE));
    // Keep canvas shrunk at 1x1 while idle so idle VRAM is 4 bytes
    if (this.visible) {
      if (this.canvas.width !== this.bufW || this.canvas.height !== this.bufH) {
        this.canvas.width = this.bufW;
        this.canvas.height = this.bufH;
      }
    }
  }

  public clear() {
    if (this.visible || this.canvas.width > 1 || this.canvas.height > 1) {
      // Shrink backing store to 1x1 to release Canvas2D framebuffer VRAM immediately
      this.canvas.width = 1;
      this.canvas.height = 1;
      this.canvas.style.display = 'none';
      this.visible = false;
    }
  }

  public isActive(): boolean {
    return this.phase !== 'idle' || this.cometTimer > 0 || this.pCount > 0 || this.feed > 0.005 || this.jet > 0.005;
  }

  public getShaderUniforms(): TdeShaderUniforms {
    this.shaderUniforms.feed = this.feed;
    this.shaderUniforms.jet = this.jet;
    return this.shaderUniforms;
  }

  public startCapture(
    planetIdx: number,
    px: number,
    py: number,
    tint: [number, number, number],
    bh: BlackHolePlacement,
  ) {
    this.targetIdx = planetIdx;
    this.targetTint[0] = tint[0];
    this.targetTint[1] = tint[1];
    this.targetTint[2] = tint[2];
    this.feedCol[0] = tint[0];
    this.feedCol[1] = tint[1];
    this.feedCol[2] = tint[2];
    this.phase = 'capturing';
    this.phaseAge = 0;

    const dx = px - bh.vpX;
    const dy = py - bh.vpY;
    this.startAngle = Math.atan2(dy, dx);
    this.startRadius = Math.max(bh.r * 1.9, Math.hypot(dx, dy));
    this.spinSign = 1;
    this.eatenX = px;
    this.eatenY = py;
  }

  public shouldTryAutoCapture(): boolean {
    return this.phase === 'idle' && this.nextEventCooldown <= 0;
  }

  private addParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    maxAge: number,
    size: number,
    hot: number,
    r: number,
    g: number,
    b: number,
    kind: number,
  ) {
    if (this.pCount >= MAX_PARTICLES) return;
    const o = this.pCount * P_STRIDE;
    const d = this.pData;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = vx;
    d[o + 3] = vy;
    d[o + 4] = 0;
    d[o + 5] = maxAge;
    d[o + 6] = size;
    d[o + 7] = hot;
    d[o + 8] = r;
    d[o + 9] = g;
    d[o + 10] = b;
    this.pKind[this.pCount] = kind;
    this.pCount++;
  }

  private removeParticle(idx: number) {
    const last = this.pCount - 1;
    if (idx !== last) {
      const dst = idx * P_STRIDE;
      const src = last * P_STRIDE;
      const d = this.pData;
      for (let k = 0; k < P_STRIDE; k++) d[dst + k] = d[src + k];
      this.pKind[idx] = this.pKind[last];
    }
    this.pCount = last;
  }

  private pushTrail(x: number, y: number) {
    const tr = this.trail;
    const nextCount = Math.min(MAX_TRAIL, this.trailCount + 1);
    for (let i = nextCount - 1; i > 0; i--) {
      const dst = i * T_STRIDE;
      const src = (i - 1) * T_STRIDE;
      tr[dst] = tr[src];
      tr[dst + 1] = tr[src + 1];
      tr[dst + 2] = tr[src + 2];
    }
    tr[0] = x;
    tr[1] = y;
    tr[2] = 0;
    this.trailCount = nextCount;
  }

  public step(
    dt: number,
    bh: BlackHolePlacement,
    sunVpX: number,
    sunVpY: number,
    cometX: number,
    cometY: number,
    hasCometPos: boolean,
    paused: boolean,
  ): TdeStepResult {
    this.stepResult.ejection = null;
    if (paused) {
      this.stepResult.planetSample = this.computePlanetSample(bh);
      return this.stepResult;
    }

    if (this.phase === 'idle') {
      this.nextEventCooldown -= dt;
      this.feed = Math.max(0, this.feed - dt * 1.4);
      this.jet = Math.max(0, this.jet - dt * 2.2);
    } else {
      this.phaseAge += dt;

      if (this.phase === 'capturing') {
        const u = Math.min(1, this.phaseAge / CAPTURING_DUR);
        this.feed = Math.max(this.feed, u * 0.45);
        this.jet = Math.max(0, this.jet - dt * 2.5);
        this.spawnTidalDebris(dt, bh, 18 + u * 35, u * 0.45);
        if (this.phaseAge >= CAPTURING_DUR) {
          this.phase = 'eating';
          this.phaseAge = 0;
        }
      } else if (this.phase === 'eating') {
        const u = Math.min(1, this.phaseAge / EATING_DUR);
        this.feed = 0.45 + Math.pow(u, 0.85) * 0.55;
        this.jet = 0;
        this.spawnTidalDebris(dt, bh, 48 + Math.sin(u * Math.PI) * 52, 0.45 + u * 0.55);
        if (this.phaseAge >= EATING_DUR) {
          this.phase = 'digesting';
          this.phaseAge = 0;
        }
      } else if (this.phase === 'digesting') {
        const u = Math.min(1, this.phaseAge / DIGESTING_DUR);
        this.feed = 1.0;
        this.jet = Math.pow(u, 2.2) * 0.35;
        if (this.phaseAge >= DIGESTING_DUR) {
          this.phase = 'ejecting';
          this.phaseAge = 0;
          this.jet = 1.0;
          this.feed = 0.95;

          const toSunX = sunVpX - bh.vpX;
          const toSunY = sunVpY - bh.vpY;
          const baseAng = Math.atan2(toSunY, toSunX) + (Math.random() - 0.45) * 0.48;
          const speed = bh.r > 20 ? 840 + Math.random() * 190 : 520 + Math.random() * 140;
          const dirX = Math.cos(baseAng);
          const dirY = Math.sin(baseAng);
          const launchX = bh.vpX + dirX * (bh.r * 1.35);
          const launchY = bh.vpY + dirY * (bh.r * 1.35);

          const ej = this.ejectionBuf;
          ej.planetIdx = this.targetIdx;
          ej.x = launchX;
          ej.y = launchY;
          ej.vx = dirX * speed;
          ej.vy = dirY * speed;
          ej.tint[0] = this.targetTint[0];
          ej.tint[1] = this.targetTint[1];
          ej.tint[2] = this.targetTint[2];
          this.stepResult.ejection = ej;

          this.cometPlanetIdx = this.targetIdx;
          this.cometTimer = 2.65;
          this.cometTint[0] = this.targetTint[0];
          this.cometTint[1] = this.targetTint[1];
          this.cometTint[2] = this.targetTint[2];
          this.trailCount = 0;
          this.pushTrail(launchX, launchY);
          this.spawnJetBurst(bh, dirX, dirY);
          this.targetIdx = -1;
        }
      } else if (this.phase === 'ejecting') {
        const u = Math.min(1, this.phaseAge / EJECTING_DUR);
        this.jet = Math.pow(1 - u, 1.85);
        this.feed = Math.max(0, (1 - u) * 0.92);
        if (this.phaseAge >= EJECTING_DUR) {
          this.phase = 'idle';
          this.phaseAge = 0;
          this.jet = 0;
          this.feed = 0;
          this.nextEventCooldown = 13.0 + Math.random() * 8.0;
        }
      }
    }

    if (this.cometTimer > 0) {
      this.cometTimer = Math.max(0, this.cometTimer - dt);
      if (hasCometPos) {
        this.pushTrail(cometX, cometY);
        this.emberAccum += dt * (20 * Math.min(1, this.cometTimer / 1.4));
        const cr = this.cometTint[0];
        const cg = this.cometTint[1];
        const cb = this.cometTint[2];
        while (this.emberAccum >= 1) {
          this.emberAccum -= 1;
          const a = Math.random() * TAU;
          const sp = 25 + Math.random() * 85;
          this.addParticle(
            cometX + (Math.random() - 0.5) * 14,
            cometY + (Math.random() - 0.5) * 14,
            Math.cos(a) * sp,
            Math.sin(a) * sp,
            0.45 + Math.random() * 0.45,
            1.4 + Math.random() * 2.4,
            Math.min(1, this.cometTimer * 0.5),
            cr,
            cg,
            cb,
            KIND_EMBER,
          );
        }
      }
      const tr = this.trail;
      let keep = 0;
      for (let i = 0; i < this.trailCount; i++) {
        const o = i * T_STRIDE;
        const age = tr[o + 2] + dt;
        if (age <= 0.42) {
          tr[o + 2] = age;
          keep = i + 1;
        } else {
          break; // trail is strictly sorted youngest -> oldest
        }
      }
      this.trailCount = keep;
      if (this.cometTimer <= 0) {
        this.cometPlanetIdx = -1;
        this.trailCount = 0;
      }
    }

    if (this.pCount > 0) {
      this.stepParticles(dt, bh);
    }

    const sample = this.computePlanetSample(bh);
    if (sample) {
      this.eatenX = sample.x;
      this.eatenY = sample.y;
      this.eatenStretch = sample.tidalStretch;
      this.eatenHeat = sample.tidalHeat;
    }

    this.stepResult.planetSample = sample;
    return this.stepResult;
  }

  private computePlanetSample(bh: BlackHolePlacement): TdePlanetSample | null {
    if (this.targetIdx < 0) return null;
    if (this.phase !== 'capturing' && this.phase !== 'eating' && this.phase !== 'digesting') {
      return null;
    }

    const out = this.planetSampleBuf;
    const rocheR = bh.r * 2.55;

    if (this.phase === 'capturing') {
      const u = Math.min(1, this.phaseAge / CAPTURING_DUR);
      const ease = u * u * (3 - 2 * u);
      const r = this.startRadius + (rocheR - this.startRadius) * ease;
      const theta = this.startAngle + this.spinSign * (u * u * 1.45);
      const x = bh.vpX + Math.cos(theta) * r;
      const y = bh.vpY + Math.sin(theta) * r;
      const dx = bh.vpX - x;
      const dy = bh.vpY - y;
      const len = Math.max(0.001, Math.hypot(dx, dy));
      out.x = x;
      out.y = y;
      out.scale = 1.0 - ease * 0.08;
      out.opacity = 1.0;
      out.iconOpacity = Math.max(0, 1 - u * 1.25);
      out.tidalDirX = dx / len;
      out.tidalDirY = -dy / len;
      out.tidalStretch = Math.pow(u, 1.6) * 0.38;
      out.tidalHeat = Math.pow(u, 1.4) * 0.42;
      out.extraSpinVel = 3.5 + u * 9.0;
      return out;
    }

    if (this.phase === 'eating') {
      const u = Math.min(1, this.phaseAge / EATING_DUR);
      const r = rocheR * Math.pow(1 - u, 1.38);
      const theta = this.startAngle + this.spinSign * (1.45 + Math.pow(u, 1.35) * TAU * 1.35);
      const x = bh.vpX + Math.cos(theta) * r;
      const y = bh.vpY + Math.sin(theta) * r;
      const dx = bh.vpX - x;
      const dy = bh.vpY - y;
      const len = Math.max(0.001, Math.hypot(dx, dy));
      out.x = x;
      out.y = y;
      out.scale = Math.max(0.10, 0.92 * (1 - Math.pow(u, 1.65) * 0.88));
      out.opacity = u < 0.82 ? 1.0 : Math.max(0, 1 - (u - 0.82) / 0.18);
      out.iconOpacity = 0;
      out.tidalDirX = dx / len;
      out.tidalDirY = -dy / len;
      out.tidalStretch = 0.38 + Math.pow(u, 0.8) * 0.62;
      out.tidalHeat = 0.42 + Math.pow(u, 0.7) * 0.58;
      out.extraSpinVel = 12.5 + u * 24.0;
      return out;
    }

    out.x = bh.vpX;
    out.y = bh.vpY;
    out.scale = 0.05;
    out.opacity = 0;
    out.iconOpacity = 0;
    out.tidalDirX = 1;
    out.tidalDirY = 0;
    out.tidalStretch = 1;
    out.tidalHeat = 1;
    out.extraSpinVel = 0;
    return out;
  }

  private spawnTidalDebris(dt: number, bh: BlackHolePlacement, rate: number, intensity: number) {
    this.spawnAccum += dt * rate;
    const dx = bh.vpX - this.eatenX;
    const dy = bh.vpY - this.eatenY;
    const dist = Math.max(12, Math.hypot(dx, dy));
    const nx = dx / dist;
    const ny = dy / dist;
    const tx = -ny * this.spinSign;
    const ty = nx * this.spinSign;
    const tr = this.targetTint[0];
    const tg = this.targetTint[1];
    const tb = this.targetTint[2];

    while (this.spawnAccum >= 1) {
      this.spawnAccum -= 1;
      if (this.pCount >= MAX_PARTICLES) break;

      const isL1 = Math.random() < 0.80;
      const lobeSign = isL1 ? 1 : -0.75;
      const spread = (Math.random() - 0.5) * (12 + 10 * (1 - intensity));
      const sx = this.eatenX + nx * lobeSign * (10 + Math.random() * 14) + tx * spread;
      const sy = this.eatenY + ny * lobeSign * (10 + Math.random() * 14) + ty * spread;

      const orbitalV = Math.sqrt(Math.max(40, (bh.r * 5800) / Math.max(dist, bh.r * 1.1))) * (0.72 + Math.random() * 0.36);
      const infallV = (isL1 ? 1.0 : -0.25) * (75 + intensity * 145);

      this.addParticle(
        sx,
        sy,
        tx * orbitalV + nx * infallV + (Math.random() - 0.5) * 35,
        ty * orbitalV + ny * infallV + (Math.random() - 0.5) * 35,
        0.75 + Math.random() * 0.95,
        1.3 + Math.random() * 2.5,
        isL1 ? 0.35 + Math.random() * 0.55 : Math.random() * 0.25,
        tr,
        tg,
        tb,
        KIND_INFALL,
      );
    }
  }

  private spawnJetBurst(bh: BlackHolePlacement, ejectDx: number, ejectDy: number) {
    const roll = -0.62;
    const jx = -Math.sin(roll);
    const jy = -Math.cos(roll);
    const tr = this.targetTint[0];
    const tg = this.targetTint[1];
    const tb = this.targetTint[2];

    for (let i = 0; i < 44; i++) {
      const sign = i < 26 ? 1 : -1;
      const cone = (Math.random() - 0.5) * 0.30;
      const ax = i < 16 ? ejectDx : jx * sign;
      const ay = i < 16 ? ejectDy : jy * sign;
      const ca = Math.cos(cone);
      const sa = Math.sin(cone);
      const dx = ax * ca - ay * sa;
      const dy = ax * sa + ay * ca;
      const speed = 260 + Math.random() * 760;

      this.addParticle(
        bh.vpX + dx * (bh.r * 0.95),
        bh.vpY + dy * (bh.r * 0.95),
        dx * speed,
        dy * speed,
        0.42 + Math.random() * 0.55,
        1.5 + Math.random() * 2.8,
        0.65 + Math.random() * 0.35,
        tr,
        tg,
        tb,
        KIND_JET,
      );
    }
  }

  private stepParticles(dt: number, bh: BlackHolePlacement) {
    const GM = bh.r * 9200;
    const dragInfall = Math.exp(-dt * 0.65);
    const dampJet = Math.exp(-dt * 1.8);
    const dampEmber = Math.exp(-dt * 2.6);
    const minD2 = bh.r * bh.r * 0.9;
    const swallowR = bh.r * 0.86;
    const d = this.pData;

    for (let i = this.pCount - 1; i >= 0; i--) {
      const o = i * P_STRIDE;
      const age = d[o + 4] + dt;
      if (age >= d[o + 5]) {
        this.removeParticle(i);
        continue;
      }
      d[o + 4] = age;

      const kind = this.pKind[i];
      if (kind === KIND_INFALL) {
        const dx = bh.vpX - d[o];
        const dy = bh.vpY - d[o + 1];
        const d2 = dx * dx + dy * dy;
        const dist = Math.sqrt(d2);
        if (dist < swallowR) {
          this.removeParticle(i);
          continue;
        }
        const invR2 = GM / (d2 > minD2 ? d2 : minD2);
        const vx = (d[o + 2] + (dx / dist) * invR2 * dt) * dragInfall;
        const vy = (d[o + 3] + (dy / dist) * invR2 * dt) * dragInfall;
        d[o + 2] = vx;
        d[o + 3] = vy;
        d[o] += vx * dt;
        d[o + 1] += vy * dt;
        d[o + 7] = Math.min(1, d[o + 7] + dt * 0.85);
      } else {
        const damp = kind === KIND_JET ? dampJet : dampEmber;
        const vx = d[o + 2] * damp;
        const vy = d[o + 3] * damp;
        d[o + 2] = vx;
        d[o + 3] = vy;
        d[o] += vx * dt;
        d[o + 1] += vy * dt;
      }
    }
  }

  public render(bh: BlackHolePlacement, offscreen: boolean) {
    if (offscreen || !this.isActive()) {
      this.clear();
      return;
    }

    if (!this.visible) {
      this.visible = true;
      if (this.canvas.width !== this.bufW || this.canvas.height !== this.bufH) {
        this.canvas.width = this.bufW;
        this.canvas.height = this.bufH;
      }
      this.canvas.style.display = '';
    }

    if (!this.ctx) {
      this.ctx = this.canvas.getContext('2d');
      if (!this.ctx) return;
    }
    const ctx = this.ctx;

    ctx.setTransform(FX_SCALE, 0, 0, FX_SCALE, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    ctx.globalCompositeOperation = 'lighter';

    // Twin collimated relativistic polar plasma jets + expanding horizon shock ring on ejection!
    if (this.jet > 0.005) {
      this.drawRelativisticJets(ctx, bh);
    }

    if ((this.phase === 'capturing' || this.phase === 'eating') && this.targetIdx >= 0) {
      const strength = this.phase === 'capturing'
        ? Math.min(1, this.phaseAge / CAPTURING_DUR) * 0.65
        : 0.65 + 0.35 * Math.sin(Math.min(1, this.phaseAge / EATING_DUR) * Math.PI);
      this.drawTidalRibbon(ctx, bh, strength);
    }

    if (this.trailCount >= 2 && this.cometTimer > 0) {
      this.drawCometTrail(ctx);
    }

    const d = this.pData;
    ctx.lineCap = 'round';
    for (let i = 0; i < this.pCount; i++) {
      const o = i * P_STRIDE;
      const life = 1 - d[o + 4] / d[o + 5];
      const kind = this.pKind[i];
      const alpha = Math.min(1, life * 1.4) * (kind === KIND_EMBER ? 0.65 : 0.88);
      if (alpha <= 0.01) continue;

      const hot = d[o + 7];
      const invHot = 1 - hot;
      const r = (d[o + 8] * invHot + hot) * 255 | 0;
      const g = (d[o + 9] * invHot + 0.90 * hot) * 255 | 0;
      const b = (d[o + 10] * invHot + 0.65 * hot) * 255 | 0;

      const x = d[o];
      const y = d[o + 1];
      const vx = d[o + 2];
      const vy = d[o + 3];
      const size = d[o + 6];
      const speed = Math.hypot(vx, vy);
      if (speed > 45) {
        const tailLen = Math.min(kind === KIND_JET ? 32 : 18, speed * 0.032);
        const invSpd = tailLen / speed;
        ctx.strokeStyle = `rgba(${r},${g},${b},${alpha.toFixed(2)})`;
        ctx.lineWidth = size * (0.65 + 0.35 * life);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - vx * invSpd, y - vy * invSpd);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(x, y, size * life, 0, TAU);
        ctx.fill();
      }
    }

    ctx.globalCompositeOperation = 'source-over';
  }

  private drawRelativisticJets(ctx: CanvasRenderingContext2D, bh: BlackHolePlacement) {
    const j = this.jet;
    // Aligned with Black Hole spin roll (-0.62 rad -> fires diagonally across solar system)
    const roll = -0.62;
    const jx = -Math.sin(roll);
    const jy = -Math.cos(roll); // DOM Y downward
    const reach = bh.r * (7.5 + j * 14.5);

    const r0 = Math.min(255, ((this.feedCol[0] * 0.55 + 0.45) * 255) | 0);
    const g0 = Math.min(255, ((this.feedCol[1] * 0.45 + 0.55) * 255) | 0);
    const b0 = Math.min(255, ((this.feedCol[2] * 0.45 + 0.55) * 255) | 0);

    // Draw both polar cones (sheath + incandescent core)
    for (let dir = -1; dir <= 1; dir += 2) {
      const sx = bh.vpX + jx * dir * (bh.r * 0.95);
      const sy = bh.vpY + jy * dir * (bh.r * 0.95);
      const ex = bh.vpX + jx * dir * reach;
      const ey = bh.vpY + jy * dir * reach;

      const grad = ctx.createLinearGradient(sx, sy, ex, ey);
      grad.addColorStop(0, `rgba(${r0},${g0},${b0},${(j * 0.82).toFixed(2)})`);
      grad.addColorStop(0.35, `rgba(${r0},${g0},${b0},${(j * 0.42).toFixed(2)})`);
      grad.addColorStop(1, `rgba(${r0},${g0},${b0},0)`);

      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(8, bh.r * (0.65 + j * 0.65));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      const coreGrad = ctx.createLinearGradient(sx, sy, ex, ey);
      coreGrad.addColorStop(0, `rgba(255,252,240,${Math.min(1, j * 1.15).toFixed(2)})`);
      coreGrad.addColorStop(0.42, `rgba(220,250,255,${(j * 0.58).toFixed(2)})`);
      coreGrad.addColorStop(1, 'rgba(220,250,255,0)');

      ctx.strokeStyle = coreGrad;
      ctx.lineWidth = Math.max(3, bh.r * (0.20 + j * 0.22));
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }

    // Expanding relativistic horizon shock ring flash
    const shockR = bh.r * (1.2 + (1 - j) * 5.2);
    const shockA = j * j * 0.85;
    if (shockA > 0.01) {
      ctx.strokeStyle = `rgba(${r0},${g0},${b0},${(shockA * 0.72).toFixed(2)})`;
      ctx.lineWidth = Math.max(5, bh.r * 0.42 * j);
      ctx.beginPath();
      ctx.arc(bh.vpX, bh.vpY, shockR, 0, TAU);
      ctx.stroke();

      ctx.strokeStyle = `rgba(245,252,255,${(shockA * 0.92).toFixed(2)})`;
      ctx.lineWidth = Math.max(2, bh.r * 0.14 * j);
      ctx.beginPath();
      ctx.arc(bh.vpX, bh.vpY, shockR, 0, TAU);
      ctx.stroke();
    }
  }

  private drawTidalRibbon(ctx: CanvasRenderingContext2D, bh: BlackHolePlacement, strength: number) {
    const dx = this.eatenX - bh.vpX;
    const dy = this.eatenY - bh.vpY;
    const startR = Math.hypot(dx, dy);
    if (startR < bh.r * 0.85) return;

    const startAng = Math.atan2(dy, dx);
    const r0 = (this.targetTint[0] * 255) | 0;
    const g0 = (this.targetTint[1] * 255) | 0;
    const b0 = (this.targetTint[2] * 255) | 0;
    const r1 = Math.min(255, r0 + 75);
    const g1 = Math.min(255, g0 + 55);
    const b1 = Math.min(255, b0 + 35);

    ctx.lineCap = 'round';
    for (let strand = 0; strand < 3; strand++) {
      const steps = 32;
      const wrapTurns = 0.85 + strand * 0.32 + this.eatenStretch * 0.55;
      const radialJitter = (strand - 1) * 4.5 * (1 - this.eatenHeat * 0.4);

      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const r = Math.max(bh.r * 0.96, startR * Math.pow(1 - f, 0.82) + radialJitter * Math.sin(f * Math.PI));
        const ang = startAng + this.spinSign * f * TAU * wrapTurns;
        const px = bh.vpX + Math.cos(ang) * r;
        const py = bh.vpY + Math.sin(ang) * r;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }

      const grad = ctx.createLinearGradient(this.eatenX, this.eatenY, bh.vpX, bh.vpY);
      const aBase = strength * (strand === 1 ? 0.62 : 0.34);
      grad.addColorStop(0, `rgba(${r0},${g0},${b0},${(aBase * 0.95).toFixed(2)})`);
      grad.addColorStop(0.55, `rgba(${r1},${g1},${b1},${(aBase * 0.85).toFixed(2)})`);
      grad.addColorStop(1, `rgba(255,235,185,${(aBase * 1.1).toFixed(2)})`);

      ctx.strokeStyle = grad;
      ctx.lineWidth = strand === 1 ? 3.2 * strength + 1.1 : 1.6 * strength + 0.6;
      ctx.stroke();
    }
  }

  private drawCometTrail(ctx: CanvasRenderingContext2D) {
    const fade = Math.min(1, this.cometTimer / 1.4);
    const r0 = (this.cometTint[0] * 255) | 0;
    const g0 = (this.cometTint[1] * 255) | 0;
    const b0 = (this.cometTint[2] * 255) | 0;
    const tr = this.trail;
    const n = this.trailCount;

    ctx.lineCap = 'round';
    for (let i = 0; i < n - 1; i++) {
      const oA = i * T_STRIDE;
      const oB = (i + 1) * T_STRIDE;
      const t = 1 - i / (n - 1);
      const alpha = t * t * fade * 0.72;
      if (alpha < 0.01) continue;

      ctx.strokeStyle = `rgba(${r0},${g0},${b0},${(alpha * 0.65).toFixed(2)})`;
      ctx.lineWidth = 2 + t * 18 * fade;
      ctx.beginPath();
      ctx.moveTo(tr[oA], tr[oA + 1]);
      ctx.lineTo(tr[oB], tr[oB + 1]);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255,238,195,${(alpha * 0.85).toFixed(2)})`;
      ctx.lineWidth = 1 + t * 6.5 * fade;
      ctx.beginPath();
      ctx.moveTo(tr[oA], tr[oA + 1]);
      ctx.lineTo(tr[oB], tr[oB + 1]);
      ctx.stroke();
    }
  }
}
