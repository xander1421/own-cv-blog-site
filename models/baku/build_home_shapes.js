// Baku (Blender 5.3 Psychoscript) builder for 6 topology-matched 3D Homepage Morph Shapes.
// Every shape shares exact vertex count & triangle connectivity (NU x NV parametric mesh),
// enabling buttery-smooth vertex-by-vertex 3D morphing in WebGL2 as the user scrolls
// through Latest Posts -> Services -> Process -> Flagship -> About/FAQ -> Final CTA.
//
// Exports:
//   - public/models/home/home_morph_shapes.bin (packed Uint16 indices + 6 Float32 pos/normal targets)
//   - models/baku/home_shapes.blend
//   - scratch/shots/baku-home-shapes-cycles.png (GPU OptiX Cycles 3x2 glass studio preview)

import bpy from 'bpy';
import { Vector } from 'mathutils';

const D = bpy.data;
const C = bpy.context;

await ba.session.reset({ width: 1440, height: 960, fps: 24 });

const NU = 56;
const NV = 36;
const NUM_VERTS = NU * NV;

// Build shared triangle index list (wraps seamlessly in both u and v)
const triIndices = new Uint16Array(NU * NV * 6);
let ti = 0;
for (let i = 0; i < NU; i++) {
  const ni = (i + 1) % NU;
  for (let j = 0; j < NV; j++) {
    const nj = (j + 1) % NV;
    const a = i * NV + j;
    const b = ni * NV + j;
    const c = ni * NV + nj;
    const d = i * NV + nj;
    triIndices[ti++] = a; triIndices[ti++] = b; triIndices[ti++] = c;
    triIndices[ti++] = a; triIndices[ti++] = c; triIndices[ti++] = d;
  }
}

function hash3(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const lerp = (a, b, t) => a + (b - a) * t;
  const x00 = lerp(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), ux);
  const x10 = lerp(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), ux);
  const x01 = lerp(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), ux);
  const x11 = lerp(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), ux);
  return lerp(lerp(x00, x10, uy), lerp(x01, x11, uy), uz) * 2 - 1;
}

