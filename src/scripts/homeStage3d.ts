// Pure WebGL2 scroll-reactive morphing 3D homepage stage powered by Baku (Blender 5.3) sculptures.
// Loads /models/home/home_morph_shapes.bin (6 topology-matched 4,032-tri meshes) and performs
// continuous GPU-side vertex morphing, torsional scroll-velocity twist, pointer parallax,
// dual-pass iridescent optical glass shading, and 3 orbiting 3D satellite prisms.

export interface StageKeyframe {
  id: string;
  label: string;
  xFrac: number;          // horizontal viewport anchor [0..1]
  yFrac: number;          // vertical viewport anchor [0..1]
  scale: number;          // relative radius multiplier
  baseColor: [number, number, number];
  rimColor: [number, number, number];
  spinSpeed: number;
  tiltX: number;
  tiltZ: number;
}

export const STAGE_KEYFRAMES: StageKeyframe[] = [
  {
    id: 'posts',
    label: '01 PRISM',
    xFrac: 0.84,
    yFrac: 0.44,
    scale: 1.00,
    baseColor: [0.16, 0.90, 0.80],
    rimColor: [0.72, 1.00, 0.96],
    spinSpeed: 0.46,
    tiltX: 0.34,
    tiltZ: -0.18,
  },
  {
    id: 'services',
    label: '02 KNOT',
    xFrac: 0.14,
    yFrac: 0.50,
    scale: 1.12,
    baseColor: [0.10, 0.78, 1.00],
    rimColor: [0.74, 0.96, 1.00],
    spinSpeed: 0.54,
    tiltX: 0.48,
    tiltZ: 0.24,
  },
  {
    id: 'process',
    label: '03 TURBINE',
    xFrac: 0.85,
    yFrac: 0.52,
    scale: 1.08,
    baseColor: [0.98, 0.74, 0.32],
    rimColor: [1.00, 0.96, 0.72],
    spinSpeed: 0.66,
    tiltX: 0.56,
    tiltZ: -0.26,
  },
  {
    id: 'flagship',
    label: '04 VAULT',
    xFrac: 0.82,
    yFrac: 0.50,
    scale: 1.14,
    baseColor: [0.76, 0.44, 1.00],
    rimColor: [0.56, 0.95, 1.00],
    spinSpeed: 0.50,
    tiltX: 0.40,
    tiltZ: 0.22,
  },
  {
    id: 'about',
    label: '05 CORAL',
    xFrac: 0.15,
    yFrac: 0.48,
    scale: 1.06,
    baseColor: [0.20, 0.92, 0.60],
    rimColor: [0.76, 1.00, 0.88],
    spinSpeed: 0.42,
    tiltX: 0.36,
    tiltZ: -0.22,
  },
  {
    id: 'cta',
    label: '06 NOVA',
    xFrac: 0.81,
    yFrac: 0.52,
    scale: 1.18,
    baseColor: [1.00, 0.38, 0.28],
    rimColor: [1.00, 0.88, 0.54],
    spinSpeed: 0.58,
    tiltX: 0.44,
    tiltZ: 0.20,
  },
];

const VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosA;
layout(location = 1) in vec3 aNormA;
layout(location = 2) in vec3 aPosB;
layout(location = 3) in vec3 aNormB;

uniform vec2 uViewport;
uniform vec2 uCenter;
uniform float uRadiusPx;
uniform float uMorph;
uniform float uTwist;
uniform float uPulse;
uniform mat3 uRot;

out vec3 vNormal;
out vec3 vLocalPos;
out vec3 vWorldPos;

