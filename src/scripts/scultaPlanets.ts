// Pure WebGL2 optical refractive glass renderer for Baku (Blender 5.3) sculpted 3D planet meshes (.obj).
// Zero external dependencies. Supports Blender smooth + faceted vertex normals (vn), per-part groups
// (core / ring / spire / moon), live BlackHoleCanvas backdrop refraction with RGB chromatic dispersion,
// iridescent Fresnel rims, dynamic black-hole key lighting, and curved event-horizon eclipse masking.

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
}

export interface BackdropInfo {
  canvas: HTMLCanvasElement;
  heroW: number;
  heroH: number;
  skyOffsetX: number; // sky-canvas left relative to hero left (CSS px, including bleed)
  skyOffsetY: number; // sky-canvas top relative to hero top (CSS px, including bleed)
  dirty: boolean;     // true when BlackHoleCanvas freshly drew this frame
}

interface MeshGpu {
  vao: WebGLVertexArrayObject;
  count: number;
}

interface PlanetStyle {
  file: string;
  baseColor: [number, number, number];
  rimColor: [number, number, number];
  radiusScale: number;
  tiltX: number;
  tiltZ: number;
  spinRate: number;
  tumbleRate: number;
  refractPower: number;
}

const PLANET_STYLES: Record<string, PlanetStyle> = {
  blackhole: {
    file: '/models/planets/planet_chatter.obj',
    baseColor: [0.14, 0.90, 0.80],
    rimColor: [0.72, 1.0, 0.97],
    radiusScale: 0.72, // 3 concentric Cassini rings extend to ~2.14x core
    tiltX: 0.44,
    tiltZ: -0.25,
    spinRate: 0.44,
    tumbleRate: 0.08,
    refractPower: 0.036,
  },
  keyboard: {
    file: '/models/planets/planet_kayber.obj',
    baseColor: [0.06, 0.85, 1.0],
    rimColor: [1.0, 0.94, 0.46],
    radiusScale: 0.90,
    tiltX: 0.34,
    tiltZ: 0.22,
    spinRate: 0.56,
    tumbleRate: 0.22,
    refractPower: 0.044,
  },
  youtube: {
    file: '/models/planets/planet_youtube.obj',
    baseColor: [1.0, 0.23, 0.23],
    rimColor: [1.0, 0.76, 0.52],
    radiusScale: 0.94,
    tiltX: 0.36,
    tiltZ: -0.20,
    spinRate: 0.48,
    tumbleRate: 0.12,
    refractPower: 0.038,
  },
  memory: {
    file: '/models/planets/planet_hindsight.obj',
    baseColor: [0.42, 0.90, 0.98],
    rimColor: [0.90, 1.0, 1.0],
    radiusScale: 0.86, // Twin gyroscopic memory rings
    tiltX: 0.30,
    tiltZ: 0.18,
    spinRate: 0.54,
    tumbleRate: 0.16,
    refractPower: 0.042,
  },
  brick: {
    file: '/models/planets/planet_brick.obj',
    baseColor: [1.0, 0.76, 0.32],
    rimColor: [1.0, 0.96, 0.72],
    radiusScale: 0.96,
    tiltX: 0.46,
    tiltZ: -0.28,
    spinRate: 0.40,
    tumbleRate: 0.24,
    refractPower: 0.036,
  },
  spotify: {
    file: '/models/planets/planet_spotify.obj',
    baseColor: [0.18, 0.92, 0.54],
    rimColor: [0.74, 1.0, 0.85],
    radiusScale: 0.86, // Companion moon + acoustic ring
    tiltX: 0.34,
    tiltZ: 0.24,
    spinRate: 0.60,
    tumbleRate: 0.10,
    refractPower: 0.038,
  },
};

function groupToPartId(group: string): number {
  if (group === 'ring') return 1.0;
  if (group === 'spire') return 2.0;
  if (group === 'moon') return 3.0;
  return 0.0;
}

