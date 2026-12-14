// Pure WebGL2 0-KB analytic ray-traced photoreal planet renderer for the Hero black hole orbit.
// Zero external mesh downloads (instant ready on frame 0 -> optimal LCP).
// Renders exact smooth mathematical spheres & oblate spheroids with:
//   - True black-hole accretion-disk solar day/night terminator lighting
//   - Rayleigh atmospheric Fresnel limb scatter + soft outer atmosphere glow
//   - Analytic paper-thin concentric Saturn & Uranus ring systems with Cassini/Encke gaps
//   - True analytic ring-on-planet and planet-on-ring umbra shadows
//   - Procedural bump-mapped terrain: gas-giant jet streams, Mars canyons, Europa ice lineae,
//     lunar Voronoi impact craters, Earth-like continents + specular oceans + drifting cloud deck
//     + real analytic 3D orbiting Moon
//   - Curved event-horizon eclipse masking behind the black hole shadow

export interface PlanetRenderItem {
  icon: string;
  px: number;
  py: number;
  z1: number;
  zNorm: number;
  scale: number;
  spinAngle: number;
  hovered: boolean;
  opacity: number;
  isBehind: boolean;
  hitFlash?: number;       // [0..1] brief luminous rim flash on collision
  tidalDirX?: number;      // unit X pointing toward Black Hole in screen space (+right)
  tidalDirY?: number;      // unit Y pointing toward Black Hole in GL space (+up)
  tidalStretch?: number;   // [0..1] spaghettification elongation along tidal axis
  tidalHeat?: number;      // [0..1] molten crust fracturing & ablation glow
}

export interface ImpactRing {
  x: number;
  y: number;
  progress: number; // [0..1]
  maxRadiusPx: number;
  color: [number, number, number];
}

export interface BackdropInfo {
  canvas: HTMLCanvasElement;
  heroW: number;
  heroH: number;
  skyOffsetX: number;
  skyOffsetY: number;
  dirty: boolean;
}

interface PlanetConfig {
  typeId: number;       // 0=Saturn/Chatter, 1=Neptune/Kayber, 2=Mars/YouTube, 3=Europa/Hindsight, 4=Mercury/Brick, 5=ExoEarth+Moon/Spotify
  flat: number;         // polar flattening (1.0 = sphere, 0.90 = Saturn oblate)
  radiusScale: number;  // relative visual core radius
  quadScale: number;    // billboard half-extent in core-radius units (fits rings / moon / atmosphere)
  tiltX: number;        // axial obliquity X
  tiltZ: number;        // axial roll Z
  spinRate: number;     // axial rotation speed
  invTilt: Float32Array; // precomputed constant 3x3 inverse tilt matrix (zero per-frame alloc)
}

// Inverse tilt matrix (transpose of Rz * Rx) to transform view ray into planet equatorial frame
function makeInvTiltMat3(rx: number, rz: number): Float32Array {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  return new Float32Array([
    cz,      -sz * cx,  sz * sx,
    sz,       cz * cx, -cz * sx,
    0,        sx,       cx,
  ]);
}

const PLANET_CONFIGS: Record<string, PlanetConfig> = {
  blackhole: {
    typeId: 0, // Chatter: Teal-Ivory Saturnian Gas Giant + Cassini/Encke rings
    flat: 0.90,
    radiusScale: 0.92,
    quadScale: 2.50,
    tiltX: 0.42,
    tiltZ: -0.26,
    spinRate: 0.30,
    invTilt: makeInvTiltMat3(0.42, -0.26),
  },
  keyboard: {
    typeId: 1, // Kayber: Electric-Cyan Neptune/Uranus Ice Giant + gossamer tilted ring
    flat: 0.95,
    radiusScale: 0.96,
    quadScale: 2.05,
    tiltX: 0.34,
    tiltZ: 0.24,
    spinRate: 0.36,
    invTilt: makeInvTiltMat3(0.34, 0.24),
  },
  youtube: {
    typeId: 2, // YouTube: Crimson Mars / Volcanic Terrestrial World
    flat: 1.0,
    radiusScale: 0.96,
    quadScale: 1.40,
    tiltX: 0.28,
    tiltZ: -0.18,
    spinRate: 0.28,
    invTilt: makeInvTiltMat3(0.28, -0.18),
  },
  memory: {
    typeId: 3, // Hindsight: Pale-Cyan Europa Cryo-Ice Moon with tectonic lineae
    flat: 1.0,
    radiusScale: 0.92,
    quadScale: 1.40,
    tiltX: 0.24,
    tiltZ: 0.16,
    spinRate: 0.32,
    invTilt: makeInvTiltMat3(0.24, 0.16),
  },
  brick: {
    typeId: 4, // Brick 9999: Warm-Gold Mercury / Lunar Cratered World
    flat: 1.0,
    radiusScale: 0.94,
    quadScale: 1.35,
    tiltX: 0.22,
    tiltZ: -0.20,
    spinRate: 0.22,
    invTilt: makeInvTiltMat3(0.22, -0.20),
  },
  spotify: {
    typeId: 5, // Spotify: Emerald-Ocean Earth-like Exoplanet + drifting clouds + orbiting Moon
    flat: 1.0,
    radiusScale: 0.95,
    quadScale: 2.20,
    tiltX: 0.32,
    tiltZ: 0.22,
    spinRate: 0.34,
    invTilt: makeInvTiltMat3(0.32, 0.22),
  },
};

