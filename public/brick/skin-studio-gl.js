// Shared Hyper-Realistic WebGL2 3D Hardware Finish Studio Renderer
// Powers both /vault's interactive 3D inspector AND real 3D specimen thumbnails across the Arcade.

const VS_SRC = `#version 300 es
precision highp float;
const vec2 P[3] = vec2[3](vec2(-1.,-1.), vec2(3.,-1.), vec2(-1.,3.));
void main() {
  gl_Position = vec4(P[gl_VertexID], 0., 1.);
}`;

const FS_SRC = `#version 300 es
precision highp float;
out vec4 fragColor;
uniform vec2 uRes;
uniform float uTime;
uniform float uSkin;
uniform float uModel;
uniform vec2 uOrbit;

mat3 rotY(float a) { float c=cos(a), s=sin(a); return mat3(c,0.,s, 0.,1.,0., -s,0.,c); }
mat3 rotX(float a) { float c=cos(a), s=sin(a); return mat3(1.,0.,0., 0.,c,-s, 0.,s,c); }

float sdBox(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}

float sdCylinder(vec3 p, float h, float r) {
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}

float hash31(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

// Micro-pinpoint aventurine starlight flecks (watch-dial gold dust, never blocky cells)
float aventurine(vec3 pos, float scale, float t, float NoV) {
  vec3 gp = pos * scale;
  vec3 id = floor(gp);
  vec3 f = fract(gp) - 0.5;
  float h1 = hash31(id);
  float h2 = hash31(id + vec3(19.7, 43.1, 7.3));
  vec3 jitter = (vec3(h1, h2, fract(h1 * 17.3)) - 0.5) * 0.52;
  float dotR = smoothstep(0.19, 0.03, length(f - jitter));
  float twinkle = 0.42 + 0.58 * pow(max(0.0, sin(t * 1.9 + h1 * 48.0 + NoV * 6.5)), 4.0);
  return step(0.72, h2) * dotR * twinkle;
}

// Analytic photography-studio HDRI dome: crisp overhead softbox lightbar, high-contrast horizon,
// warm/cool side bounce panels — essential for believable chrome, bullion, platinum, carbon, and glass.
vec3 sampleStudioEnv(vec3 R, float rough, vec3 accPri, vec3 accSec) {
  float sharp = clamp(1.0 - rough * 1.15, 0.0, 1.0);
  float horizon = smoothstep(-0.10, 0.14, R.y);
  vec3 env = mix(vec3(0.025, 0.028, 0.038), vec3(0.10, 0.12, 0.16), horizon);
  // Crisp rectangular overhead studio softbox
  float bx = smoothstep(0.60, 0.14, abs(R.x + 0.16));
  float by = smoothstep(0.40, 0.78, R.y);
  float topBox = pow(bx * by, mix(1.2, 3.6, sharp));
  // Secondary overhead rim bar
  float bx2 = smoothstep(0.46, 0.12, abs(R.x - 0.56));
  float by2 = smoothstep(0.28, 0.64, R.y);
  float sideBox = pow(bx2 * by2, mix(1.2, 3.2, sharp));
  // Subtle colored studio rim fills + sharp specular horizon ribbon
  float sideA = pow(max(dot(R, normalize(vec3(0.76, 0.30, 0.54))), 0.0), mix(3.0, 26.0, sharp));
  float sideB = pow(max(dot(R, normalize(vec3(-0.74, 0.20, -0.64))), 0.0), mix(3.0, 20.0, sharp));
  float rib = exp(-pow((R.y - 0.04) * mix(3.0, 13.0, sharp), 2.0)) * (0.26 + 0.36 * sharp);
  env += vec3(1.28, 1.25, 1.20) * topBox * (0.90 + 0.85 * sharp);
  env += vec3(0.95, 1.02, 1.12) * sideBox * (0.48 + 0.52 * sharp);
  env += mix(vec3(0.84, 0.92, 1.0), accSec, 0.44) * sideA * (0.50 + 0.44 * sharp);
  env += mix(vec3(0.96, 0.86, 0.78), accPri, 0.48) * sideB * (0.44 + 0.38 * sharp);
  env += mix(vec3(0.68, 0.75, 0.88), accSec, 0.28) * rib;
  return env;
}

vec2 opU(vec2 a, vec2 b) { return (a.x < b.x) ? a : b; }

// matId:
//   1 = recessed playfield bed / oiled wood alley
//   2 = CNC machined hardware chassis / bezel
//   3 = primary hero specimen (Tetris T-piece / sculpted keycap / bowling ball)
//   4 = precision hardware screws & keycap chamfer collar
//   5 = secondary hero specimen (O-block / bowling pin)
//   6 = harmonized LED accent bar / pin neck stripe
//   7 = recessed dark bowling ball finger holes
vec2 mapScene(vec3 p, int model) {
  vec2 res = vec2(1e5, 0.0);
  if (model == 0) {
    // Model 0: Sculpted Tetris cluster resting on CNC recessed playfield pedestal
    float slab = sdBox(p - vec3(0.0, -0.56, 0.0), vec3(1.16, 0.11, 0.90), 0.055);
    res = opU(res, vec2(slab, 2.0));
    float bed = sdBox(p - vec3(0.0, -0.43, 0.0), vec3(0.98, 0.03, 0.72), 0.012);
    res = opU(res, vec2(bed, 1.0));
    for (int sx = -1; sx <= 1; sx += 2) {
      for (int sz = -1; sz <= 1; sz += 2) {
        float scr = sdCylinder(p - vec3(float(sx) * 1.07, -0.43, float(sz) * 0.81), 0.028, 0.044);
        res = opU(res, vec2(scr, 4.0));
      }
    }
    // Crisp beveled T-tetromino
    float b1 = sdBox(p - vec3(-0.37, -0.17, 0.08), vec3(0.152), 0.036);
    float b2 = sdBox(p - vec3( 0.00, -0.17, 0.08), vec3(0.152), 0.036);
    float b3 = sdBox(p - vec3( 0.37, -0.17, 0.08), vec3(0.152), 0.036);
    float b4 = sdBox(p - vec3( 0.00,  0.20, 0.08), vec3(0.152), 0.036);
    res = opU(res, vec2(min(min(b1, b2), min(b3, b4)), 3.0));
    // Secondary pair behind
    float s1 = sdBox(p - vec3(-0.54, -0.17, -0.32), vec3(0.152), 0.036);
    float s2 = sdBox(p - vec3(-0.17, -0.17, -0.32), vec3(0.152), 0.036);
    res = opU(res, vec2(min(s1, s2), 5.0));
    float strip = sdBox(p - vec3(0.0, -0.56, 0.94), vec3(0.82, 0.022, 0.022), 0.008);
    res = opU(res, vec2(strip, 6.0));
  } else if (model == 1) {
    // Model 1: Sculpted CNC Hardware Block + Concave Mechanical Keycap (also used for 3D card thumbnails!)
    float cnc = sdBox(p - vec3(0.0, -0.46, 0.0), vec3(1.06, 0.18, 1.06), 0.08);
    res = opU(res, vec2(cnc, 2.0));
    float plate = sdBox(p - vec3(0.0, -0.26, 0.0), vec3(0.84, 0.035, 0.84), 0.018);
    res = opU(res, vec2(plate, 1.0));
    for (int sx = -1; sx <= 1; sx += 2) {
      for (int sz = -1; sz <= 1; sz += 2) {
        float scr = sdCylinder(p - vec3(float(sx) * 0.94, -0.26, float(sz) * 0.94), 0.026, 0.048);
        res = opU(res, vec2(scr, 4.0));
      }
    }
    vec3 kp = p - vec3(0.0, 0.13, 0.0);
    float taper = clamp((kp.y + 0.34) * 0.25, 0.0, 0.18);
    float cap = sdBox(kp, vec3(0.58 - taper, 0.34, 0.58 - taper), 0.085);
    float dish = length(kp - vec3(0.0, 1.02, 0.0)) - 0.74;
    cap = max(cap, -dish * 0.78);
    float matCap = (kp.y > 0.22 && length(kp.xz) > 0.34) ? 4.4 : 3.0;
    res = opU(res, vec2(cap, matCap));
    float led = sdBox(p - vec3(0.0, -0.46, 1.12), vec3(0.48, 0.024, 0.024), 0.01);
    res = opU(res, vec2(led, 6.0));
  } else {
    // Model 2: Bowling Alley Plank + Carved Bowling Ball + Regulation Pin
    float curb = sdBox(p - vec3(0.0, -0.62, 0.0), vec3(1.16, 0.10, 0.92), 0.045);
    res = opU(res, vec2(curb, 2.0));
    float lane = sdBox(p - vec3(0.0, -0.50, 0.0), vec3(0.96, 0.04, 0.86), 0.012);
    res = opU(res, vec2(lane, 1.0));
    float r1 = sdBox(p - vec3(-1.02, -0.48, 0.0), vec3(0.024, 0.022, 0.84), 0.006);
    float r2 = sdBox(p - vec3( 1.02, -0.48, 0.0), vec3(0.024, 0.022, 0.84), 0.006);
    res = opU(res, vec2(min(r1, r2), 6.0));
    vec3 bp = p - vec3(-0.34, -0.02, 0.14);
    float ball = length(bp) - 0.44;
    float h1 = length(bp - vec3(-0.08, 0.39, 0.16)) - 0.062;
    float h2 = length(bp - vec3( 0.08, 0.39, 0.16)) - 0.062;
    float h3 = length(bp - vec3( 0.00, 0.28, 0.33)) - 0.070;
    float holes = min(h1, min(h2, h3));
    res = opU(res, vec2(max(ball, -holes), (holes < 0.015) ? 7.0 : 3.0));
    vec3 pp = p - vec3(0.46, 0.0, -0.14);
    float py = clamp((pp.y + 0.46) / 0.94, 0.0, 1.0);
    float pinR = 0.14 + 0.08 * sin(py * 3.14159) - 0.10 * exp(-pow((py - 0.68) * 5.2, 2.0)) + 0.04 * exp(-pow((py - 0.88) * 7.5, 2.0));
    float pin = max(length(pp.xz) - pinR, abs(pp.y) - 0.47);
    float isCollar = step(0.60, py) * (1.0 - step(0.73, py)) * step(0.4, sin(py * 90.0));
    res = opU(res, vec2(pin * 0.85, (isCollar > 0.5) ? 6.0 : 5.0));
  }
  return res;
}

vec3 calcNormal(vec3 p, int model) {
  vec2 e = vec2(0.0018, -0.0018);
  return normalize(
    e.xyy * mapScene(p + e.xyy, model).x +
    e.yyx * mapScene(p + e.yyx, model).x +
    e.yxy * mapScene(p + e.yxy, model).x +
    e.xxx * mapScene(p + e.xxx, model).x
  );
}

// Fast 4-tap SDF ambient occlusion for deep physical contact shadows
float calcAO(vec3 p, vec3 n, int model) {
  float occ = 0.0;
  float sca = 1.0;
  for (int i = 0; i < 4; i++) {
    float h = 0.02 + 0.11 * float(i);
    float d = mapScene(p + h * n, model).x;
    occ += (h - d) * sca;
    sca *= 0.65;
  }
  return clamp(1.0 - 2.6 * occ, 0.25, 1.0);
}

// Soft penumbra shadow ray toward studio key light
float calcShadow(vec3 ro, vec3 rd, int model) {
  float res = 1.0;
  float t = 0.03;
  for (int i = 0; i < 20; i++) {
    float h = mapScene(ro + rd * t, model).x;
    if (h < 0.001) return 0.18;
    res = min(res, 7.0 * h / t);
    t += clamp(h, 0.03, 0.22);
    if (t > 2.4) break;
  }
  return clamp(res, 0.18, 1.0);
}

float ggx(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(L + V);
  float NoH = max(dot(N, H), 0.0);
  float a = rough * rough;
  float a2 = a * a;
  float d = NoH * NoH * (a2 - 1.0) + 1.0;
  return a2 / max(3.14159 * d * d, 0.001);
}

void skinAccents(int sk, out vec3 pri, out vec3 sec) {
  pri = vec3(0.875, 0.380, 0.310); sec = vec3(0.447, 0.745, 0.753);
  if (sk == 1)      { pri = vec3(0.220, 0.745, 0.973); sec = vec3(0.729, 0.902, 0.992); }
  else if (sk == 2) { pri = vec3(0.063, 0.725, 0.506); sec = vec3(0.431, 0.906, 0.718); }
  else if (sk == 3) { pri = vec3(0.957, 0.247, 0.557); sec = vec3(0.133, 0.827, 0.933); }
  else if (sk == 4) { pri = vec3(0.840, 0.650, 0.310); sec = vec3(0.506, 0.549, 0.973); }
  else if (sk == 5) { pri = vec3(1.000, 0.302, 0.110); sec = vec3(0.961, 0.620, 0.043); }
  else if (sk == 6) { pri = vec3(0.984, 0.749, 0.141); sec = vec3(0.996, 0.941, 0.541); }
  else if (sk == 7) { pri = vec3(0.910, 0.475, 0.976); sec = vec3(0.220, 0.741, 0.973); }
  else if (sk == 8) { pri = vec3(1.000, 0.667, 0.361); sec = vec3(0.447, 0.745, 0.753); }
  else if (sk == 9) { pri = vec3(0.729, 0.902, 0.992); sec = vec3(0.941, 0.976, 1.000); }
  else if (sk == 10){ pri = vec3(0.980, 0.800, 0.082); sec = vec3(0.945, 0.961, 0.976); }
  else if (sk == 11){ pri = vec3(0.376, 0.647, 0.980); sec = vec3(0.984, 0.749, 0.141); }
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
  int sk = int(floor(uSkin + 0.5));
  int model = int(floor(uModel + 0.5));
  vec3 accPri, accSec;
  skinAccents(sk, accPri, accSec);

  // Calibrated dark obsidian studio cyclorama with soft key-pool glow
  float rad = length(uv * vec2(0.78, 1.04));
  vec3 bg = mix(vec3(0.062, 0.068, 0.086), vec3(0.022, 0.025, 0.032), smoothstep(0.0, 0.98, rad));
  bg += accPri * exp(-rad * rad * 3.2) * 0.085;
  bg += accSec * exp(-length((uv - vec2(0.22, 0.25)) * 1.4) * 2.4) * 0.04;

  mat3 camRot = rotY(uOrbit.x) * rotX(uOrbit.y);
  vec3 ro = camRot * vec3(0.0, 0.30, (model == 1) ? 3.28 : 3.55);
  vec3 target = vec3(0.0, (model == 1) ? -0.02 : -0.06, 0.0);
  vec3 fwd = normalize(target - ro);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
  vec3 up = cross(fwd, right);
  vec3 rd = normalize(fwd * 1.62 + right * uv.x + up * uv.y);

  float t = 0.0;
  vec2 h = vec2(0.0);
  bool hit = false;
  for (int i = 0; i < 80; i++) {
    vec3 p = ro + rd * t;
    h = mapScene(p, model);
    if (h.x < 0.001) { hit = true; break; }
    if (t > 6.5) break;
    t += h.x;
  }

  if (!hit) {
    // Subtle grounded studio tabletop glow beneath the specimen
    if (rd.y < -0.02) {
      float tf = (-0.72 - ro.y) / rd.y;
      if (tf > 0.0 && tf < 9.0) {
        vec3 fp = ro + rd * tf;
        float r2 = dot(fp.xz, fp.xz);
        float pool = exp(-r2 * 0.55);
        float shadowDisk = smoothstep(0.85, 1.85, length(fp.xz));
        bg = mix(bg, bg * 0.45 + accPri * 0.045, pool * (1.0 - shadowDisk * 0.7));
      }
    }
    fragColor = vec4(bg, 1.0);
    return;
  }

  vec3 p = ro + rd * t;
  vec3 N = calcNormal(p, model);
  vec3 V = -rd;
  vec3 R = reflect(-V, N);
  float NoV = max(dot(N, V), 0.0);
  float rim = pow(1.0 - NoV, 2.6);
  float soft1 = pow(max(dot(R, normalize(vec3(-0.32, 0.88, 0.44))), 0.0), 32.0);
  float soft2 = pow(max(dot(R, normalize(vec3(0.58, 0.60, -0.54))), 0.0), 22.0);
  float mat = h.y;

  if (mat > 5.5 && mat < 6.5) {
    vec3 led = accPri * 1.38;
    led = (led * (2.51 * led + 0.03)) / (led * (2.43 * led + 0.59) + 0.14);
    fragColor = vec4(clamp(led, 0.0, 1.0), 1.0);
    return;
  }

  vec3 albedo = vec3(0.11, 0.125, 0.155);
  float metallic = 0.45;
  float rough = 0.26;
  float clearcoat = 0.0;
  vec3 emissive = vec3(0.0);

  if (mat > 6.5) {
    albedo = vec3(0.022, 0.025, 0.032);
    metallic = 0.10;
    rough = 0.65;
  } else if (mat < 1.5) {
    if (model == 2) {
      float plank = 0.88 + 0.12 * sin(floor(p.x * 9.0) * 1.9);
      vec3 wood = vec3(0.74, 0.49, 0.24) * plank;
      if (sk == 1) wood = vec3(0.48, 0.62, 0.74) * plank;
      else if (sk == 2) wood = vec3(0.20, 0.30, 0.25) * plank;
      else if (sk == 3) wood = vec3(0.32, 0.22, 0.42) * plank;
      else if (sk == 4) wood = vec3(0.28, 0.30, 0.36) * plank;
      else if (sk == 5) wood = vec3(0.30, 0.19, 0.15) * plank;
      else if (sk == 6) wood = vec3(0.48, 0.34, 0.15) * plank;
      else if (sk == 7) wood = vec3(0.38, 0.38, 0.48) * plank;
      else if (sk == 8) wood = vec3(0.14, 0.16, 0.22) * plank;
      else if (sk == 9) wood = vec3(0.60, 0.72, 0.80) * plank;
      else if (sk == 10) wood = vec3(0.48, 0.45, 0.40) * plank;
      else if (sk == 11) wood = vec3(0.22, 0.28, 0.46) * plank;
      albedo = wood;
      metallic = 0.08;
      rough = 0.16;
      clearcoat = 0.45;
    } else {
      albedo = vec3(0.028, 0.033, 0.044);
      if (sk == 1) albedo = vec3(0.028, 0.048, 0.068);
      else if (sk == 2) albedo = vec3(0.020, 0.038, 0.030);
      else if (sk == 3) albedo = vec3(0.036, 0.022, 0.056);
      else if (sk == 4) albedo = vec3(0.028, 0.034, 0.056);
      else if (sk == 5) albedo = vec3(0.038, 0.022, 0.022);
      else if (sk == 6) albedo = vec3(0.038, 0.032, 0.018);
      else if (sk == 7) albedo = vec3(0.030, 0.030, 0.050);
      else if (sk == 8) albedo = vec3(0.012, 0.014, 0.020);
      else if (sk == 9) albedo = vec3(0.034, 0.054, 0.072);
      else if (sk == 10) albedo = vec3(0.032, 0.034, 0.044);
      else if (sk == 11) albedo = vec3(0.020, 0.028, 0.058);
      metallic = (sk == 9) ? 0.25 : 0.12;
      rough = (sk == 9) ? 0.10 : 0.34;
      clearcoat = (sk == 9) ? 0.8 : 0.15;
    }
  } else if (mat < 2.5) {
    // Layer B: Hyper-Realistic Machined CNC Chassis
    albedo = vec3(0.11, 0.125, 0.155) * (0.97 + 0.03 * sin(p.x * 110.0));
    metallic = 0.78;
    rough = 0.26;
    if (sk == 1) {
      float brush = 0.95 + 0.05 * sin(p.x * 120.0 + sin(p.z * 20.0) * 0.5);
      albedo = vec3(0.32, 0.48, 0.62) * brush;
      metallic = 0.92; rough = 0.18; clearcoat = 0.40;
      emissive += vec3(0.28, 0.80, 1.0) * rim * 0.26;
    } else if (sk == 2) {
      vec2 cf = p.xz * 12.0 + p.y * 8.0;
      vec2 cell = floor(cf);
      vec2 f = fract(cf);
      float warp = step(2.0, mod(cell.x + cell.y, 4.0));
      float fiber = sin((warp > 0.5 ? f.x : f.y) * 3.14159);
      albedo = vec3(0.072, 0.095, 0.088) * mix(0.54, 1.22, warp) * (0.76 + 0.24 * fiber);
      metallic = 0.42; rough = mix(0.20, 0.40, warp); clearcoat = 0.82;
      emissive += vec3(0.06, 0.92, 0.56) * rim * 0.34;
    } else if (sk == 3) {
      float hz = smoothstep(-0.22, 0.38, R.y);
      vec3 rf = mix(vec3(0.88, 0.18, 0.56), vec3(0.12, 0.84, 0.98), hz);
      albedo = mix(vec3(0.72, 0.74, 0.82), rf, 0.48);
      metallic = 0.98; rough = 0.055; clearcoat = 0.90;
      emissive += rf * (rim * 0.36 + soft1 * 0.24);
    } else if (sk == 4) {
      vec2 dp = p.xz * 7.2 + p.y * 4.5;
      float w1 = sin(dp.x * 2.1 + sin(dp.y * 1.8 + dp.x * 0.8) * 1.9);
      float w2 = sin((dp.x * 5.2 - dp.y * 4.4) + w1 * 2.6);
      float gr = smoothstep(-0.25, 0.35, w2) * 0.65 + smoothstep(-0.4, 0.4, sin(w2 * 6.0)) * 0.35;
      albedo = mix(vec3(0.14, 0.17, 0.26), vec3(0.44, 0.48, 0.58), gr);
      metallic = 0.95; rough = mix(0.28, 0.10, gr); clearcoat = 0.38;
      emissive += vec3(0.92, 0.72, 0.34) * (rim * 0.26 + soft1 * 0.14);
    } else if (sk == 5) {
      float rock = 0.88 + 0.12 * sin(p.x * 58.0 + sin(p.z * 52.0) * 1.5);
      float n1 = sin(p.x * 4.6 + sin(p.z * 4.2 + p.y * 3.4) * 1.9);
      float n2 = cos(p.z * 5.0 - sin(p.x * 4.4 - p.y * 3.0) * 1.6);
      float ridge = abs(n1 + n2 * 0.74);
      float crOut = 1.0 - smoothstep(0.02, 0.14, ridge);
      float crCore = 1.0 - smoothstep(0.0, 0.045, ridge);
      float pm = 0.82 + 0.18 * sin(uTime * 2.1 + p.x * 2.0);
      albedo = vec3(0.072, 0.064, 0.066) * rock;
      metallic = 0.20; rough = 0.62;
      vec3 lava = mix(vec3(1.20, 0.22, 0.03), vec3(1.90, 1.18, 0.34), crCore);
      emissive += lava * (crOut * 1.15 * pm + rim * 0.24);
    } else if (sk == 6) {
      float brush = 0.94 + 0.06 * sin(p.x * 130.0 + p.z * 16.0);
      albedo = vec3(0.99, 0.78, 0.28) * brush;
      metallic = 0.98; rough = 0.14; clearcoat = 0.32;
      emissive += vec3(1.00, 0.80, 0.28) * (rim * 0.16 + soft1 * 0.16);
    } else if (sk == 7) {
      float ph = NoV * 1.65 + dot(p, vec3(0.35, 0.42, 0.35)) - uTime * 0.18;
      vec3 ir = 0.54 + 0.46 * cos(6.28318 * (ph + vec3(0.0, 0.33, 0.67)));
      albedo = mix(vec3(0.32, 0.34, 0.45), ir * 0.86, 0.36 + rim * 0.52);
      metallic = 0.97; rough = 0.065; clearcoat = 0.92;
      emissive += ir * (rim * 0.50 + soft1 * 0.34);
    } else if (sk == 8) {
      float dp = smoothstep(-0.62, 0.62, N.x + 0.22 * sin(uTime * 0.95));
      vec3 pt = mix(vec3(1.32, 0.64, 0.20), vec3(0.24, 0.90, 0.94), dp);
      albedo = vec3(0.012, 0.014, 0.020);
      metallic = 0.90; rough = 0.09; clearcoat = 0.58;
      emissive += pt * (pow(1.0 - NoV, 2.2) * 1.10 + soft1 * 0.18);
    } else if (sk == 9) {
      float gf = pow(1.0 - NoV, 2.1);
      vec3 rR = refract(-V, N, 0.64);
      vec3 rG = refract(-V, N, 0.66);
      vec3 rB = refract(-V, N, 0.68);
      vec3 refrCol = vec3(
        sampleStudioEnv(rR, 0.07, accPri, accSec).r,
        sampleStudioEnv(rG, 0.07, accPri, accSec).g,
        sampleStudioEnv(rB, 0.07, accPri, accSec).b
      );
      albedo = mix(vec3(0.08, 0.16, 0.24), vec3(0.48, 0.70, 0.86), gf);
      metallic = 0.18; rough = 0.035; clearcoat = 1.0;
      emissive += refrCol * 0.58 + vec3(0.86, 0.96, 1.0) * (gf * 0.68 + soft1 * 0.78 + soft2 * 0.34);
    } else if (sk == 10) {
      float brush = 0.97 + 0.03 * sin(p.x * 135.0 + p.z * 26.0);
      albedo = vec3(0.90, 0.92, 0.96) * brush;
      metallic = 0.99; rough = 0.075; clearcoat = 0.48;
      emissive += mix(vec3(0.95, 0.97, 1.0), vec3(1.0, 0.85, 0.28), rim) * (rim * 0.28 + soft1 * 0.24);
    } else if (sk == 11) {
      float glt = aventurine(p, 42.0, uTime, NoV);
      albedo = vec3(0.075, 0.135, 0.340);
      metallic = 0.90; rough = 0.10; clearcoat = 0.96;
      emissive += vec3(0.32, 0.64, 1.0) * rim * 0.32 + vec3(1.45, 1.04, 0.34) * (glt * 1.65 + soft1 * 0.18);
    }
  } else if (mat > 3.5 && mat < 4.7) {
    metallic = 0.98; rough = 0.11; clearcoat = 0.45;
    albedo = vec3(0.82, 0.54, 0.24);
    if (sk == 1 || sk == 7 || sk == 9) albedo = vec3(0.88, 0.93, 0.98);
    else if (sk == 2) albedo = vec3(0.16, 0.82, 0.56);
    else if (sk == 3) albedo = vec3(0.92, 0.42, 0.78);
    else if (sk == 4 || sk == 11) albedo = vec3(0.92, 0.74, 0.36);
    else if (sk == 5) { albedo = vec3(0.55, 0.18, 0.08); emissive += vec3(1.2, 0.36, 0.06) * 0.35; }
    else if (sk == 6 || sk == 10) albedo = vec3(1.00, 0.84, 0.30);
    else if (sk == 8) { albedo = vec3(0.14, 0.16, 0.20); emissive += mix(accPri, accSec, 0.5) * 0.45; }
  } else {
    // Layer C: Hero Specimens (Tetris Cluster / Sculpted Keycap / Bowling Ball & Pin)
    vec3 baseHue = (model == 0)
      ? ((mat > 4.8) ? vec3(0.94, 0.74, 0.24) : vec3(0.24, 0.76, 0.96))
      : (model == 1)
        ? vec3(0.14, 0.16, 0.21)
        : ((mat > 4.8) ? vec3(0.92, 0.91, 0.88) : vec3(0.14, 0.44, 0.92));
    albedo = baseHue;
    metallic = (model == 1) ? 0.32 : 0.26;
    rough = 0.22;
    clearcoat = 0.25;
    if (sk == 1) {
      float br = 0.95 + 0.05 * sin(p.x * 110.0);
      albedo = mix(baseHue * vec3(0.84, 1.06, 1.20), vec3(0.62, 0.88, 1.0), 0.34) * br;
      metallic = 0.68; rough = 0.09; clearcoat = 0.70;
      emissive += vec3(0.36, 0.86, 1.0) * (rim * 0.42 + soft1 * 0.34);
    } else if (sk == 2) {
      vec2 cf = p.xz * 12.0 + p.y * 8.0;
      float warp = step(2.0, mod(floor(cf.x) + floor(cf.y), 4.0));
      albedo = mix(vec3(0.05, 0.09, 0.08), baseHue * vec3(0.86, 1.12, 0.94), (model == 1) ? 0.22 : 0.68) * mix(0.70, 1.18, warp);
      metallic = 0.46; rough = mix(0.16, 0.30, warp); clearcoat = 0.82;
      emissive += vec3(0.08, 0.94, 0.58) * (rim * 0.44 + soft1 * 0.18);
    } else if (sk == 3) {
      float hz = smoothstep(-0.28, 0.44, R.y);
      vec3 ch = mix(vec3(0.96, 0.22, 0.58), vec3(0.12, 0.88, 0.98), hz);
      albedo = (model == 1) ? mix(vec3(0.76, 0.78, 0.86), ch, 0.46) : mix(baseHue, ch, 0.44);
      metallic = 0.96; rough = 0.055; clearcoat = 0.92;
      emissive += ch * (rim * 0.42 + soft1 * 0.36);
    } else if (sk == 4) {
      vec2 dp = p.xz * 7.5 + p.y * 5.0;
      float w1 = sin(dp.x * 2.1 + sin(dp.y * 1.8) * 1.8);
      float mf = smoothstep(-0.25, 0.35, sin(dp.x * 5.2 - dp.y * 4.4 + w1 * 2.4));
      albedo = (model == 1)
        ? mix(vec3(0.13, 0.16, 0.25), vec3(0.42, 0.46, 0.58), mf)
        : mix(vec3(0.15, 0.19, 0.32), baseHue * vec3(0.96, 0.98, 1.10), 0.68) * (0.85 + 0.15 * mf);
      metallic = 0.88; rough = mix(0.24, 0.10, mf); clearcoat = 0.45;
      emissive += mix(vec3(0.56, 0.62, 0.98), vec3(0.96, 0.76, 0.34), rim) * (rim * 0.38 + soft1 * 0.24);
    } else if (sk == 5) {
      float n1 = sin(p.x * 5.0 + sin(p.z * 4.4 + p.y * 3.8) * 1.8);
      float n2 = cos(p.z * 5.2 - sin(p.x * 4.6) * 1.6);
      float ridge = abs(n1 + n2 * 0.74);
      float cr = 1.0 - smoothstep(0.02, 0.14, ridge);
      float core = 1.0 - smoothstep(0.0, 0.045, ridge);
      albedo = (model == 1) ? vec3(0.075, 0.066, 0.068) : mix(vec3(0.085, 0.065, 0.062), baseHue * vec3(1.18, 0.72, 0.52), 0.34);
      metallic = 0.24; rough = 0.48;
      vec3 lava = mix(vec3(1.22, 0.24, 0.04), vec3(1.88, 1.16, 0.32), max(core, rim * 0.45));
      emissive += lava * (cr * 0.96 + rim * 0.50);
    } else if (sk == 6) {
      float brush = 0.94 + 0.06 * sin(p.x * 115.0 + p.z * 16.0);
      vec3 gd = vec3(0.99, 0.78, 0.28) * brush;
      albedo = (model == 1) ? mix(vec3(0.09, 0.08, 0.065), gd, 0.88) : mix(gd, vec3(0.96, 0.86, 0.54), (mat > 4.8) ? 0.35 : 0.10);
      metallic = 0.96; rough = 0.12; clearcoat = 0.38;
      emissive += vec3(1.0, 0.82, 0.28) * (rim * 0.32 + soft1 * 0.34);
    } else if (sk == 7) {
      float ph = NoV * 1.60 + dot(p, vec3(0.36, 0.40, 0.36)) - uTime * 0.18;
      vec3 ir = 0.54 + 0.46 * cos(6.28318 * (ph + vec3(0.0, 0.33, 0.67)));
      albedo = (model == 1) ? mix(vec3(0.32, 0.34, 0.46), ir, 0.52) : mix(baseHue, ir, 0.48);
      metallic = 0.94; rough = 0.06; clearcoat = 0.95;
      emissive += ir * (rim * 0.54 + soft1 * 0.44);
    } else if (sk == 8) {
      float dp = smoothstep(-0.62, 0.62, N.x + 0.22 * sin(uTime * 1.0));
      vec3 pt = mix(vec3(1.30, 0.64, 0.22), vec3(0.24, 0.90, 0.94), dp);
      albedo = (model == 1) ? vec3(0.015, 0.018, 0.025) : mix(vec3(0.018, 0.022, 0.032), baseHue * 0.42, 0.30);
      metallic = 0.88; rough = 0.08; clearcoat = 0.65;
      emissive += pt * (pow(1.0 - NoV, 2.1) * 1.08 + soft1 * 0.22);
    } else if (sk == 9) {
      vec3 rR = refract(-V, N, 0.64);
      vec3 rG = refract(-V, N, 0.66);
      vec3 rB = refract(-V, N, 0.68);
      vec3 refrEnv = vec3(
        sampleStudioEnv(rR, 0.06, accPri, accSec).r,
        sampleStudioEnv(rG, 0.06, accPri, accSec).g,
        sampleStudioEnv(rB, 0.06, accPri, accSec).b
      );
      float gf = pow(1.0 - NoV, 2.0);
      vec3 tint = (model == 1) ? vec3(0.68, 0.88, 1.0) : mix(baseHue * vec3(0.86, 1.04, 1.16), vec3(0.74, 0.92, 1.0), 0.34);
      albedo = tint * mix(0.32, 0.92, gf);
      metallic = 0.14; rough = 0.03; clearcoat = 1.0;
      emissive += refrEnv * 0.56 + mix(tint * 0.55 + vec3(0.45), vec3(0.90, 0.97, 1.0), 0.55) * (gf * 0.78 + soft1 * 0.96 + soft2 * 0.40);
    } else if (sk == 10) {
      vec3 pl = vec3(0.90, 0.93, 0.98);
      vec3 cg = vec3(1.0, 0.85, 0.28);
      albedo = (model == 1) ? pl : mix(pl, cg, (mat > 4.8) ? 0.55 : 0.08);
      metallic = 0.98; rough = 0.07; clearcoat = 0.55;
      emissive += mix(pl, cg, rim) * (rim * 0.44 + soft1 * 0.40);
    } else if (sk == 11) {
      float glt = aventurine(p, 46.0, uTime, NoV);
      albedo = (model == 1) ? vec3(0.080, 0.148, 0.38) : mix(vec3(0.085, 0.165, 0.44), baseHue * vec3(0.82, 0.94, 1.24), 0.34);
      metallic = 0.88; rough = 0.085; clearcoat = 0.96;
      emissive += vec3(0.36, 0.70, 1.0) * rim * 0.42 + vec3(1.45, 1.04, 0.34) * (glt * 1.65 + soft1 * 0.26);
    }
  }

  vec3 L1 = normalize(vec3(-0.36, 0.88, 0.52));
  vec3 L2 = normalize(vec3(0.60, 0.40, -0.76));
  float d1 = max(dot(N, L1), 0.0);
  float d2 = max(dot(N, L2), 0.0);
  float sh = calcShadow(p + N * 0.008, L1, model);
  float ao = calcAO(p, N, model);

  vec3 F0 = mix(vec3(0.04), albedo, metallic);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - NoV, 5.0);
  vec3 sp1 = vec3(1.0, 0.98, 0.96) * F * ggx(N, V, L1, rough) * 0.30 * d1 * sh;
  vec3 sp2 = mix(accSec, vec3(0.86, 0.92, 1.0), 0.44) * F * ggx(N, V, L2, max(rough, 0.18)) * 0.24 * d2;

  vec3 studioIbl = sampleStudioEnv(R, rough, accPri, accSec);
  vec3 envSpec = studioIbl * F * mix(0.42, 1.18, metallic) * ao;
  if (clearcoat > 0.01) {
    float Fc = 0.04 + 0.96 * pow(1.0 - NoV, 5.0);
    float Dc = ggx(N, V, L1, 0.05);
    vec3 ccIbl = sampleStudioEnv(R, 0.045, accPri, accSec);
    envSpec += clearcoat * (ccIbl * Fc * 0.88 + vec3(1.0) * Fc * Dc * 0.26 * d1 * sh) * ao;
  }

  vec3 col = albedo * ao * (1.0 - metallic * 0.70) * (0.20 + d1 * 0.96 * sh + d2 * 0.36)
           + sp1 + sp2 + envSpec + emissive;
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('skin-studio-gl shader error:', gl.getShaderInfoLog(sh));
  }
  return sh;
}

function createProgram(gl) {
  const prog = gl.createProgram();
  gl.attachShader(prog, compileShader(gl, gl.VERTEX_SHADER, VS_SRC));
  gl.attachShader(prog, compileShader(gl, gl.FRAGMENT_SHADER, FS_SRC));
  gl.linkProgram(prog);
  return {
    prog,
    vao: gl.createVertexArray(),
    uRes: gl.getUniformLocation(prog, 'uRes'),
    uTime: gl.getUniformLocation(prog, 'uTime'),
    uSkin: gl.getUniformLocation(prog, 'uSkin'),
    uModel: gl.getUniformLocation(prog, 'uModel'),
    uOrbit: gl.getUniformLocation(prog, 'uOrbit'),
  };
}

export function createStudioInspector(canvas, { interactive = true, defaultModel = 0 } = {}) {
  if (!canvas) return { setSkin: () => {}, setModel: () => {}, destroy: () => {} };
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true });
  if (!gl) return { setSkin: () => {}, setModel: () => {}, destroy: () => {} };

  const gpu = createProgram(gl);
  let skinId = 0;
  let modelId = defaultModel;
  let yaw = -0.52;
  let pitch = 0.44;
  let targetYaw = yaw;
  let targetPitch = pitch;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let lastInteractAt = 0;
  let raf = 0;
  const start = performance.now();

  if (interactive) {
    canvas.style.cursor = 'grab';
    canvas.addEventListener('pointerdown', (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      lastInteractAt = performance.now();
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      targetYaw -= dx * 0.0085;
      targetPitch = Math.max(-0.12, Math.min(1.15, targetPitch + dy * 0.0065));
      lastInteractAt = performance.now();
    });
    const endDrag = () => {
      dragging = false;
      canvas.style.cursor = 'grab';
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
  }

  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function frame(now) {
    const t = (now - start) / 1000;
    if (!dragging && !prefersReduced && now - lastInteractAt > 2400) {
      targetYaw += 0.0046;
    }
    yaw += (targetYaw - yaw) * 0.12;
    pitch += (targetPitch - pitch) * 0.12;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(240, Math.floor((canvas.clientWidth || 720) * dpr));
    const h = Math.max(200, Math.floor((canvas.clientHeight || 440) * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.useProgram(gpu.prog);
    gl.uniform2f(gpu.uRes, w, h);
    gl.uniform1f(gpu.uTime, t);
    gl.uniform1f(gpu.uSkin, skinId);
    gl.uniform1f(gpu.uModel, modelId);
    gl.uniform2f(gpu.uOrbit, yaw, pitch);
    gl.bindVertexArray(gpu.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  return {
    setSkin(id) { skinId = Number(id) || 0; },
    setModel(id) { modelId = Number(id) || 0; },
    destroy() { cancelAnimationFrame(raf); },
  };
}

let cachedThumbs = null;

// Renders authentic hyper-realistic 3D specimen thumbnails for all 12 finishes once (< 50 ms)
// using a single temporary offscreen WebGL2 context so cards NEVER rely on flat CSS gradients.
export function renderFinishThumbnails({ width = 320, height = 180, model = 1 } = {}) {
  const cacheKey = `${width}x${height}:${model}`;
  if (cachedThumbs && cachedThumbs.key === cacheKey) return cachedThumbs.map;

  const map = new Map();
  if (typeof document === 'undefined') return map;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, preserveDrawingBuffer: true });
  if (!gl) return map;

  const gpu = createProgram(gl);
  gl.viewport(0, 0, width, height);
  gl.useProgram(gpu.prog);
  gl.uniform2f(gpu.uRes, width, height);
  gl.uniform1f(gpu.uModel, model);
  gl.uniform2f(gpu.uOrbit, -0.56, 0.44);
  gl.bindVertexArray(gpu.vao);

  for (let id = 0; id <= 11; id++) {
    gl.uniform1f(gpu.uSkin, id);
    gl.uniform1f(gpu.uTime, 1.4 + id * 0.35);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.finish();
    try {
      map.set(id, canvas.toDataURL('image/webp', 0.88));
    } catch {
      map.set(id, canvas.toDataURL('image/png'));
    }
  }

  gl.getExtension('WEBGL_lose_context')?.loseContext();
  cachedThumbs = { key: cacheKey, map };
  return map;
}