// Parse Baku-exported Y-up .obj with explicit smooth/flat vertex normals (vn) and group tags (g).
// Interleaved layout: [px, py, pz, nx, ny, nz, partId] (7 floats = 28 bytes per vertex).
function parseBakuObj(text: string): Float32Array {
  const verts: number[] = [];
  const norms: number[] = [];
  const out: number[] = [];
  let partId = 0.0;

  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line[0] === '#') continue;

    if (line[0] === 'g' && line[1] === ' ') {
      partId = groupToPartId(line.slice(2).trim());
    } else if (line[0] === 'v' && line[1] === ' ') {
      const p = line.split(/\s+/);
      verts.push(parseFloat(p[1]), parseFloat(p[2]), parseFloat(p[3]));
    } else if (line[0] === 'v' && line[1] === 'n' && line[2] === ' ') {
      const p = line.split(/\s+/);
      norms.push(parseFloat(p[1]), parseFloat(p[2]), parseFloat(p[3]));
    } else if (line[0] === 'f' && line[1] === ' ') {
      const tokens = line.split(/\s+/).slice(1);
      const vIdx: number[] = [];
      const nIdx: number[] = [];
      for (let t = 0; t < tokens.length; t++) {
        const parts = tokens[t].split('/');
        const rv = parseInt(parts[0], 10);
        vIdx.push(rv < 0 ? verts.length / 3 + rv : rv - 1);
        if (parts.length >= 3 && parts[2]) {
          const rn = parseInt(parts[2], 10);
          nIdx.push(rn < 0 ? norms.length / 3 + rn : rn - 1);
        } else {
          nIdx.push(-1);
        }
      }

      for (let k = 1; k + 1 < vIdx.length; k++) {
        const ia = vIdx[0] * 3, ib = vIdx[k] * 3, ic = vIdx[k + 1] * 3;
        const ax = verts[ia], ay = verts[ia + 1], az = verts[ia + 2];
        const bx = verts[ib], by = verts[ib + 1], bz = verts[ib + 2];
        const cx = verts[ic], cy = verts[ic + 1], cz = verts[ic + 2];

        // Fallback flat face normal if vn missing
        const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
        const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
        let fnx = e1y * e2z - e1z * e2y;
        let fny = e1z * e2x - e1x * e2z;
        let fnz = e1x * e2y - e1y * e2x;
        const flen = Math.hypot(fnx, fny, fnz) || 1;
        fnx /= flen; fny /= flen; fnz /= flen;

        const triV = [
          [ax, ay, az, nIdx[0]],
          [bx, by, bz, nIdx[k]],
          [cx, cy, cz, nIdx[k + 1]],
        ];
        for (let m = 0; m < 3; m++) {
          const ni = triV[m][3];
          let nx = fnx, ny = fny, nz = fnz;
          if (ni >= 0) {
            const nk = ni * 3;
            nx = norms[nk]; ny = norms[nk + 1]; nz = norms[nk + 2];
          }
          out.push(triV[m][0], triV[m][1], triV[m][2], nx, ny, nz, partId);
        }
      }
    }
  }
  return new Float32Array(out);
}

const VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in float aPart;

uniform vec2 uViewport;
uniform vec2 uCenter;
uniform float uRadiusPx;
uniform mat3 uRot;

out vec3 vNormal;
out vec3 vLocalPos;
out vec2 vScreenPos;
out float vPart;

