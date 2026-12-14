// Pure WebGL2 optical-glass renderer for watertight 3D Sculta planet meshes (.obj).
// Zero external dependencies; renders back-face interior refraction + front-face flat-shaded
// faceted topography with Fresnel glass rims, dynamic black-hole key lighting, and curved
// event-horizon eclipse masking.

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
}

const PLANET_STYLES: Record<string, PlanetStyle> = {
  blackhole: {
    file: '/models/planets/planet_chatter.obj',
    baseColor: [0.14, 0.90, 0.80],
    rimColor: [0.68, 1.0, 0.96],
    radiusScale: 0.78, // Twin rings span ~2.1x core radius
    tiltX: 0.42,
    tiltZ: -0.26,
    spinRate: 0.42,
    tumbleRate: 0.0,
  },
  keyboard: {
    file: '/models/planets/planet_kayber.obj',
    baseColor: [0.06, 0.84, 1.0],
    rimColor: [1.0, 0.94, 0.44],
    radiusScale: 0.96,
    tiltX: 0.34,
    tiltZ: 0.22,
    spinRate: 0.56,
    tumbleRate: 0.18,
  },
  youtube: {
    file: '/models/planets/planet_youtube.obj',
    baseColor: [1.0, 0.24, 0.24],
    rimColor: [1.0, 0.72, 0.54],
    radiusScale: 0.94,
    tiltX: 0.36,
    tiltZ: -0.18,
    spinRate: 0.48,
    tumbleRate: 0.08,
  },
  memory: {
    file: '/models/planets/planet_hindsight.obj',
    baseColor: [0.40, 0.88, 0.95],
    rimColor: [0.88, 1.0, 1.0],
    radiusScale: 0.92,
    tiltX: 0.28,
    tiltZ: 0.16,
    spinRate: 0.52,
    tumbleRate: 0.12,
  },
  brick: {
    file: '/models/planets/planet_brick.obj',
    baseColor: [1.0, 0.78, 0.36],
    rimColor: [1.0, 0.95, 0.70],
    radiusScale: 0.98,
    tiltX: 0.48,
    tiltZ: -0.30,
    spinRate: 0.38,
    tumbleRate: 0.22,
  },
  spotify: {
    file: '/models/planets/planet_spotify.obj',
    baseColor: [0.20, 0.92, 0.54],
    rimColor: [0.72, 1.0, 0.84],
    radiusScale: 0.88, // Includes orbiting 3D moon
    tiltX: 0.32,
    tiltZ: 0.24,
    spinRate: 0.62,
    tumbleRate: 0.06,
  },
};

function parseObjToFlatInterleaved(text: string): Float32Array {
  const verts: number[] = [];
  const out: number[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line[0] === '#') continue;
    if (line[0] === 'v' && line[1] === ' ') {
      const p = line.split(/\s+/);
      // Sculta exports Z-up; convert to Y-up (x, z, -y) for standard 3D planetary spin
      verts.push(parseFloat(p[1]), parseFloat(p[3]), -parseFloat(p[2]));
    } else if (line[0] === 'f' && line[1] === ' ') {
      const tokens = line.split(/\s+/).slice(1);
      const idx: number[] = [];
      for (let t = 0; t < tokens.length; t++) {
        const raw = parseInt(tokens[t].split('/')[0], 10);
        idx.push(raw < 0 ? verts.length / 3 + raw : raw - 1);
      }
      for (let k = 1; k + 1 < idx.length; k++) {
        const a = idx[0] * 3;
        const b = idx[k] * 3;
        const c = idx[k + 1] * 3;
        const ax = verts[a], ay = verts[a + 1], az = verts[a + 2];
        const bx = verts[b], by = verts[b + 1], bz = verts[b + 2];
        const cx = verts[c], cy = verts[c + 1], cz = verts[c + 2];
        const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
        const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
        let nx = e1y * e2z - e1z * e2y;
        let ny = e1z * e2x - e1x * e2z;
        let nz = e1x * e2y - e1y * e2x;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
        out.push(
          ax, ay, az, nx, ny, nz,
          bx, by, bz, nx, ny, nz,
          cx, cy, cz, nx, ny, nz,
        );
      }
    }
  }
  return new Float32Array(out);
}

const VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;

uniform vec2 uViewport;
uniform vec2 uCenter;
uniform float uRadiusPx;
uniform mat3 uRot;

out vec3 vNormal;
out vec3 vLocalPos;
out vec2 vScreenPos;

