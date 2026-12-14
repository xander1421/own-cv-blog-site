// True Heliocentric Keplerian Orbital Mechanics (Kepler's 1st, 2nd & 3rd Laws)
// for the final Hero Dyson Solar System scene:
//   - 1st Law: 6 distinct nested ellipses with the Sun/Dyson Core at focus F (not center)
//   - 2nd Law: Solves Kepler's Equation M = E - e*sin(E) via Newton-Raphson so each planet
//              physically accelerates through perihelion and slows near aphelion
//   - 3rd Law: Mean motion n = k / a^(3/2) so inner worlds orbit faster than outer giants
//   - Mutual 3D inclinations (i), ascending nodes (Omega), and arguments of periapsis (omega)

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

export interface HeroCamera {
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

export interface ProjectedPoint {
  x: number;
  y: number;
  z: number;
  persp: number;
}

export function projectHeroPoint(
  xr: number,
  h: number,
  zr: number,
  cam: HeroCamera,
): ProjectedPoint {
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

export interface KeplerOrbitSpec {
  icon: string;
  /** Semi-major axis as a multiple of maxRingR */
  aFactor: number;
  /** Orbital eccentricity (0 = circle, 0.205 = Mercury) */
  e: number;
  /** Orbital plane inclination relative to ecliptic (radians) */
  inc: number;
  /** Longitude of ascending node Omega (radians) */
  Omega: number;
  /** Argument of periapsis omega (radians) */
  omega: number;
  /** Initial mean anomaly M0 at t=0 (radians) */
  M0: number;
  /** Kepler's 3rd Law mean motion n = k / a^(3/2) (rad/s) */
  meanMotion: number;
  /** Subtle SVG orbit stroke color */
  stroke: string;
  strokeWidth: number;
  dash?: string;
}

const KEPLER_K = 0.22;

function makeSpec(
  icon: string,
  aFactor: number,
  e: number,
  incDeg: number,
  OmegaDeg: number,
  omegaDeg: number,
  M0Deg: number,
  stroke: string,
  strokeWidth: number,
  dash?: string,
): KeplerOrbitSpec {
  return {
    icon,
    aFactor,
    e,
    inc: incDeg * DEG,
    Omega: OmegaDeg * DEG,
    omega: omegaDeg * DEG,
    M0: M0Deg * DEG,
    meanMotion: KEPLER_K / Math.pow(aFactor, 1.5),
    stroke,
    strokeWidth,
    dash,
  };
}

// 6 vast real nested heliocentric orbits ordered inner -> outer (Mercury through Saturn analogs)
// Wide astronomical scale relative to the compact central Dyson-Sun core, with Kepler's 1st/2nd/3rd Laws
export const KEPLER_SPECS: Record<string, KeplerOrbitSpec> = {
  brick:     makeSpec('brick',     0.58, 0.215,  7.0, 185,   14,  42, 'rgba(246, 200, 120, 0.25)', 1.05),
  youtube:   makeSpec('youtube',   0.70, 0.135, -4.2, 210,  118, 225, 'rgba(235, 118,  96, 0.21)', 1.00),
  memory:    makeSpec('memory',    0.81, 0.080,  2.6, 155,  -34, 108, 'rgba(128, 212, 224, 0.22)', 1.05),
  keyboard:  makeSpec('keyboard',  0.93, 0.140, -5.4, 240,  -48, 305, 'rgba( 84, 198, 232, 0.21)', 1.00),
  spotify:   makeSpec('spotify',   1.04, 0.105,  3.8, 170,   24, 148, 'rgba(110, 224, 168, 0.20)', 0.95, '4 5'),
  blackhole: makeSpec('blackhole', 1.16, 0.145, -6.2, 198,  -16, 268, 'rgba(114, 190, 192, 0.25)', 1.05, '2 6'),
};

export const KEPLER_ORDER = ['brick', 'youtube', 'memory', 'keyboard', 'spotify', 'blackhole'] as const;

/** Exact Newton-Raphson solver for Kepler's Equation M = E - e*sin(E). */
export function solveKeplerE(meanAnomaly: number, e: number): number {
  const m = (((meanAnomaly + Math.PI) % TAU) + TAU) % TAU - Math.PI;
  let E = m + e * Math.sin(m) + 0.5 * e * e * Math.sin(2 * m);
  for (let i = 0; i < 4; i++) {
    const f = E - e * Math.sin(E) - m;
    const fp = 1 - e * Math.cos(E);
    E -= f / fp;
  }
  return E;
}

/**
 * 3D heliocentric position (with Sun/Dyson core at the focus `(0, 0, 0)`)
 * at eccentric anomaly `E`. Returns `{ x, h, z }` matching `projectHeroPoint(xr, h, zr, cam)`.
 */
export function keplerPositionAtE(
  spec: KeplerOrbitSpec,
  E: number,
  maxRingR: number,
): { x: number; h: number; z: number } {
  const a = spec.aFactor * maxRingR;
  const b = a * Math.sqrt(1 - spec.e * spec.e);

  // Perifocal ellipse with Sun at focus (0, 0)
  const xOrb = a * (Math.cos(E) - spec.e);
  const zOrb = b * Math.sin(E);

  // 1. Rotate within orbital plane by argument of periapsis (omega)
  const cw = Math.cos(spec.omega);
  const sw = Math.sin(spec.omega);
  const x1 = xOrb * cw - zOrb * sw;
  const z1 = xOrb * sw + zOrb * cw;

  // 2. Tilt orbital plane by inclination (inc) around line of nodes
  const ci = Math.cos(spec.inc);
  const si = Math.sin(spec.inc);
  const h2 = z1 * si;
  const z2 = z1 * ci;

  // 3. Rotate line of nodes in ecliptic plane by longitude of ascending node (Omega)
  const cO = Math.cos(spec.Omega);
  const sO = Math.sin(spec.Omega);
  const x = x1 * cO - z2 * sO;
  const z = x1 * sO + z2 * cO;

  return { x, h: h2, z };
}

/**
 * Current 3D heliocentric position at bounded orbital time `orbitTime` (seconds)
 * plus optional manual drag-spin offset `spinOffset` (radians).
 */
export function keplerPositionAtTime(
  spec: KeplerOrbitSpec,
  orbitTime: number,
  spinOffset: number,
  maxRingR: number,
): { x: number; h: number; z: number; E: number; M: number } {
  const M = (((spec.M0 + orbitTime * spec.meanMotion + spinOffset) % TAU) + TAU) % TAU;
  const E = solveKeplerE(M, spec.e);
  const pos = keplerPositionAtE(spec, E, maxRingR);
  return { ...pos, E, M };
}