// Helper: evaluate a parametric 3D surface (u in [0, 2pi), v in [0, 2pi)) into Y-up pos + smooth normals
function buildParametricShape(evalPt) {
  const rawPos = new Float32Array(NUM_VERTS * 3);
  let maxR = 0.001;
  for (let i = 0; i < NU; i++) {
    const u = (i / NU) * Math.PI * 2;
    for (let j = 0; j < NV; j++) {
      const v = (j / NV) * Math.PI * 2;
      const [x, y, z] = evalPt(u, v);
      const idx = (i * NV + j) * 3;
      rawPos[idx] = x;
      rawPos[idx + 1] = y;
      rawPos[idx + 2] = z;
      const r = Math.hypot(x, y, z);
      if (r > maxR) maxR = r;
    }
  }
  const inv = 1.0 / maxR;
  for (let k = 0; k < rawPos.length; k++) rawPos[k] *= inv;

  // Area-weighted smooth vertex normals
  const norms = new Float32Array(NUM_VERTS * 3);
  for (let t = 0; t < triIndices.length; t += 3) {
    const ia = triIndices[t] * 3;
    const ib = triIndices[t + 1] * 3;
    const ic = triIndices[t + 2] * 3;
    const ax = rawPos[ia], ay = rawPos[ia + 1], az = rawPos[ia + 2];
    const bx = rawPos[ib], by = rawPos[ib + 1], bz = rawPos[ib + 2];
    const cx = rawPos[ic], cy = rawPos[ic + 1], cz = rawPos[ic + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    norms[ia] += nx; norms[ia + 1] += ny; norms[ia + 2] += nz;
    norms[ib] += nx; norms[ib + 1] += ny; norms[ib + 2] += nz;
    norms[ic] += nx; norms[ic + 1] += ny; norms[ic + 2] += nz;
  }
  for (let i = 0; i < NUM_VERTS; i++) {
    const k = i * 3;
    const len = Math.hypot(norms[k], norms[k + 1], norms[k + 2]) || 1;
    norms[k] /= len; norms[k + 1] /= len; norms[k + 2] /= len;
  }
  return { pos: rawPos, norm: norms };
}

// Helper for parametric tube along closed 3D space curve C(u) with Frenet-Bishop frame
function tubeAlongCurve(curveFn, tubeRadiusFn) {
  const eps = 0.002;
  return (u, v) => {
    const p = curveFn(u);
    const pm = curveFn(u - eps);
    const pp = curveFn(u + eps);
    let tx = pp[0] - pm[0], ty = pp[1] - pm[1], tz = pp[2] - pm[2];
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tx /= tLen; ty /= tLen; tz /= tLen;

    // Reference up vector that avoids gimbal lock
    let rx = 0, ry = 1, rz = 0;
    if (Math.abs(ty) > 0.92) { rx = 1; ry = 0; rz = 0; }
    // N = normalize(T x ref)
    let nx = ty * rz - tz * ry;
    let ny = tz * rx - tx * rz;
    let nz = tx * ry - ty * rx;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen; ny /= nLen; nz /= nLen;
    // B = T x N
    const bx = ty * nz - tz * ny;
    const by = tz * nx - tx * nz;
    const bz = tx * ny - ty * nx;

    const r = tubeRadiusFn(u, v);
    const cv = Math.cos(v), sv = Math.sin(v);
    return [
      p[0] + r * (cv * nx + sv * bx),
      p[1] + r * (cv * ny + sv * by),
      p[2] + r * (cv * nz + sv * bz),
    ];
  };
}

// =========================================================================
// 6 RADICALLY DISTINCT 3D HOMEPAGE SCULPTURES (exact shared topology!)
// =========================================================================

// 0. SINGULARITY CRYSTAL PRISM (Hero exit -> Latest Writing) — seamless 6-fluted crystal torus-gem
const shape0 = buildParametricShape((u, v) => {
  const R = 0.56;
  const flute = 1.0 + 0.24 * Math.cos(u * 6.0) + 0.14 * Math.cos(v * 3.0 + u * 3.0);
  const r = 0.34 * flute;
  const rx = R + r * Math.cos(v);
  const ry = r * Math.sin(v) * 1.24 + 0.12 * Math.sin(u * 6.0);
  return [rx * Math.cos(u), ry, rx * Math.sin(u)];
});

// 1. TWISTED TREFOIL TORUS KNOT (Services — Cloud & Kubernetes) — dramatic 3-loop sculpted knot
const shape1 = buildParametricShape(
  tubeAlongCurve(
    (u) => {
      const p = 2, q = 3;
      const r = 0.62 + 0.28 * Math.cos(q * u);
      return [
        r * Math.cos(p * u),
        0.38 * Math.sin(q * u),
        r * Math.sin(p * u),
      ];
    },
    (u, v) => 0.19 + 0.045 * Math.cos(v * 4.0 + u * 6.0)
  )
);

// 2. GYROSCOPIC HELIX TURBINE (Process — 01 / 02 / 03) — sculpted 3-rib precision ring-turbine
const shape2 = buildParametricShape((u, v) => {
  const twist = v + u * 3.0;
  const R = 0.72 + 0.14 * Math.cos(u * 3.0);
  const rx = 0.26 * (1.0 + 0.34 * Math.cos(twist * 3.0));
  const ry = 0.18 * (1.0 + 0.26 * Math.sin(twist * 3.0));
  const cx = Math.cos(v) * rx;
  const sy = Math.sin(v) * ry;
  const rotA = u * 1.5;
  const lR = cx * Math.cos(rotA) - sy * Math.sin(rotA);
  const lY = cx * Math.sin(rotA) + sy * Math.cos(rotA);
  return [
    (R + lR) * Math.cos(u),
    lY + 0.18 * Math.sin(u * 3.0),
    (R + lR) * Math.sin(u),
  ];
});

// 3. CRYPTOGRAPHIC DOUBLE-HELIX VAULT (Flagship — Chatter E2EE) — harmonic (3,4) cipher shell
const shape3 = buildParametricShape(
  tubeAlongCurve(
    (u) => {
      const p = 3, q = 4;
      const r = 0.60 + 0.26 * Math.cos(q * u);
      return [
        r * Math.cos(p * u),
        0.44 * Math.sin(q * u),
        r * Math.sin(p * u),
      ];
    },
    (u, v) => 0.15 + 0.042 * Math.cos(v * 5.0 - u * 4.0)
  )
);

// 4. ORGANIC TECTONIC CORAL SHELL (About & FAQ) — seamless sculpted liquid-glass organic coral ring
const shape4 = buildParametricShape((u, v) => {
  const wave = 0.16 * Math.sin(u * 4.0 + v * 2.0) + 0.10 * Math.cos(u * 3.0 - v * 3.0);
  const R = 0.58 + 0.14 * Math.cos(u * 2.0) + wave * 0.45;
  const r = 0.30 + 0.09 * Math.sin(v * 3.0 + u * 2.0) + 0.06 * noise3(Math.cos(u) * 2.4, Math.sin(v) * 2.4, Math.sin(u) * 2.4);
  const rx = R + r * Math.cos(v);
  const ry = r * Math.sin(v) * 1.15 + 0.22 * Math.sin(u * 2.0);
  return [rx * Math.cos(u), ry, rx * Math.sin(u)];
});

// 5. RADIANT 6-SPIRE SUPERNOVA STAR-PRISM (Final CTA Band) — seamless blooming star-crystal ring nova
const shape5 = buildParametricShape((u, v) => {
  const starBloom = Math.pow(0.5 + 0.5 * Math.cos(u * 6.0), 3.0);
  const ridge = Math.pow(0.5 + 0.5 * Math.cos(v * 4.0), 2.0);
  const R = 0.46 + 0.42 * starBloom;
  const r = 0.20 + 0.15 * starBloom + 0.08 * ridge;
  const twist = u * 3.0;
  const cx = r * Math.cos(v);
  const cy = r * Math.sin(v);
  const rx = R + cx * Math.cos(twist * 0.5) - cy * Math.sin(twist * 0.5);
  const ry = cx * Math.sin(twist * 0.5) + cy * Math.cos(twist * 0.5) + 0.14 * Math.sin(u * 6.0);
  return [rx * Math.cos(u), ry, rx * Math.sin(u)];
});

const SHAPES = [
  { name: '0_prism',   data: shape0, pos: [-4.4, 0,  1.9], rgb: [0.16, 0.90, 0.80] },
  { name: '1_trefoil', data: shape1, pos: [ 0.0, 0,  1.9], rgb: [0.14, 0.78, 1.00] },
  { name: '2_turbine', data: shape2, pos: [ 4.4, 0,  1.9], rgb: [0.98, 0.74, 0.34] },
  { name: '3_cipher',  data: shape3, pos: [-4.4, 0, -1.9], rgb: [0.76, 0.48, 1.00] },
  { name: '4_coral',   data: shape4, pos: [ 0.0, 0, -1.9], rgb: [0.22, 0.90, 0.62] },
  { name: '5_nova',    data: shape5, pos: [ 4.4, 0, -1.9], rgb: [1.00, 0.40, 0.28] },
];

// Pack binary buffer via base64 -> write cleanly via JSON/hex? Wait: fs.write writes text!
// Let's check: write compact JSON with Int16 quantized pos/norm ([-32767..32767]) OR clean base64 .b64?
// Even cleaner: compact base64 in a tiny .json manifest or decode base64 in JS (4 lines!) OR write raw base64 string!
// Wait: let's compute exact size of compact binary encoded as base64 in home_morph_shapes.json!
// 6 shapes * 2016 verts * 6 Int16 (12 bytes) = 145 KB binary -> ~193 KB base64 raw -> ~52 KB gzipped!
const numShapes = SHAPES.length;
const headerBytes = 16;
const idxBytes = triIndices.byteLength;
const shapeBytes = NUM_VERTS * 6 * 2; // Int16 quantized pos ([-1.5..1.5]) + norm ([-1..1])
const totalBytes = headerBytes + idxBytes + numShapes * shapeBytes;
const buf = new ArrayBuffer(totalBytes);
const dv = new DataView(buf);
dv.setUint32(0, 0x4D525048, true); // 'MRPH'
dv.setUint32(4, numShapes, true);
dv.setUint32(8, NUM_VERTS, true);
dv.setUint32(12, triIndices.length, true);

new Uint16Array(buf, headerBytes, triIndices.length).set(triIndices);
let offset = headerBytes + idxBytes;
for (let s = 0; s < numShapes; s++) {
  const { pos, norm } = SHAPES[s].data;
  const q = new Int16Array(buf, offset, NUM_VERTS * 6);
  for (let i = 0; i < NUM_VERTS; i++) {
    const src = i * 3;
    const dst = i * 6;
    q[dst]     = Math.max(-32767, Math.min(32767, Math.round(pos[src] * 32000)));
    q[dst + 1] = Math.max(-32767, Math.min(32767, Math.round(pos[src + 1] * 32000)));
    q[dst + 2] = Math.max(-32767, Math.min(32767, Math.round(pos[src + 2] * 32000)));
    q[dst + 3] = Math.max(-32767, Math.min(32767, Math.round(norm[src] * 32767)));
    q[dst + 4] = Math.max(-32767, Math.min(32767, Math.round(norm[src + 1] * 32767)));
    q[dst + 5] = Math.max(-32767, Math.min(32767, Math.round(norm[src + 2] * 32767)));
  }
  offset += shapeBytes;
}

// Base64 encode inside Psychoscript (pure JS, no Node Buffer required)
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const bytes = new Uint8Array(buf);
const chunks = [];
for (let i = 0; i < bytes.length; i += 3) {
  const b0 = bytes[i];
  const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
  const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
  chunks.push(
    B64[b0 >> 2],
    B64[((b0 & 3) << 4) | (b1 >> 4)],
    i + 1 < bytes.length ? B64[((b1 & 15) << 2) | (b2 >> 6)] : '=',
    i + 2 < bytes.length ? B64[b2 & 63] : '=',
  );
}
const b64Str = chunks.join('');
fs.write('public/models/home/home_morph_shapes.b64', b64Str);

// Build real Blender mesh objects + GPU Cycles studio glass preview for all 6 shapes
function makeGlassMat(name, rgb) {
  const mat = D.materials.new(name);
  mat.use_nodes = true;
  const bsdf = mat.node_tree.nodes.get('Principled BSDF');
  bsdf.inputs.get('Base Color').default_value = [rgb[0], rgb[1], rgb[2], 1.0];
  bsdf.inputs.get('Roughness').default_value = 0.06;
  bsdf.inputs.get('IOR').default_value = 1.52;
  bsdf.inputs.get('Transmission Weight').default_value = 0.88;
  bsdf.inputs.get('Coat Weight').default_value = 0.6;
  bsdf.inputs.get('Coat Roughness').default_value = 0.03;
  bsdf.inputs.get('Emission Color').default_value = [rgb[0], rgb[1], rgb[2], 1.0];
  bsdf.inputs.get('Emission Strength').default_value = 0.09;
  return mat;
}

for (const sh of SHAPES) {
  const mesh = D.meshes.new(sh.name + '_mesh');
  const { pos } = sh.data;
  const verts = [];
  for (let i = 0; i < NUM_VERTS; i++) {
    // Convert WebGL Y-up back to Blender Z-up for preview: (x, -z, y)
    verts.push([pos[i * 3], -pos[i * 3 + 2], pos[i * 3 + 1]]);
  }
  const faces = [];
  for (let t = 0; t < triIndices.length; t += 3) {
    faces.push([triIndices[t], triIndices[t + 1], triIndices[t + 2]]);
  }
  mesh.from_pydata(verts, [], faces);
  mesh.shade_smooth();
  mesh.update();
  const ob = D.objects.new(sh.name, mesh);
  C.collection.objects.link(ob);
  ob.location = Vector(sh.pos);
  ob.scale = Vector([1.25, 1.25, 1.25]);
  ob.rotation_euler = [0.35, -0.22, 0.45];
  ob.data.materials.append(makeGlassMat(sh.name + '_mat', sh.rgb));
}

const world = D.worlds.new('HomeShapesWorld');
C.scene.world = world;
world.use_nodes = true;
const bg = world.node_tree.nodes.get('Background');
bg.inputs.get('Color').default_value = [0.020, 0.024, 0.034, 1.0];
bg.inputs.get('Strength').default_value = 1.0;

const addLight = (name, loc, target, energy, color, size) => {
  const ld = D.lights.new(name, 'AREA');
  ld.energy = energy; ld.color = color; ld.size = size;
  const lo = D.objects.new(name, ld);
  C.collection.objects.link(lo);
  lo.location = Vector(loc);
  lo.rotation_euler = Vector(target).sub(lo.location).to_track_quat('-Z', 'Y').to_euler();
};
addLight('KeyWarm', [-6, -10, 7], [0, 0, 0], 1500, [1.0, 0.86, 0.70], 6.5);
addLight('RimCyan', [7, -6, 5], [0, 0, 0], 1200, [0.42, 0.90, 1.0], 5.5);
addLight('BackRim', [0, 9, -4], [0, 0, 0], 900, [0.85, 0.72, 1.0], 9.0);

const camData = D.cameras.new('Cam');
camData.lens = 50;
const cam = D.objects.new('Cam', camData);
C.collection.objects.link(cam);
cam.location = Vector([0, -19.0, 0.1]);
cam.rotation_euler = Vector([0, 0, 0]).sub(cam.location).to_track_quat('-Z', 'Y').to_euler();
C.scene.camera = cam;

C.scene.render.engine = 'CYCLES';
C.scene.cycles.device = 'GPU';
C.scene.cycles.samples = 24;
C.scene.cycles.use_denoising = true;

await ba.session.save({ path: '/home/alex/Documents/own-cv-blog-site/models/baku/home_shapes.blend' });
const preview = await ba.render.frame({
  path: '/home/alex/.gemini/antigravity-cli/brain/2b1f099d-9d90-4e19-990e-d1c8ee3fe7ce/scratch/shots/baku-home-shapes-cycles.png',
  device: 'GPU',
});

return {
  numShapes,
  numVerts: NUM_VERTS,
  numTris: triIndices.length / 3,
  binaryBytes: totalBytes,
  b64Bytes: b64Str.length,
  device: preview.device,
  mean_luma: preview.stats?.mean_luma,
};