void main() {
  vec3 rp = uRot * aPos;
  vec3 rn = normalize(uRot * aNorm);

  // Subtle local 3D perspective for each sculpted planet
  float persp = 1.0 / (1.0 - rp.z * 0.16);
  vec2 screenPx = uCenter + vec2(rp.x, -rp.y) * (uRadiusPx * persp);

  vec2 ndc = (screenPx / uViewport) * 2.0 - 1.0;
  ndc.y = -ndc.y;

  // Depth in [-1, 1] (closer z -> smaller gl_Position.z)
  float depth = clamp(-rp.z * 0.22 + 0.5, 0.02, 0.98);
  gl_Position = vec4(ndc, depth * 2.0 - 1.0, 1.0);

  vNormal = rn;
  vLocalPos = rp;
  vScreenPos = screenPx;
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vNormal;
in vec3 vLocalPos;
in vec2 vScreenPos;

uniform vec3 uBaseColor;
uniform vec3 uRimColor;
uniform vec3 uKeyLightDir;
uniform vec2 uHoleCenter;
uniform float uShadowR;
uniform float uIsBehind;
uniform float uOpacity;
uniform float uHover;
uniform float uBackPass;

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

  // Warm accretion-disk key light from black hole + crisp studio top-left key + cool back rim
  vec3 Lkey = normalize(uKeyLightDir);
  vec3 Ltop = normalize(vec3(-0.62, 0.76, 0.52));
  vec3 Lrim = normalize(vec3(0.55, -0.45, 0.35));

  float diffKey = max(dot(N, Lkey), 0.0);
  float diffTop = max(dot(N, Ltop), 0.0);
  float diffRim = max(dot(N, Lrim), 0.0);

  vec3 Hkey = normalize(Lkey + V);
  vec3 Htop = normalize(Ltop + V);
  float specKey = pow(max(dot(N, Hkey), 0.0), 26.0);
  float specTop = pow(max(dot(N, Htop), 0.0), 44.0);

  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - ndotv, 1.85);

  // High-contrast faceted relief lighting so craters, spires, rings & mountains pop in 3D glass
  float facetShade = 0.22 + 0.74 * diffKey + 0.54 * diffTop + 0.20 * diffRim;

  vec3 warmAccretion = vec3(1.0, 0.86, 0.62);
  vec3 glassBody = uBaseColor * facetShade;
  glassBody += warmAccretion * (diffKey * 0.28);
  glassBody = mix(glassBody, uRimColor * 1.18, fresnel * 0.78);
  glassBody += vec3(1.0, 0.99, 0.96) * (specTop * 1.05 + specKey * 0.55);
  glassBody += uRimColor * (uHover * 0.28 + fresnel * uHover * 0.34);

  if (uBackPass > 0.5) {
    // Translucent internal back-wall crystal facets refracting inside the glass body
    float backAlpha = (0.18 + 0.22 * fresnel + 0.10 * diffTop) * uOpacity * eclipse;
    vec3 backCol = (uBaseColor * (0.45 + 0.45 * diffTop) + uRimColor * fresnel * 0.45);
    fragColor = vec4(backCol * backAlpha, clamp(backAlpha, 0.0, 0.48));
  } else {
    // Premultiplied optical glass front surface: crystal-clear center + gleaming faceted bevel rims
    float frontAlpha = (0.34 + 0.56 * fresnel + 0.28 * specTop + 0.14 * diffKey + uHover * 0.10) * uOpacity * eclipse;
    float a = clamp(frontAlpha, 0.0, 0.95);
    fragColor = vec4(glassBody * a, a);
  }
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('Sculta planet shader compile error:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function makeRotMat3(rx: number, ry: number, rz: number): Float32Array {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  // R = Rz * Rx * Ry (column-major for WebGL mat3)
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
      console.warn('Sculta planet program link error:', gl.getProgramInfoLog(prog));
      return;
    }
    this.prog = prog;
    for (const name of [
      'uViewport',
      'uCenter',
      'uRadiusPx',
      'uRot',
      'uBaseColor',
      'uRimColor',
      'uKeyLightDir',
      'uHoleCenter',
      'uShadowR',
      'uIsBehind',
      'uOpacity',
      'uHover',
      'uBackPass',
    ]) {
      this.uniforms[name] = gl.getUniformLocation(prog, name);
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
          const data = parseObjToFlatInterleaved(text);
          if (!data.length) return;
          const vao = gl.createVertexArray();
          const vbo = gl.createBuffer();
          if (!vao || !vbo) return;
          gl.bindVertexArray(vao);
          gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
          gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
          gl.enableVertexAttribArray(1);
          gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
          gl.bindVertexArray(null);
          this.meshes.set(icon, { vao, count: data.length / 6 });
        } catch (err) {
          console.warn(`Failed to load Sculta planet ${icon}:`, err);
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
  ) {
    const gl = this.gl;
    if (!gl || !this.prog || !this.ready) return;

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

    // Painter's sort back-to-front so overlapping translucent glass planets blend accurately
    const sorted = [...items].sort((a, b) => a.z1 - b.z1);
    const baseRadiusPx = isMobile ? 28 : 37;

    for (let i = 0; i < sorted.length; i++) {
      const it = sorted[i];
      const gpu = this.meshes.get(it.icon);
      const st = PLANET_STYLES[it.icon];
      if (!gpu || !st) continue;

      // Clear local depth per planet so every planet's own back/front faces depth-sort cleanly
      gl.clear(gl.DEPTH_BUFFER_BIT);

      const radiusPx = baseRadiusPx * st.radiusScale * it.scale * (it.hovered ? 1.14 : 1.0);
      const rx = st.tiltX + Math.sin(it.spinAngle * st.tumbleRate) * 0.22;
      const ry = it.spinAngle * st.spinRate;
      const rz = st.tiltZ;
      const rot = makeRotMat3(rx, ry, rz);

      // Light coming from the glowing black hole accretion disk toward this planet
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

      gl.bindVertexArray(gpu.vao);

      // Pass 1: Back-facing interior crystal facets (refracted through glass body)
      gl.depthMask(false);
      gl.cullFace(gl.FRONT);
      gl.uniform1f(this.uniforms.uBackPass, 1.0);
      gl.drawArrays(gl.TRIANGLES, 0, gpu.count);

      // Pass 2: Front-facing flat-shaded relief facets + Fresnel glass rim
      gl.depthMask(true);
      gl.cullFace(gl.BACK);
      gl.uniform1f(this.uniforms.uBackPass, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, gpu.count);
    }

    gl.bindVertexArray(null);
    gl.depthMask(true);
  }
}