void main() {
  // Smooth GPU vertex morph between adjacent Blender-sculpted topologies
  vec3 pos = mix(aPosA, aPosB, uMorph);
  vec3 norm = normalize(mix(aNormA, aNormB, uMorph));

  // Dynamic elastic scroll-velocity torsion twist around local Y axis
  float ang = pos.y * uTwist;
  float ct = cos(ang), st = sin(ang);
  pos = vec3(pos.x * ct - pos.z * st, pos.y, pos.x * st + pos.z * ct);
  norm = normalize(vec3(norm.x * ct - norm.z * st, norm.y, norm.x * st + norm.z * ct));

  // Subtle organic breathing wave along vertices
  pos *= (1.0 + uPulse * 0.028 * sin(pos.y * 4.0 + pos.x * 3.0));

  vec3 rp = uRot * pos;
  vec3 rn = normalize(uRot * norm);

  float persp = 1.0 / (1.0 - rp.z * 0.22);
  vec2 screenPx = uCenter + vec2(rp.x, -rp.y) * (uRadiusPx * persp);

  vec2 ndc = (screenPx / uViewport) * 2.0 - 1.0;
  ndc.y = -ndc.y;

  float depth = clamp(-rp.z * 0.24 + 0.5, 0.02, 0.98);
  gl_Position = vec4(ndc, depth * 2.0 - 1.0, 1.0);

  vNormal = rn;
  vLocalPos = pos;
  vWorldPos = rp;
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vNormal;
in vec3 vLocalPos;
in vec3 vWorldPos;

uniform vec3 uBaseColor;
uniform vec3 uRimColor;
uniform vec3 uKeyDir;
uniform float uOpacity;
uniform float uBackPass;
uniform float uTime;

out vec4 fragColor;

void main() {
  // Reconstruct geometric normal from morphed world position so shading stays crisp during morphs
  vec3 dpdx = dFdx(vWorldPos);
  vec3 dpdy = dFdy(vWorldPos);
  vec3 geoN = normalize(cross(dpdx, dpdy));
  vec3 smoothN = normalize(vNormal);
  if (dot(geoN, smoothN) < 0.0) geoN = -geoN;

  // Blend Blender smooth normal with crisp screen-space normal for architectural crystal gleam
  vec3 N = normalize(mix(smoothN, geoN, 0.28));
  if (uBackPass > 0.5) N = -N;
  vec3 V = vec3(0.0, 0.0, 1.0);

  vec3 Lkey = normalize(uKeyDir);
  vec3 Lcool = normalize(vec3(0.68, -0.35, 0.52));
  vec3 Ltop = normalize(vec3(-0.32, 0.88, 0.44));

  float diffKey = max(dot(N, Lkey), 0.0);
  float diffCool = max(dot(N, Lcool), 0.0);
  float diffTop = max(dot(N, Ltop), 0.0);

  vec3 Hkey = normalize(Lkey + V);
  vec3 Htop = normalize(Ltop + V);
  vec3 Hcool = normalize(Lcool + V);
  float specKey = pow(max(dot(N, Hkey), 0.0), 54.0);
  float specTop = pow(max(dot(N, Htop), 0.0), 86.0);
  float specCool = pow(max(dot(N, Hcool), 0.0), 26.0);

  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - ndotv, 2.35);
  float rimEdge = pow(1.0 - ndotv, 4.4);

  // Subtle iridescent prismatic interference along sculpted folds
  float phase = ndotv * 5.8 + vWorldPos.y * 1.6 + uTime * 0.45;
  vec3 irid = vec3(
    0.5 + 0.5 * sin(phase),
    0.5 + 0.5 * sin(phase + 2.094),
    0.5 + 0.5 * sin(phase + 4.188)
  );

  // Depth-sculpted inner contour glow (folds catch internal refracted light)
  float fold = clamp((length(vLocalPos) - 0.55) * 1.45, 0.0, 1.0);
  float innerGlow = 0.28 + 0.72 * fold;

  if (uBackPass > 0.5) {
    // Translucent refracted back-wall caustics inside the glass sculpture
    vec3 backCol = uBaseColor * (0.38 + 0.52 * diffKey + 0.30 * diffCool) * innerGlow;
    backCol += uRimColor * fresnel * 0.55;
    backCol += irid * rimEdge * 0.25;
    float ba = clamp((0.12 + 0.22 * fresnel + 0.08 * diffTop) * uOpacity, 0.0, 0.42);
    fragColor = vec4(backCol * ba, ba);
    return;
  }

  // Front refractive blown-glass surface: sheer tinted center + gleaming iridescent rim + studio glints
  vec3 body = uBaseColor * (0.20 + 0.68 * diffKey + 0.42 * diffTop + 0.26 * diffCool) * innerGlow;
  body += vec3(1.0, 0.88, 0.72) * (diffKey * 0.16);
  body = mix(body, uRimColor * 1.24, fresnel * 0.82);
  body += irid * rimEdge * 0.36;
  body += vec3(1.0, 0.99, 0.97) * (specTop * 1.25 + specKey * 0.88 + specCool * 0.34);

  float fa = clamp((0.20 + 0.56 * fresnel + 0.36 * specTop + 0.20 * specKey + 0.12 * diffKey) * uOpacity, 0.0, 0.88);
  fragColor = vec4(body * fa, fa);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('HomeStage3D shader error:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function makeRotMat3(rx: number, ry: number, rz: number): Float32Array {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  return new Float32Array([
    cz * cy - sz * sx * sy, sz * cy + cz * sx * sy, -cx * sy,
    -sz * cx,               cz * cx,                sx,
    cz * sy + sz * sx * cy, sz * sy - cz * sx * cy, cx * cy,
  ]);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export class HomeStage3DRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private ebo: WebGLBuffer | null = null;
  private shapeBuffers: WebGLBuffer[] = [];
  private satVbo: WebGLBuffer | null = null;
  private satEbo: WebGLBuffer | null = null;
  private satIndexCount = 0;
  private indexCount = 0;
  private numShapes = 0;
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
      console.warn('HomeStage3D link error:', gl.getProgramInfoLog(prog));
      return;
    }
    this.prog = prog;
    for (const name of [
      'uViewport',
      'uCenter',
      'uRadiusPx',
      'uMorph',
      'uTwist',
      'uPulse',
      'uRot',
      'uBaseColor',
      'uRimColor',
      'uKeyDir',
      'uOpacity',
      'uBackPass',
      'uTime',
    ]) {
      this.uniforms[name] = gl.getUniformLocation(prog, name);
    }

    this.loadMorphBinary();
  }

  private async loadMorphBinary() {
    const gl = this.gl;
    if (!gl) return;
    try {
      const res = await fetch('/models/home/home_morph_shapes.bin');
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      const dv = new DataView(buf);
      const magic = dv.getUint32(0, true);
      if (magic !== 0x4D525048) return; // 'MRPH'

      const numShapes = dv.getUint32(4, true);
      const numVerts = dv.getUint32(8, true);
      const numIndices = dv.getUint32(12, true);

      const idxByteOffset = 16;
      const indices = new Uint16Array(buf, idxByteOffset, numIndices);
      const ebo = gl.createBuffer();
      if (!ebo) return;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      this.ebo = ebo;
      this.indexCount = numIndices;
      this.numShapes = numShapes;

      let offset = idxByteOffset + indices.byteLength;
      const shapeFloats = numVerts * 6;
      const shapeByteLen = shapeFloats * 2;
      for (let s = 0; s < numShapes; s++) {
        const q = new Int16Array(buf, offset, shapeFloats);
        const f = new Float32Array(shapeFloats);
        for (let i = 0; i < numVerts; i++) {
          const k = i * 6;
          f[k]     = q[k] / 32000;
          f[k + 1] = q[k + 1] / 32000;
          f[k + 2] = q[k + 2] / 32000;
          f[k + 3] = q[k + 3] / 32767;
          f[k + 4] = q[k + 4] / 32767;
          f[k + 5] = q[k + 5] / 32767;
        }
        const vbo = gl.createBuffer();
        if (vbo) {
          gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
          gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW);
          this.shapeBuffers.push(vbo);
        }
        offset += shapeByteLen;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, null);

      // Lightweight 12-triangle faceted crystal bipyramid for orbiting 3D glass satellites
      // (avoids re-drawing 4,032-tri morph meshes 3x per frame -> ~4x faster GPU/mobile render)
      const sides = 6;
      const sv: number[] = [0, 1.15, 0, 0, 1, 0, 0, -1.15, 0, 0, -1, 0];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        sv.push(ca * 0.78, 0, sa * 0.78, ca, 0, sa);
      }
      const si: number[] = [];
      for (let i = 0; i < sides; i++) {
        const ni = (i + 1) % sides;
        si.push(0, 2 + ni, 2 + i);
        si.push(1, 2 + i, 2 + ni);
      }
      const satVbo = gl.createBuffer();
      const satEbo = gl.createBuffer();
      if (satVbo && satEbo) {
        gl.bindBuffer(gl.ARRAY_BUFFER, satVbo);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sv), gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, satEbo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(si), gl.STATIC_DRAW);
        this.satVbo = satVbo;
        this.satEbo = satEbo;
        this.satIndexCount = si.length;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);

      this.ready = this.shapeBuffers.length >= 2 && this.indexCount > 0;
      this.onLoaded?.();
    } catch (err) {
      console.warn('HomeStage3D failed to load morph binary:', err);
    }
  }

  public resize(cssW: number, cssH: number) {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.round(this.cssW * dpr));
    const h = Math.max(1, Math.round(this.cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  private drawSatellite(
    cx: number,
    cy: number,
    radiusPx: number,
    rx: number,
    ry: number,
    rz: number,
    baseColor: [number, number, number],
    rimColor: [number, number, number],
    keyDir: [number, number, number],
    opacity: number,
    time: number,
  ) {
    const gl = this.gl!;
    if (!this.satVbo || !this.satEbo) return;
    gl.clear(gl.DEPTH_BUFFER_BIT);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.satVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.satEbo);

    gl.uniform2f(this.uniforms.uCenter, cx, cy);
    gl.uniform1f(this.uniforms.uRadiusPx, radiusPx);
    gl.uniform1f(this.uniforms.uMorph, 0.0);
    gl.uniform1f(this.uniforms.uTwist, 0.0);
    gl.uniform1f(this.uniforms.uPulse, 0.0);
    gl.uniformMatrix3fv(this.uniforms.uRot, false, makeRotMat3(rx, ry, rz));
    gl.uniform3f(this.uniforms.uBaseColor, baseColor[0], baseColor[1], baseColor[2]);
    gl.uniform3f(this.uniforms.uRimColor, rimColor[0], rimColor[1], rimColor[2]);
    gl.uniform3f(this.uniforms.uKeyDir, keyDir[0], keyDir[1], keyDir[2]);
    gl.uniform1f(this.uniforms.uOpacity, opacity);
    gl.uniform1f(this.uniforms.uTime, time);

    gl.depthMask(false);
    gl.cullFace(gl.FRONT);
    gl.uniform1f(this.uniforms.uBackPass, 1.0);
    gl.drawElements(gl.TRIANGLES, this.satIndexCount, gl.UNSIGNED_SHORT, 0);

    gl.depthMask(true);
    gl.cullFace(gl.BACK);
    gl.uniform1f(this.uniforms.uBackPass, 0.0);
    gl.drawElements(gl.TRIANGLES, this.satIndexCount, gl.UNSIGNED_SHORT, 0);
  }

  private drawMesh(
    idxA: number,
    idxB: number,
    morph: number,
    cx: number,
    cy: number,
    radiusPx: number,
    rx: number,
    ry: number,
    rz: number,
    twist: number,
    pulse: number,
    baseColor: [number, number, number],
    rimColor: [number, number, number],
    keyDir: [number, number, number],
    opacity: number,
    time: number,
  ) {
    const gl = this.gl!;
    gl.clear(gl.DEPTH_BUFFER_BIT);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.shapeBuffers[idxA]);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.shapeBuffers[idxB]);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 24, 12);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo);

    gl.uniform2f(this.uniforms.uCenter, cx, cy);
    gl.uniform1f(this.uniforms.uRadiusPx, radiusPx);
    gl.uniform1f(this.uniforms.uMorph, morph);
    gl.uniform1f(this.uniforms.uTwist, twist);
    gl.uniform1f(this.uniforms.uPulse, pulse);
    gl.uniformMatrix3fv(this.uniforms.uRot, false, makeRotMat3(rx, ry, rz));
    gl.uniform3f(this.uniforms.uBaseColor, baseColor[0], baseColor[1], baseColor[2]);
    gl.uniform3f(this.uniforms.uRimColor, rimColor[0], rimColor[1], rimColor[2]);
    gl.uniform3f(this.uniforms.uKeyDir, keyDir[0], keyDir[1], keyDir[2]);
    gl.uniform1f(this.uniforms.uOpacity, opacity);
    gl.uniform1f(this.uniforms.uTime, time);

    // Pass 1: Back-facing refracted interior wall
    gl.depthMask(false);
    gl.cullFace(gl.FRONT);
    gl.uniform1f(this.uniforms.uBackPass, 1.0);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);

    // Pass 2: Front-facing iridescent blown-glass surface
    gl.depthMask(true);
    gl.cullFace(gl.BACK);
    gl.uniform1f(this.uniforms.uBackPass, 0.0);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  public render(state: {
    phase: number;      // [0 .. numShapes-1]
    visibility: number; // [0 .. 1] fade-in after hero
    time: number;
    scrollSpin: number;
    twist: number;
    ptrX: number;       // [-1 .. 1]
    ptrY: number;       // [-1 .. 1]
    isMobile: boolean;
  }) {
    const gl = this.gl;
    if (!gl || !this.prog || !this.ready) return;

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (state.visibility <= 0.005) return;

    const maxIdx = Math.min(this.numShapes, STAGE_KEYFRAMES.length) - 1;
    const clamped = Math.max(0, Math.min(maxIdx, state.phase));
    const idxA = Math.min(maxIdx, Math.floor(clamped));
    const idxB = Math.min(maxIdx, idxA + 1);
    const t = smoothstep01(clamped - idxA);

    const kfA = STAGE_KEYFRAMES[idxA];
    const kfB = STAGE_KEYFRAMES[idxB];

    // Smooth curved horizontal sweep between flanks + subtle arc lift mid-transition
    const arcLift = Math.sin(t * Math.PI) * 0.06;
    const xFrac = state.isMobile
      ? 0.5 + (lerp(kfA.xFrac, kfB.xFrac, t) - 0.5) * 0.45
      : lerp(kfA.xFrac, kfB.xFrac, t);
    const yFrac = lerp(kfA.yFrac, kfB.yFrac, t) - arcLift;

    const baseR = state.isMobile
      ? Math.min(this.cssW * 0.34, 150)
      : Math.min(this.cssW * 0.21, this.cssH * 0.36, 280);
    const radiusPx = baseR * lerp(kfA.scale, kfB.scale, t) * (0.86 + 0.14 * state.visibility);

    const cx = xFrac * this.cssW + state.ptrX * (state.isMobile ? 10 : 28);
    const cy = yFrac * this.cssH + state.ptrY * (state.isMobile ? 8 : 22) + Math.sin(state.time * 0.85) * 10;

    const baseColor: [number, number, number] = [
      lerp(kfA.baseColor[0], kfB.baseColor[0], t),
      lerp(kfA.baseColor[1], kfB.baseColor[1], t),
      lerp(kfA.baseColor[2], kfB.baseColor[2], t),
    ];
    const rimColor: [number, number, number] = [
      lerp(kfA.rimColor[0], kfB.rimColor[0], t),
      lerp(kfA.rimColor[1], kfB.rimColor[1], t),
      lerp(kfA.rimColor[2], kfB.rimColor[2], t),
    ];

    // Continuous spin + barrel-roll impulse during shape transitions + pointer tilt
    const rx = lerp(kfA.tiltX, kfB.tiltX, t) + state.ptrY * 0.34 + Math.sin(state.time * 0.52) * 0.14;
    const ry = state.time * lerp(kfA.spinSpeed, kfB.spinSpeed, t) + state.scrollSpin + t * Math.PI * 0.75 + state.ptrX * 0.42;
    const rz = lerp(kfA.tiltZ, kfB.tiltZ, t) + Math.cos(state.time * 0.41) * 0.10;
    const keyDir: [number, number, number] = [-0.62 - state.ptrX * 0.35, 0.74 - state.ptrY * 0.30, 0.65];

    gl.useProgram(this.prog);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.uniform2f(this.uniforms.uViewport, this.cssW, this.cssH);

    // 3 smaller orbiting 3D satellite prisms (farther satellites drawn first, closer drawn on top)
    const satSpecs = [
      { orbitA: state.time * 0.62 + state.scrollSpin * 0.5, orbitR: 1.48, yScale: 0.42, sz: 0.18, sIdx: (idxA + 2) % this.numShapes },
      { orbitA: -state.time * 0.48 + 2.2 - state.scrollSpin * 0.35, orbitR: 1.72, yScale: 0.52, sz: 0.13, sIdx: (idxA + 4) % this.numShapes },
      { orbitA: state.time * 0.80 + 4.3 + state.scrollSpin * 0.6, orbitR: 1.26, yScale: 0.35, sz: 0.10, sIdx: (idxA + 1) % this.numShapes },
    ];
    const sats = satSpecs.map((s) => {
      const zDepth = Math.sin(s.orbitA);
      return {
        ...s,
        zDepth,
        sx: cx + Math.cos(s.orbitA) * radiusPx * s.orbitR,
        sy: cy + Math.sin(s.orbitA) * radiusPx * s.orbitR * s.yScale - Math.cos(s.orbitA * 0.7) * 18,
      };
    });

    // Draw far crystal satellites (behind main sculpture)
    for (const s of sats) {
      if (s.zDepth >= 0) continue;
      this.drawSatellite(
        s.sx,
        s.sy,
        radiusPx * s.sz,
        rx + s.orbitA * 0.6,
        -ry * 1.4 + s.sIdx,
        rz + 0.4,
        rimColor,
        baseColor,
        keyDir,
        state.visibility * 0.65,
        state.time,
      );
    }

    // Draw main hero-scale morphing Baku 3D sculpture
    this.drawMesh(
      idxA,
      idxB,
      t,
      cx,
      cy,
      radiusPx,
      rx,
      ry,
      rz,
      state.twist + Math.sin(t * Math.PI) * 0.85,
      Math.sin(state.time * 1.15),
      baseColor,
      rimColor,
      keyDir,
      state.visibility * (state.isMobile ? 0.58 : 0.84),
      state.time,
    );

    // Draw near crystal satellites (sweeping in front of main sculpture)
    for (const s of sats) {
      if (s.zDepth < 0) continue;
      this.drawSatellite(
        s.sx,
        s.sy,
        radiusPx * s.sz * 1.12,
        rx + s.orbitA * 0.6,
        -ry * 1.4 + s.sIdx,
        rz - 0.35,
        rimColor,
        baseColor,
        keyDir,
        state.visibility * 0.82,
        state.time,
      );
    }

    gl.depthMask(true);
  }
}