const VERT_SRC = `#version 300 es
precision highp float;

const vec2 QUAD[6] = vec2[6](
  vec2(-1.0, -1.0), vec2( 1.0, -1.0), vec2( 1.0,  1.0),
  vec2(-1.0, -1.0), vec2( 1.0,  1.0), vec2(-1.0,  1.0)
);

uniform vec2 uViewport;
uniform vec2 uCenter;
uniform float uRadiusPx;
uniform float uQuadScale;

out vec2 vLocal;
out vec2 vScreenPx;

void main() {
  vec2 q = QUAD[gl_VertexID] * uQuadScale;
  vec2 screenPx = uCenter + vec2(q.x, -q.y) * uRadiusPx;
  vec2 ndc = (screenPx / uViewport) * 2.0 - 1.0;
  ndc.y = -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
  vLocal = q;
  vScreenPx = screenPx;
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vLocal;
in vec2 vScreenPx;

uniform int uType;
uniform float uFlat;
uniform float uSpin;
uniform mat3 uInvTilt;
uniform vec3 uLightDir;
uniform vec2 uHoleCenter;
uniform float uShadowR;
uniform float uIsBehind;
uniform float uOpacity;
uniform float uHover;
uniform float uHitFlash;
uniform vec3 uRingTint;
uniform vec4 uTidal; // xy = unit dir to BH (+x right, +y up), z = stretch [0..1], w = molten tidal heat [0..1]

out vec4 fragColor;

// --- Compact deterministic 3D noise & Voronoi crater/fracture primitives ---
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0, 0, 0)), n100 = hash31(i + vec3(1, 0, 0));
  float n010 = hash31(i + vec3(0, 1, 0)), n110 = hash31(i + vec3(1, 1, 0));
  float n001 = hash31(i + vec3(0, 0, 1)), n101 = hash31(i + vec3(1, 0, 1));
  float n011 = hash31(i + vec3(0, 1, 1)), n111 = hash31(i + vec3(1, 1, 1));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}

float fbm4(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise3(p);
    p = p * 2.06 + vec3(13.1, 7.7, 19.3);
    a *= 0.49;
  }
  return v;
}

float ridged3(vec3 p) {
  float v = 0.0;
  float a = 0.55;
  for (int i = 0; i < 3; i++) {
    float n = 1.0 - abs(noise3(p) * 2.0 - 1.0);
    v += a * n * n;
    p = p * 2.18 + vec3(5.3, 11.7, 2.9);
    a *= 0.48;
  }
  return v;
}

// Voronoi crater distance -> returns (closestDist, secondDist)
vec2 voronoi3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      for (int z = -1; z <= 1; z++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 o = hash33(i + g) * 0.78 + 0.11;
        vec3 r = g + o - f;
        float d = dot(r, r);
        if (d < d1) { d2 = d1; d1 = d; }
        else if (d < d2) { d2 = d; }
      }
    }
  }
  return vec2(sqrt(d1), sqrt(d2));
}

mat3 rotY(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
}

// Analytic ray vs oblate spheroid (x^2 + (y/flat)^2 + z^2 = 1)
// Returns (tNear, disc) where disc < 0 means miss
vec2 intersectSpheroid(vec3 ro, vec3 rd, float flatY) {
  vec3 invS = vec3(1.0, 1.0 / flatY, 1.0);
  vec3 sro = ro * invS;
  vec3 srd = rd * invS;
  float a = dot(srd, srd);
  float b = dot(sro, srd);
  float c = dot(sro, sro) - 1.0;
  float h = b * b - a * c;
  if (h < 0.0) return vec2(-1.0, h);
  float t = (-b - sqrt(h)) / a;
  return vec2(t, h);
}

// Analytic ray vs sphere at center c with radius r
vec2 intersectSphere(vec3 ro, vec3 rd, vec3 center, float r) {
  vec3 oc = ro - center;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - r * r;
  float h = b * b - c;
  if (h < 0.0) return vec2(-1.0, h);
  return vec2(-b - sqrt(h), h);
}

// Ring density & color at radius r in planet's equatorial plane
vec4 sampleRing(float r, int pType) {
  if (pType == 0) {
    // Saturnian multi-band teal-ivory ring system with real Cassini + Encke gaps
    if (r < 1.24 || r > 2.28) return vec4(0.0);
    float innerEdge = smoothstep(1.24, 1.29, r);
    float outerEdge = 1.0 - smoothstep(2.22, 2.28, r);
    float crepe = smoothstep(1.25, 1.44, r) * 0.42 + smoothstep(1.42, 1.48, r) * 0.58;
    // Cassini Division gap (1.76 .. 1.85)
    float cassini = 1.0 - smoothstep(1.74, 1.77, r) * (1.0 - smoothstep(1.83, 1.86, r)) * 0.94;
    // Encke Gap (2.11 .. 2.14)
    float encke = 1.0 - smoothstep(2.10, 2.115, r) * (1.0 - smoothstep(2.13, 2.145, r)) * 0.85;
    float fineBands = 0.68 + 0.22 * sin(r * 58.0) + 0.14 * sin(r * 134.0 + 1.2) + 0.08 * cos(r * 220.0);
    float density = clamp(innerEdge * outerEdge * crepe * cassini * encke * fineBands * 0.84, 0.0, 0.90);
    vec3 colInner = vec3(0.50, 0.86, 0.84);
    vec3 colMain  = vec3(0.74, 0.95, 0.93);
    vec3 colOuter = vec3(0.36, 0.78, 0.78);
    vec3 col = mix(colInner, colMain, smoothstep(1.36, 1.66, r));
    col = mix(col, colOuter, smoothstep(1.86, 2.20, r));
    col *= (0.86 + 0.20 * sin(r * 92.0));
    return vec4(col, density);
  }
  if (pType == 1) {
    // Delicate thin Uranus/Neptune cyan-gold ice ring
    if (r < 1.48 || r > 1.72) return vec4(0.0);
    float env = smoothstep(1.48, 1.52, r) * (1.0 - smoothstep(1.68, 1.72, r));
    float gap = 1.0 - smoothstep(1.58, 1.595, r) * (1.0 - smoothstep(1.615, 1.63, r)) * 0.75;
    float ringlets = 0.55 + 0.45 * sin(r * 165.0);
    return vec4(vec3(0.58, 0.92, 1.0), env * gap * ringlets * 0.44);
  }
  return vec4(0.0);
}

// Micro-bump height field per realistic planet type
float surfaceHeight(vec3 p, int pType) {
  if (pType == 2) {
    // Mars: continents + equatorial Valles Marineris canyon + craters
    float h = fbm4(p * 3.2 + vec3(2.1, 0.4, -1.7)) * 0.65;
    float canyonMask = exp(-pow((p.y + 0.08 + 0.10 * sin(p.x * 3.5)) * 12.0, 2.0)) * smoothstep(-0.2, 0.5, p.z);
    h -= canyonMask * 0.45;
    vec2 c = voronoi3(p * 5.2);
    float bowl = smoothstep(0.0, 0.24, c.x) * 0.22 - smoothstep(0.22, 0.30, c.x) * 0.07;
    return h + bowl;
  }
  if (pType == 3) {
    // Europa: smooth ice shell + clean wide-beveled crisscrossing tectonic lineae
    vec3 w = p * 2.6 + vec3(fbm4(p * 1.8) * 0.35);
    vec2 v1 = voronoi3(w * 1.25);
    vec2 v2 = voronoi3(p * 3.8 + vec3(4.2, -1.9, 2.7));
    float crack1 = 1.0 - smoothstep(0.02, 0.14, v1.y - v1.x);
    float crack2 = 1.0 - smoothstep(0.02, 0.12, v2.y - v2.x);
    return -(crack1 * 0.28 + crack2 * 0.14);
  }
  if (pType == 4) {
    // Mercury / Moon: smooth multi-scale Voronoi impact craters + maria (zero aliasing speckle)
    vec2 cBig = voronoi3(p * 2.4 + vec3(1.1, 2.3, 0.4));
    vec2 cMed = voronoi3(p * 4.2 + vec3(-3.1, 0.7, 2.9));
    float cr1 = smoothstep(0.08, 0.34, cBig.x) * 0.42 + smoothstep(0.28, 0.38, cBig.x) * (1.0 - smoothstep(0.38, 0.50, cBig.x)) * 0.18;
    float cr2 = smoothstep(0.08, 0.30, cMed.x) * 0.22 + smoothstep(0.24, 0.34, cMed.x) * (1.0 - smoothstep(0.34, 0.44, cMed.x)) * 0.10;
    float maria = fbm4(p * 2.2) * 0.28;
    return maria + cr1 + cr2;
  }
  if (pType == 5) {
    // Exo-Earth: continents + alpine spines above ocean level
    float land = fbm4(p * 2.5 + vec3(-1.4, 0.8, 2.2));
    return max(0.0, land - 0.50) * 1.6;
  }
  return 0.0;
}

vec3 perturbNormal(vec3 spinP, vec3 geoN, float spinAng, int pType, float strength) {
  if (strength <= 0.001) return geoN;
  float eps = 0.032;
  float h0 = surfaceHeight(spinP, pType);
  float hx = surfaceHeight(normalize(spinP + vec3(eps, 0.0, 0.0)), pType) - h0;
  float hy = surfaceHeight(normalize(spinP + vec3(0.0, eps, 0.0)), pType) - h0;
  float hz = surfaceHeight(normalize(spinP + vec3(0.0, 0.0, eps)), pType) - h0;
  // Rotate surface gradient from rotating texture frame back into planet equatorial frame
  vec3 grad = rotY(spinAng) * clamp(vec3(hx, hy, hz) / eps, vec3(-1.4), vec3(1.4));
  // Project gradient onto tangent plane
  grad -= geoN * dot(grad, geoN);
  return normalize(geoN - grad * strength);
}

void main() {
  // Type 99: expanding luminous cosmic impact shockwave ring + central collision spark
  if (uType == 99) {
    float r = length(vLocal);
    float prog = clamp(uHover, 0.0, 1.0); // progress [0..1]
    float ringR = mix(0.14, 0.96, 1.0 - pow(1.0 - prog, 2.2));
    float ringW = mix(0.14, 0.045, prog);
    float ring = exp(-pow((r - ringR) / ringW, 2.0));
    float coreSpark = exp(-r * r * 14.0) * (1.0 - prog) * (1.0 - prog);
    float fade = (1.0 - prog) * (1.0 - prog * 0.45);
    float a = clamp((ring * 0.85 + coreSpark * 1.1) * fade * uOpacity, 0.0, 0.96);
    if (a < 0.004) discard;
    vec3 col = mix(uRingTint, vec3(1.0, 0.98, 0.92), coreSpark * 0.8 + ring * 0.35);
    fragColor = vec4(col * a, a);
    return;
  }

  // Solar photosphere eclipse masking when planet orbits behind the Sun
  float eclipse = 1.0;
  if (uIsBehind > 0.5) {
    float dHole = length(vScreenPx - uHoleCenter);
    eclipse = smoothstep(uShadowR * 0.85, uShadowR * 0.96, dHole);
    if (eclipse < 0.005) discard;
  }

  // Real Roche-lobe tidal spaghettification warp toward the Black Hole
  vec2 loc = vLocal;
  float tidalStretch = uTidal.z;
  float tidalHeat = uTidal.w;
  float leadBias = 0.0;
  if (tidalStretch > 0.001) {
    vec2 td = uTidal.xy;
    vec2 tp = vec2(-td.y, td.x);
    float along = dot(loc, td);
    float perp = dot(loc, tp);
    // Leading side facing the Black Hole stretches sharper & pinches thinner (real L1 tidal stream!)
    leadBias = smoothstep(-0.7, 1.5, along);
    float alongScale = 1.0 + tidalStretch * (1.15 + 1.25 * leadBias);
    float perpScale = 1.0 / (1.0 + tidalStretch * (0.42 + 0.68 * leadBias));
    // Subtle gravitational vortex curve pulling the tip into the accretion spiral
    float bend = tidalStretch * 0.14 * along * along * (along > 0.0 ? 1.0 : -0.4);
    loc = td * (along / alongScale) + tp * ((perp - bend) / perpScale);
  }

  // Camera ray in view space -> planet axial local space
  vec3 roView = vec3(loc.x, loc.y, 4.6);
  vec3 rdView = normalize(vec3(loc.x * 0.06, loc.y * 0.06, -1.0));
  vec3 ro = uInvTilt * roView;
  vec3 rd = normalize(uInvTilt * rdView);
  vec3 L = normalize(uInvTilt * normalize(uLightDir));

  // Intersect main oblate planet
  vec2 pHit = intersectSpheroid(ro, rd, uFlat);
  float tPlanet = pHit.x;
  bool hitPlanet = (tPlanet > 0.0);

  // Intersect equatorial ring plane (Saturn & Neptune)
  bool hasRing = (uType == 0 || uType == 1);
  float tRing = -1.0;
  vec4 ringCol = vec4(0.0);
  if (hasRing && abs(rd.y) > 0.0005) {
    float tr = -ro.y / rd.y;
    if (tr > 0.0) {
      vec3 rPos = ro + rd * tr;
      float rr = length(rPos.xz);
      vec4 rc = sampleRing(rr, uType);
      if (rc.a > 0.004) {
        tRing = tr;
        // True analytic planet shadow cast onto the ring plane
        vec2 shHit = intersectSpheroid(rPos + L * 0.004, L, uFlat);
        float ringLit = (shHit.x > 0.0) ? 0.14 : 1.0;
        // Subtle forward/back scatter shimmer from accretion disk light
        float phaseBoost = 0.85 + 0.25 * max(dot(-rd, L), 0.0);
        ringCol = vec4(rc.rgb * ringLit * phaseBoost * (1.0 + uHover * 0.22), rc.a);
      }
    }
  }

  // Intersect orbiting Moon for Exo-Earth (Spotify, uType == 5)
  float tMoon = -1.0;
  vec3 moonColor = vec3(0.0);
  float moonAlpha = 0.0;
  if (uType == 5) {
    float moonAng = uSpin * 1.5 + 0.9;
    vec3 moonCenter = vec3(cos(moonAng) * 1.54, 0.22 * sin(moonAng), sin(moonAng) * 1.54);
    float moonR = 0.24;
    vec2 mHit = intersectSphere(ro, rd, moonCenter, moonR);
    if (mHit.x > 0.0) {
      tMoon = mHit.x;
      vec3 mp = ro + rd * tMoon;
      vec3 mN = normalize(mp - moonCenter);
      vec3 mSpin = rotY(-uSpin) * mN;
      vec2 cr = voronoi3(mSpin * 4.5);
      float regolith = 0.62 + 0.28 * fbm4(mSpin * 3.8) - (1.0 - smoothstep(0.0, 0.25, cr.x)) * 0.22;
      float mDiff = smoothstep(-0.08, 0.85, dot(mN, L));
      vec2 mShadow = intersectSpheroid(mp + L * 0.004, L, 1.0);
      float mOcc = (mShadow.x > 0.0) ? 0.12 : 1.0;
      moonColor = vec3(0.76, 0.86, 0.82) * regolith * (0.06 + 0.98 * mDiff * mOcc);
      moonAlpha = smoothstep(0.0, 0.012, mHit.y);
    }
  }

  // Shade main planet surface if hit
  vec3 planetRGB = vec3(0.0);
  float planetA = 0.0;
  vec3 atmoColor = vec3(0.35, 0.88, 0.86);
  float atmoStrength = 0.0;

  if (uType == 0) { atmoColor = vec3(0.32, 0.92, 0.86); atmoStrength = 0.55; }
  else if (uType == 1) { atmoColor = vec3(0.18, 0.84, 1.0); atmoStrength = 0.88; }
  else if (uType == 2) { atmoColor = vec3(1.0, 0.42, 0.30); atmoStrength = 0.52; }
  else if (uType == 3) { atmoColor = vec3(0.60, 0.94, 1.0); atmoStrength = 0.46; }
  else if (uType == 4) { atmoColor = vec3(1.0, 0.82, 0.46); atmoStrength = 0.16; }
  else if (uType == 5) { atmoColor = vec3(0.24, 0.96, 0.66); atmoStrength = 0.92; }

  if (hitPlanet) {
    vec3 hitP = ro + rd * tPlanet;
    vec3 geoN = normalize(vec3(hitP.x, hitP.y / (uFlat * uFlat), hitP.z));
    vec3 V = -rd;
    vec3 spinP = rotY(-uSpin) * normalize(hitP);

    vec3 albedo = vec3(0.7);
    vec3 surfN = geoN;
    float specAmt = 0.08;
    float specExp = 24.0;
    float terminatorSoft = 0.12;

    if (uType == 0) {
      // SATURNIAN TEAL-IVORY GAS GIANT (Chatter)
      float warp = fbm4(vec3(spinP.x * 2.4, spinP.y * 7.0, spinP.z * 2.4)) * 0.14;
      float lat = spinP.y + warp * 0.45;
      float b1 = 0.5 + 0.5 * sin(lat * 18.0);
      float b2 = 0.5 + 0.5 * cos(lat * 34.0 + warp * 6.0);
      float stormD = length(spinP - normalize(vec3(0.75, 0.24, 0.61)));
      float storm = exp(-stormD * stormD * 42.0);
      vec3 cream = vec3(0.82, 0.95, 0.91);
      vec3 teal  = vec3(0.16, 0.72, 0.68);
      vec3 deep  = vec3(0.08, 0.44, 0.48);
      albedo = mix(deep, teal, b1);
      albedo = mix(albedo, cream, b2 * 0.58 + smoothstep(0.55, 0.95, abs(spinP.y)) * 0.15);
      albedo = mix(albedo, vec3(0.95, 0.98, 0.94), storm * 0.65);
      specAmt = 0.12;
      terminatorSoft = 0.20;
    } else if (uType == 1) {
      // NEPTUNE / URANUS ELECTRIC-CYAN ICE GIANT (Kayber)
      float shear = fbm4(vec3(spinP.x * 2.8, spinP.y * 8.5, spinP.z * 2.8));
      float lat = spinP.y + shear * 0.16;
      float bands = 0.5 + 0.5 * sin(lat * 15.0 + 0.6);
      float cirrus = smoothstep(0.64, 0.84, fbm4(vec3(spinP.x * 4.5, spinP.y * 16.0, spinP.z * 4.5)));
      float ovalD = length(spinP - normalize(vec3(-0.62, -0.22, 0.75)));
      float darkOval = exp(-ovalD * ovalD * 34.0);
      vec3 deepCyan = vec3(0.05, 0.36, 0.68);
      vec3 midCyan  = vec3(0.08, 0.70, 0.94);
      vec3 bright   = vec3(0.72, 0.96, 1.00);
      albedo = mix(deepCyan, midCyan, bands * 0.8 + 0.15);
      albedo = mix(albedo, vec3(0.03, 0.18, 0.44), darkOval * 0.68);
      albedo = mix(albedo, bright, cirrus * 0.72);
      specAmt = 0.16;
      terminatorSoft = 0.22;
    } else if (uType == 2) {
      // MARS / VOLCANIC CRIMSON TERRESTRIAL WORLD (YouTube)
      float h = surfaceHeight(spinP, 2);
      surfN = perturbNormal(spinP, geoN, uSpin, 2, 0.16);
      vec3 rustLight = vec3(0.92, 0.44, 0.30);
      vec3 rustMid   = vec3(0.76, 0.22, 0.18);
      vec3 basalt    = vec3(0.34, 0.10, 0.10);
      albedo = mix(basalt, rustMid, smoothstep(0.18, 0.52, h));
      albedo = mix(albedo, rustLight, smoothstep(0.50, 0.82, h));
      // Polar ice cap
      float poleIce = smoothstep(0.86, 0.94, spinP.y + fbm4(spinP * 6.0) * 0.06);
      albedo = mix(albedo, vec3(0.95, 0.92, 0.90), poleIce * 0.82);
      specAmt = 0.06;
      terminatorSoft = 0.14;
    } else if (uType == 3) {
      // EUROPA CRYO-ICE OCEAN MOON WITH SMOOTH TECTONIC LINEAE (Hindsight)
      surfN = perturbNormal(spinP, geoN, uSpin, 3, 0.07);
      vec3 w = spinP * 2.6 + vec3(fbm4(spinP * 1.8) * 0.35);
      vec2 v1 = voronoi3(w * 1.25);
      vec2 v2 = voronoi3(spinP * 3.8 + vec3(4.2, -1.9, 2.7));
      float crack1 = 1.0 - smoothstep(0.02, 0.13, v1.y - v1.x);
      float crack2 = 1.0 - smoothstep(0.02, 0.11, v2.y - v2.x);
      float frostVar = fbm4(spinP * 3.2);
      vec3 iceBright = vec3(0.86, 0.97, 0.99);
      vec3 icePale   = vec3(0.56, 0.86, 0.94);
      vec3 crackCol  = vec3(0.24, 0.56, 0.68);
      albedo = mix(icePale, iceBright, smoothstep(0.28, 0.74, frostVar));
      albedo = mix(albedo, crackCol, clamp(crack1 * 0.72 + crack2 * 0.35, 0.0, 0.80));
      specAmt = 0.28;
      specExp = 36.0;
      terminatorSoft = 0.16;
    } else if (uType == 4) {
      // MERCURY / LUNAR WARM-GOLD CRATERED ROCKY WORLD (Brick 9999)
      float h = surfaceHeight(spinP, 4);
      surfN = perturbNormal(spinP, geoN, uSpin, 4, 0.11);
      vec2 cBig = voronoi3(spinP * 2.4 + vec3(1.1, 2.3, 0.4));
      float ejecta = smoothstep(0.26, 0.36, cBig.x) * (1.0 - smoothstep(0.36, 0.48, cBig.x));
      vec3 maria    = vec3(0.52, 0.40, 0.22);
      vec3 highland = vec3(0.92, 0.77, 0.46);
      vec3 brightRim = vec3(1.00, 0.92, 0.68);
      albedo = mix(maria, highland, smoothstep(0.32, 0.76, h));
      albedo = mix(albedo, brightRim, ejecta * 0.48);
      specAmt = 0.05;
      terminatorSoft = 0.10; // crisp airless lunar shadow terminator
    } else if (uType == 5) {
      // EARTH-LIKE EMERALD-OCEAN EXOPLANET + DRIFTING CLOUDS (Spotify)
      float landVal = fbm4(spinP * 2.5 + vec3(-1.4, 0.8, 2.2));
      float isLand = smoothstep(0.49, 0.53, landVal);
      if (isLand > 0.1) {
        surfN = perturbNormal(spinP, geoN, uSpin, 5, 0.16 * isLand);
      }
      vec3 deepOcean = vec3(0.05, 0.34, 0.36);
      vec3 shallow   = vec3(0.10, 0.64, 0.52);
      vec3 forest    = vec3(0.18, 0.80, 0.46);
      vec3 alpine    = vec3(0.68, 0.94, 0.76);
      vec3 oceanCol  = mix(deepOcean, shallow, smoothstep(0.36, 0.50, landVal));
      vec3 landCol   = mix(forest, alpine, smoothstep(0.58, 0.78, landVal));
      albedo = mix(oceanCol, landCol, isLand);
      // Drifting translucent cloud deck (1.25x spin wraps seamlessly at 8pi)
      vec3 cloudP = rotY(-uSpin * 1.25) * normalize(hitP);
      float clouds = smoothstep(0.50, 0.76, fbm4(cloudP * 3.6 + vec3(fbm4(cloudP * 2.0) * 0.8)));
      albedo = mix(albedo, vec3(0.92, 0.99, 0.95), clouds * 0.78);
      // Specular glint on open ocean only (masked out by land & clouds)
      specAmt = (1.0 - isLand) * (1.0 - clouds * 0.85) * 0.58 + 0.04;
      specExp = 42.0;
      terminatorSoft = 0.18;
    }

    // True solar/accretion-disk illumination + ring shadow cast onto planet
    float ndotlGeo = dot(geoN, L);
    float ndotl = dot(surfN, L);
    float diffuse = smoothstep(-terminatorSoft, 0.92, ndotl);
    float dayMask = smoothstep(-0.18, 0.38, ndotlGeo);

    // Analytic ring shadow projected onto planet sphere (for Saturn / Neptune)
    float ringShadow = 1.0;
    if (hasRing && abs(L.y) > 0.005) {
      float ts = -hitP.y / L.y;
      if (ts > 0.0) {
        vec3 sp = hitP + L * ts;
        vec4 sRing = sampleRing(length(sp.xz), uType);
        ringShadow = 1.0 - sRing.a * 0.72;
      }
    }

    // Specular reflection from black hole accretion light
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(surfN, H), 0.0), specExp) * specAmt * dayMask * ringShadow;

    // Rayleigh atmospheric Fresnel scattering (strongest along sunlit limb!)
    float ndotv = clamp(dot(geoN, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 3.0);
    float sunlitLimb = smoothstep(-0.30, 0.55, ndotlGeo);

    // Subtle warm accretion bounce + very faint cosmic nightside ambient (keeps dark side realistic)
    vec3 warmLight = vec3(1.02, 0.95, 0.86);
    vec3 nightAmbient = atmoColor * 0.075 + vec3(0.025, 0.032, 0.042);

    planetRGB = albedo * (nightAmbient + warmLight * diffuse * ringShadow * 1.15);
    planetRGB += vec3(1.0, 0.97, 0.90) * spec;
    planetRGB += atmoColor * fresnel * atmoStrength * (0.22 + 0.95 * sunlitLimb);
    planetRGB += atmoColor * (uHover * 0.16 + fresnel * uHover * 0.35);
    planetRGB += mix(atmoColor, vec3(1.0, 0.97, 0.88), 0.55) * uHitFlash * (0.45 + 1.15 * fresnel);

    // Incandescent tidal crust fracturing & plasma ablation during Black Hole disruption
    if (tidalHeat > 0.005) {
      float cracks = smoothstep(0.42, 0.82, ridged3(spinP * 4.4 + vec3(uSpin * 0.25)));
      float moltenMask = clamp(cracks * (0.55 + 0.85 * leadBias) + fresnel * 0.65, 0.0, 1.0);
      vec3 magmaCol = mix(vec3(1.85, 0.48, 0.08), mix(atmoColor * 1.65, vec3(2.2, 1.95, 1.45), 0.55), moltenMask);
      planetRGB = mix(planetRGB, magmaCol, clamp(tidalHeat * (0.38 + 0.72 * moltenMask), 0.0, 0.95));
      planetRGB += mix(atmoColor, vec3(1.0, 0.72, 0.28), 0.5) * tidalHeat * (0.35 + 0.95 * leadBias) * (0.4 + 0.9 * fresnel);
    }

    // Crisp anti-aliased limb alpha
    planetA = smoothstep(0.0, 0.035, pHit.y);
  }

  // Outer soft Rayleigh atmospheric halo just outside the planet sphere
  float radialDist = length(vec2(loc.x, loc.y / uFlat));
  float halo = 0.0;
  if (atmoStrength > 0.2 && radialDist > 0.96 && radialDist < 1.32) {
    float hFall = exp(-(radialDist - 0.98) * 11.5) * smoothstep(1.32, 1.02, radialDist);
    vec2 dir2 = normalize(loc + vec2(0.0001));
    float sunSide = 0.30 + 0.70 * smoothstep(-0.35, 0.65, dot(dir2, normalize(uLightDir.xy + vec2(0.0001))));
    halo = hFall * atmoStrength * sunSide * (0.42 + uHover * 0.28 + tidalHeat * 0.85);
  }

  // Depth-sorted premultiplied compositing: Halo -> Back Ring / Back Moon -> Planet -> Front Ring / Front Moon
  vec4 outCol = vec4(0.0);

  // 1. Soft atmospheric outer glow behind limb
  if (halo > 0.002) {
    vec3 hc = atmoColor * 1.15;
    outCol = vec4(hc * halo, halo);
  }

  // 2. Back half of ring (behind planet)
  if (tRing > 0.0 && (!hitPlanet || tRing > tPlanet)) {
    vec4 src = vec4(ringCol.rgb * ringCol.a, ringCol.a);
    outCol = src + outCol * (1.0 - src.a);
  }

  // 3. Back Moon (behind planet)
  if (tMoon > 0.0 && (!hitPlanet || tMoon > tPlanet)) {
    vec4 src = vec4(moonColor * moonAlpha, moonAlpha);
    outCol = src + outCol * (1.0 - src.a);
  }

  // 4. Main Planet sphere
  if (planetA > 0.002) {
    vec4 src = vec4(planetRGB * planetA, planetA);
    outCol = src + outCol * (1.0 - src.a);
  }

  // 5. Front half of ring (crossing IN FRONT of planet!)
  if (tRing > 0.0 && hitPlanet && tRing < tPlanet) {
    vec4 src = vec4(ringCol.rgb * ringCol.a, ringCol.a);
    outCol = src + outCol * (1.0 - src.a);
  }

  // 6. Front Moon (crossing IN FRONT of planet!)
  if (tMoon > 0.0 && hitPlanet && tMoon < tPlanet) {
    vec4 src = vec4(moonColor * moonAlpha, moonAlpha);
    outCol = src + outCol * (1.0 - src.a);
  }

  float vis = uOpacity * eclipse;
  outCol *= vis;
  if (outCol.a < 0.003) discard;
  fragColor = outCol;
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('Planet shader compile error:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

export class ScultaPlanetRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private sortedScratch: PlanetRenderItem[] = [];
  private cssW = 1;
  private cssH = 1;
  private released = false;
  public ready = false;

  constructor(canvas: HTMLCanvasElement, onLoaded?: () => void) {
    this.canvas = canvas;
    // Analytic SDF smoothstep AA handles every limb/ring -> MSAA is wasted 4x VRAM, disable it!
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'low-power',
    });
    if (!gl) return;
    this.gl = gl;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;
    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('Planet program link error:', gl.getProgramInfoLog(prog));
      return;
    }
    this.prog = prog;
    this.vao = gl.createVertexArray();

    for (const name of [
      'uViewport',
      'uCenter',
      'uRadiusPx',
      'uQuadScale',
      'uType',
      'uFlat',
      'uSpin',
      'uInvTilt',
      'uLightDir',
      'uHoleCenter',
      'uShadowR',
      'uIsBehind',
      'uOpacity',
      'uHover',
      'uHitFlash',
      'uRingTint',
      'uTidal',
    ]) {
      this.uniforms[name] = gl.getUniformLocation(prog, name);
    }

    // 0 KB network fetch -> ready immediately on frame 0
    this.ready = true;
    queueMicrotask(() => onLoaded?.());
  }

  public resize(cssW: number, cssH: number) {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    this.released = false;
    // Cap at 1.0x DPR: analytical spheres stay crisp while slashing HiDPI VRAM by 4x!
    const dpr = Math.min(window.devicePixelRatio || 1, 1.0);
    const w = Math.max(1, Math.round(this.cssW * dpr));
    const h = Math.max(1, Math.round(this.cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  /** Shrink GPU backing store to 1x1 (4 bytes) when scrolled offscreen with no loose planets. */
  public release() {
    if (this.released) return;
    this.released = true;
    this.canvas.width = 1;
    this.canvas.height = 1;
    if (this.gl) {
      this.gl.viewport(0, 0, 1, 1);
      this.gl.clearColor(0, 0, 0, 0);
      this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    }
  }

  public render(
    items: PlanetRenderItem[],
    itemCount: number,
    holeCx: number,
    holeCy: number,
    shadowR: number,
    isMobile: boolean,
    impacts?: ImpactRing[],
    impactCount = 0,
  ) {
    const gl = this.gl;
    if (!gl || !this.prog || !this.ready) return;

    if (itemCount <= 0 && impactCount <= 0) {
      this.release();
      return;
    }

    if (this.released) {
      this.resize(this.cssW, this.cssH);
    }

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.uniform2f(this.uniforms.uViewport, this.cssW, this.cssH);
    gl.uniform2f(this.uniforms.uHoleCenter, holeCx, holeCy);
    gl.uniform1f(this.uniforms.uShadowR, shadowR);

    // Zero-allocation insertion sort into scratch buffer (6 items -> <100 ns)
    const sorted = this.sortedScratch;
    sorted.length = itemCount;
    for (let i = 0; i < itemCount; i++) sorted[i] = items[i];
    for (let i = 1; i < itemCount; i++) {
      const key = sorted[i];
      let j = i - 1;
      while (j >= 0 && sorted[j].z1 > key.z1) {
        sorted[j + 1] = sorted[j];
        j--;
      }
      sorted[j + 1] = key;
    }

    const baseRadiusPx = isMobile ? 28 : 37;

    for (let i = 0; i < itemCount; i++) {
      const it = sorted[i];
      const cfg = PLANET_CONFIGS[it.icon];
      if (!cfg) continue;

      const radiusPx = baseRadiusPx * cfg.radiusScale * it.scale * (it.hovered ? 1.13 : 1.0);

      // Primary light originates from the blazing Sun + subtle front elevation
      const lx = holeCx - it.px;
      const ly = -(holeCy - it.py) + 28.0;
      const lz = 115.0 - it.z1 * 0.42;

      const tStretch = it.tidalStretch ?? 0.0;
      const tHeat = it.tidalHeat ?? 0.0;
      gl.uniform2f(this.uniforms.uCenter, it.px, it.py);
      gl.uniform1f(this.uniforms.uRadiusPx, radiusPx);
      gl.uniform1f(this.uniforms.uQuadScale, cfg.quadScale * (1.0 + tStretch * 1.45));
      gl.uniform1i(this.uniforms.uType, cfg.typeId);
      gl.uniform1f(this.uniforms.uFlat, cfg.flat);
      const TAU4 = Math.PI * 8;
      const rawSpin = it.spinAngle * cfg.spinRate;
      const wrappedSpin = ((rawSpin % TAU4) + TAU4) % TAU4;
      gl.uniform1f(this.uniforms.uSpin, wrappedSpin);
      gl.uniformMatrix3fv(this.uniforms.uInvTilt, false, cfg.invTilt);
      gl.uniform3f(this.uniforms.uLightDir, lx, ly, lz);
      gl.uniform1f(this.uniforms.uIsBehind, it.isBehind ? 1.0 : 0.0);
      gl.uniform1f(this.uniforms.uOpacity, it.opacity);
      gl.uniform1f(this.uniforms.uHover, it.hovered ? 1.0 : 0.0);
      gl.uniform1f(this.uniforms.uHitFlash, it.hitFlash ?? 0.0);
      gl.uniform4f(
        this.uniforms.uTidal,
        it.tidalDirX ?? 1.0,
        it.tidalDirY ?? 0.0,
        tStretch,
        tHeat,
      );

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // Render expanding cosmic impact shockwave rings on top of collisions
    if (impacts && impactCount > 0) {
      gl.uniform1i(this.uniforms.uType, 99);
      gl.uniform1f(this.uniforms.uQuadScale, 1.05);
      gl.uniform1f(this.uniforms.uIsBehind, 0.0);
      gl.uniform1f(this.uniforms.uOpacity, 1.0);
      gl.uniform4f(this.uniforms.uTidal, 1.0, 0.0, 0.0, 0.0);
      for (let i = 0; i < impactCount; i++) {
        const imp = impacts[i];
        gl.uniform2f(this.uniforms.uCenter, imp.x, imp.y);
        gl.uniform1f(this.uniforms.uRadiusPx, imp.maxRadiusPx);
        gl.uniform1f(this.uniforms.uHover, imp.progress);
        gl.uniform3f(this.uniforms.uRingTint, imp.color[0], imp.color[1], imp.color[2]);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    }

    gl.bindVertexArray(null);
  }
}