void main() {
  vec3 rp = uRot * aPos;
  vec3 rn = normalize(uRot * aNorm);

  float persp = 1.0 / (1.0 - rp.z * 0.17);
  vec2 screenPx = uCenter + vec2(rp.x, -rp.y) * (uRadiusPx * persp);

  vec2 ndc = (screenPx / uViewport) * 2.0 - 1.0;
  ndc.y = -ndc.y;

  float depth = clamp(-rp.z * 0.20 + 0.5, 0.02, 0.98);
  gl_Position = vec4(ndc, depth * 2.0 - 1.0, 1.0);

  vNormal = rn;
  vLocalPos = rp;
  vScreenPos = screenPx;
  vPart = aPart;
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vNormal;
in vec3 vLocalPos;
in vec2 vScreenPos;
in float vPart;

uniform sampler2D uBackdrop;
uniform float uHasBackdrop;
uniform vec2 uSkyOffset;
uniform vec2 uHeroSize;

uniform vec3 uBaseColor;
uniform vec3 uRimColor;
uniform vec3 uKeyLightDir;
uniform vec2 uHoleCenter;
uniform float uShadowR;
uniform float uIsBehind;
uniform float uOpacity;
uniform float uHover;
uniform float uBackPass;
uniform float uRefractPower;

out vec4 fragColor;

void main() {
  float eclipse = 1.0;
  if (uIsBehind > 0.5) {
    float d = length(vScreenPos - uHoleCenter);
    eclipse = smoothstep(uShadowR * 0.94, uShadowR * 1.16, d);
    if (eclipse < 0.01) discard;
  }

  vec3 N = normalize(vNormal);
  if (uBackPass > 0.5) N = -N;
  vec3 V = vec3(0.0, 0.0, 1.0);

  // Subtle screen-space facet micro-bevel boost so craters & crystal cuts catch crisp studio glints
  vec3 dpdx = dFdx(vLocalPos);
  vec3 dpdy = dFdy(vLocalPos);
  vec3 flatN = normalize(cross(dpdx, dpdy));
  if (dot(flatN, N) < 0.0) flatN = -flatN;
  float crispMix = vPart > 0.5 && vPart < 2.5 ? 0.55 : 0.24;
  N = normalize(mix(N, flatN, crispMix));

  vec3 Lkey = normalize(uKeyLightDir);
  vec3 Ltop = normalize(vec3(-0.58, 0.78, 0.56));
  vec3 Lrim = normalize(vec3(0.62, -0.44, 0.34));

  float diffKey = max(dot(N, Lkey), 0.0);
  float diffTop = max(dot(N, Ltop), 0.0);
  float diffRim = max(dot(N, Lrim), 0.0);

  vec3 Hkey = normalize(Lkey + V);
  vec3 Htop = normalize(Ltop + V);
  vec3 Hrim = normalize(Lrim + V);
  float specKey = pow(max(dot(N, Hkey), 0.0), 34.0);
  float specTop = pow(max(dot(N, Htop), 0.0), 72.0);
  float specRim = pow(max(dot(N, Hrim), 0.0), 22.0);

  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - ndotv, 2.2);
  float sharpEdge = pow(1.0 - ndotv, 4.2);

  // Real optical Snell refraction sampling the live BlackHoleCanvas with RGB chromatic dispersion
  vec3 refractedBg = vec3(0.04, 0.06, 0.08);
  if (uHasBackdrop > 0.5) {
    vec2 heroPx = vScreenPos + uSkyOffset;
    vec2 bgUv = heroPx / max(uHeroSize, vec2(1.0));
    float disp = uRefractPower * (0.65 + 0.85 * (1.0 - ndotv));
    vec2 shift = vec2(-N.x, N.y) * disp;
    float rCh = texture(uBackdrop, clamp(bgUv + shift * 1.18, vec2(0.004), vec2(0.996))).r;
    float gCh = texture(uBackdrop, clamp(bgUv + shift * 1.00, vec2(0.004), vec2(0.996))).g;
    float bCh = texture(uBackdrop, clamp(bgUv + shift * 0.82, vec2(0.004), vec2(0.996))).b;
    refractedBg = vec3(rCh, gCh, bCh);
  }

  // Sculpted relief shading (darker bowls/craters, brighter ridge crests)
  float reliefHeight = clamp((length(vLocalPos) - 0.84) * 3.0, 0.0, 1.0);
  float reliefTint = mix(0.68, 1.16, reliefHeight);

  // Subtle iridescent prismatic dispersion along crystal rims & spires
  vec3 irid = vec3(
    0.5 + 0.5 * sin(ndotv * 6.2 + 0.4),
    0.5 + 0.5 * sin(ndotv * 6.2 + 2.4),
    0.5 + 0.5 * sin(ndotv * 6.2 + 4.4)
  );

  bool isRing = (vPart > 0.5 && vPart < 1.5);
  bool isSpire = (vPart > 1.5 && vPart < 2.5);

  if (uBackPass > 0.5) {
    // Internal back-wall crystal caustic refraction
    float backAlpha = (0.16 + 0.24 * fresnel + 0.12 * diffTop) * uOpacity * eclipse;
    vec3 innerCol = mix(refractedBg * (0.55 + 0.85 * uBaseColor), uBaseColor * (0.55 + 0.55 * diffTop), 0.52);
    innerCol += uRimColor * fresnel * 0.48;
    float ba = clamp(backAlpha, 0.0, 0.48);
    fragColor = vec4(innerCol * ba, ba);
    return;
  }

  // Front optical glass body: live refracted black hole plasma tinted through colored crystal glass
  vec3 beerTint = mix(vec3(1.0), uBaseColor * 1.25, isRing ? 0.55 : 0.72);
  vec3 refractedGlass = refractedBg * beerTint * 1.18;

  float lit = (0.20 + 0.76 * diffKey + 0.52 * diffTop + 0.22 * diffRim) * reliefTint;
  vec3 solidGlass = uBaseColor * lit;
  solidGlass += vec3(1.0, 0.84, 0.60) * (diffKey * 0.26); // warm accretion bounce

  // Blend crystal-clear center refraction with sculpted colored glass body & gleaming rim
  float clearMix = isRing ? 0.42 : (0.52 * ndotv);
  vec3 glassCol = mix(solidGlass, refractedGlass + solidGlass * 0.42, clearMix);

  // Fresnel optical reflection + chromatic thin-film edge sparkle
  glassCol = mix(glassCol, uRimColor * 1.26, fresnel * (isRing ? 0.86 : 0.76));
  glassCol += irid * sharpEdge * (isSpire ? 0.46 : 0.24);
  glassCol += vec3(1.0, 0.99, 0.96) * (specTop * 1.35 + specKey * 0.72 + specRim * 0.30);
  glassCol += uRimColor * (uHover * 0.26 + fresnel * uHover * 0.40);

  float baseAlpha = isRing ? 0.46 : (isSpire ? 0.44 : 0.48);
  float frontAlpha = (baseAlpha + 0.48 * fresnel + 0.34 * specTop + 0.14 * diffKey + uHover * 0.12) * uOpacity * eclipse;
  float a = clamp(frontAlpha, 0.0, 0.96);
  fragColor = vec4(glassCol * a, a);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('Baku planet shader compile error:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function makeRotMat3(rx: number, ry: number, rz: number): Float32Array {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  const m00 = cz * cy - sz * sx * sy;
  const m01 = -sz * cx;
  const m02 = cz * sy + sz * sx * cy;

  const m10 = sz * cy + cz * sx * sy;
  const m11 = cz * cx;
  const m12 = sz * sy - cz * sx * cy;

  const m20 = -cx * sy;
  const m21 = sx;
  const m22 = cx * cy;

  return new Float32Array([
    m00, m10, m20,
    m01, m11, m21,
    m02, m12, m22,
  ]);
}

export class ScultaPlanetRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private meshes = new Map<string, MeshGpu>();
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private backdropTex: WebGLTexture | null = null;
  private hasBackdrop = false;
  private cssW = 1;
  private cssH = 1;
  public ready = false;
  private onLoaded?: () => void;

  constructor(canvas: HTMLCanvasElement, onLoaded?: () => void) {
    this.canvas = canvas;
    this.onLoaded = onLoaded;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      depth: true,
      premultipliedAlpha: true,
      powerPreference: 'default',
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
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('Baku planet program link error:', gl.getProgramInfoLog(prog));
      return;
    }
    this.prog = prog;
    for (const name of [
      'uViewport',
      'uCenter',
      'uRadiusPx',
      'uRot',
      'uBackdrop',
      'uHasBackdrop',
      'uSkyOffset',
      'uHeroSize',
      'uBaseColor',
      'uRimColor',
      'uKeyLightDir',
      'uHoleCenter',
      'uShadowR',
      'uIsBehind',
      'uOpacity',
      'uHover',
      'uBackPass',
      'uRefractPower',
    ]) {
      this.uniforms[name] = gl.getUniformLocation(prog, name);
    }

    // Create reusable GPU texture for live BlackHoleCanvas optical glass refraction
    const tex = gl.createTexture();
    if (tex) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, null);
      this.backdropTex = tex;
    }

    this.loadAllMeshes();
  }

  private async loadAllMeshes() {
    const gl = this.gl;
    if (!gl) return;
    const entries = Object.entries(PLANET_STYLES);
    await Promise.all(
      entries.map(async ([icon, st]) => {
        try {
          const res = await fetch(st.file);
          if (!res.ok) return;
          const text = await res.text();
          const data = parseBakuObj(text);
          if (!data.length) return;
          const vao = gl.createVertexArray();
          const vbo = gl.createBuffer();
          if (!vao || !vbo) return;
          gl.bindVertexArray(vao);
          gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
          gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
          gl.enableVertexAttribArray(1);
          gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
          gl.enableVertexAttribArray(2);
          gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
          gl.bindVertexArray(null);
          this.meshes.set(icon, { vao, count: data.length / 7 });
        } catch (err) {
          console.warn(`Failed to load Baku planet ${icon}:`, err);
        }
      }),
    );
    this.ready = this.meshes.size > 0;
    this.onLoaded?.();
  }

  public resize(cssW: number, cssH: number) {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(this.cssW * dpr));
    const h = Math.max(1, Math.round(this.cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  public render(
    items: PlanetRenderItem[],
    holeCx: number,
    holeCy: number,
    shadowR: number,
    isMobile: boolean,
    backdrop?: BackdropInfo,
  ) {
    const gl = this.gl;
    if (!gl || !this.prog || !this.ready) return;

    // Upload freshly drawn BlackHoleCanvas frame for real Snell glass refraction
    if (backdrop && backdrop.dirty && this.backdropTex && backdrop.canvas.width > 0 && backdrop.canvas.height > 0) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.backdropTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, backdrop.canvas);
        this.hasBackdrop = true;
      } catch {
        this.hasBackdrop = false;
      }
    }

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.prog);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);

    gl.uniform2f(this.uniforms.uViewport, this.cssW, this.cssH);
    gl.uniform2f(this.uniforms.uHoleCenter, holeCx, holeCy);
    gl.uniform1f(this.uniforms.uShadowR, shadowR);

    if (this.hasBackdrop && this.backdropTex && backdrop) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.backdropTex);
      gl.uniform1i(this.uniforms.uBackdrop, 0);
      gl.uniform1f(this.uniforms.uHasBackdrop, 1.0);
      gl.uniform2f(this.uniforms.uSkyOffset, backdrop.skyOffsetX, backdrop.skyOffsetY);
      gl.uniform2f(this.uniforms.uHeroSize, backdrop.heroW, backdrop.heroH);
    } else {
      gl.uniform1f(this.uniforms.uHasBackdrop, 0.0);
    }

    const sorted = [...items].sort((a, b) => a.z1 - b.z1);
    const baseRadiusPx = isMobile ? 31 : 41;

    for (let i = 0; i < sorted.length; i++) {
      const it = sorted[i];
      const gpu = this.meshes.get(it.icon);
      const st = PLANET_STYLES[it.icon];
      if (!gpu || !st) continue;

      gl.clear(gl.DEPTH_BUFFER_BIT);

      const radiusPx = baseRadiusPx * st.radiusScale * it.scale * (it.hovered ? 1.15 : 1.0);
      const rx = st.tiltX + Math.sin(it.spinAngle * st.tumbleRate) * 0.24;
      const ry = it.spinAngle * st.spinRate;
      const rz = st.tiltZ;
      const rot = makeRotMat3(rx, ry, rz);

      const lx = holeCx - it.px;
      const ly = -(holeCy - it.py);
      const lz = 135.0 - it.z1 * 0.25;

      gl.uniform2f(this.uniforms.uCenter, it.px, it.py);
      gl.uniform1f(this.uniforms.uRadiusPx, radiusPx);
      gl.uniformMatrix3fv(this.uniforms.uRot, false, rot);
      gl.uniform3f(this.uniforms.uBaseColor, st.baseColor[0], st.baseColor[1], st.baseColor[2]);
      gl.uniform3f(this.uniforms.uRimColor, st.rimColor[0], st.rimColor[1], st.rimColor[2]);
      gl.uniform3f(this.uniforms.uKeyLightDir, lx, ly, lz);
      gl.uniform1f(this.uniforms.uIsBehind, it.isBehind ? 1.0 : 0.0);
      gl.uniform1f(this.uniforms.uOpacity, it.opacity);
      gl.uniform1f(this.uniforms.uHover, it.hovered ? 1.0 : 0.0);
      gl.uniform1f(this.uniforms.uRefractPower, st.refractPower);

      gl.bindVertexArray(gpu.vao);

      // Pass 1: Back-facing internal crystal wall refraction
      gl.depthMask(false);
      gl.cullFace(gl.FRONT);
      gl.uniform1f(this.uniforms.uBackPass, 1.0);
      gl.drawArrays(gl.TRIANGLES, 0, gpu.count);

      // Pass 2: Front-facing refractive glass surface with RGB dispersion & studio specular
      gl.depthMask(true);
      gl.cullFace(gl.BACK);
      gl.uniform1f(this.uniforms.uBackPass, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, gpu.count);
    }

    gl.bindVertexArray(null);
    gl.depthMask(true);
  }
}
