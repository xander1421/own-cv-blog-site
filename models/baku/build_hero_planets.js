// Baku (Blender 5.3 Psychoscript) builder for all 6 Hero 3D Glass Planets.
// Generates high-detail sculpted meshes using Blender primitives, procedural
// organic multi-octave displacement, concave impact craters, tectonic ridges,
// concentric Cassini-gap rings, beveled crystal spires, and companion moons.
// Exports normalized Y-up .obj files (with per-part groups & crisp normals) to
// public/models/planets/ AND renders a GPU Cycles glass studio sheet for visual QA.

import bpy from 'bpy';
import { Vector, Euler } from 'mathutils';

const D = bpy.data;
const C = bpy.context;

await ba.session.reset({ width: 1440, height: 960, fps: 24 });

// Deterministic 3D value noise + fBM for reproducible organic planetary geology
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
  const c000 = hash3(ix, iy, iz),     c100 = hash3(ix + 1, iy, iz);
  const c010 = hash3(ix, iy + 1, iz), c110 = hash3(ix + 1, iy + 1, iz);
  const c001 = hash3(ix, iy, iz + 1), c101 = hash3(ix + 1, iy, iz + 1);
  const c011 = hash3(ix, iy + 1, iz + 1), c111 = hash3(ix + 1, iy + 1, iz + 1);
  const x00 = lerp(c000, c100, ux), x10 = lerp(c010, c110, ux);
  const x01 = lerp(c001, c101, ux), x11 = lerp(c011, c111, ux);
  return lerp(lerp(x00, x10, uy), lerp(x01, x11, uy), uz) * 2 - 1;
}

function fbm3(x, y, z, octaves = 4) {
  let v = 0, amp = 0.5, freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise3(x * freq, y * freq, z * freq);
    freq *= 2.07;
    amp *= 0.48;
  }
  return v;
}

function craterProfile(dist, radius, depth, rimHeight) {
  const q = dist / radius;
  if (q >= 1.55) return 0;
  if (q < 0.86) {
    // Smooth concave bowl with subtle flat floor
    const t = q / 0.86;
    return -depth * (1.0 - t * t * (1.25 - 0.25 * t * t));
  }
  // Raised ejecta rim tapering cleanly into terrain
  const r = (q - 0.86) / 0.69;
  const rim = Math.sin(r * Math.PI) * Math.pow(1.0 - r, 0.7);
  return rimHeight * rim;
}

function makeSubdivSphere(name, subdivisions, radius = 1.0) {
  bpy.ops.mesh.primitive_ico_sphere_add({ subdivisions, radius, location: [0, 0, 0] });
  const ob = C.active_object;
  ob.name = name;
  return ob;
}

function makeBevelRing(name, rInner, rOuter, halfH, segments = 44, tiltEuler = [0, 0, 0]) {
  // Closed 3D faceted diamond-bevel ring (4-sided cross-section -> crisp glass rim highlights, compact mesh)
  const mesh = D.meshes.new(name + '_mesh');
  const rMid = (rInner + rOuter) * 0.5;
  const prof = [
    [rInner, 0.0],
    [rMid, -halfH],
    [rOuter, 0.0],
    [rMid, halfH],
  ];
  const P = prof.length;
  const verts = [];
  const faces = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    // Subtle organic wave along ring radius/height
    const wave = 1.0 + 0.015 * Math.sin(a * 5.0);
    for (let j = 0; j < P; j++) {
      const r = prof[j][0] * wave;
      const z = prof[j][1];
      verts.push([r * ca, r * sa, z]);
    }
  }
  for (let i = 0; i < segments; i++) {
    const ni = (i + 1) % segments;
    for (let j = 0; j < P; j++) {
      const nj = (j + 1) % P;
      const v0 = i * P + j;
      const v1 = ni * P + j;
      const v2 = ni * P + nj;
      const v3 = i * P + nj;
      faces.push([v0, v1, v2, v3]);
    }
  }
  mesh.from_pydata(verts, [], faces);
  mesh.update();
  const ob = D.objects.new(name, mesh);
  C.collection.objects.link(ob);
  ob.rotation_euler = Euler(tiltEuler, 'XYZ');
  return ob;
}

function makeCrystalSpire(name, baseR, tipR, height, sides = 6) {
  const mesh = D.meshes.new(name + '_mesh');
  const verts = [];
  const faces = [];
  const midH = height * 0.72;
  // Base ring (z=0), shoulder ring (z=midH), apex point (z=height)
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    verts.push([Math.cos(a) * baseR, Math.sin(a) * baseR, 0]);
  }
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + 0.08;
    verts.push([Math.cos(a) * tipR, Math.sin(a) * tipR, midH]);
  }
  const apexIdx = verts.length;
  verts.push([0, 0, height]);
  const baseCenter = verts.length;
  verts.push([0, 0, -0.05]);

  for (let i = 0; i < sides; i++) {
    const ni = (i + 1) % sides;
    // Lower prism shaft
    faces.push([i, ni, sides + ni, sides + i]);
    // Tapered crystal pyramid tip
    faces.push([sides + i, sides + ni, apexIdx]);
    // Closed bottom cap
    faces.push([ni, i, baseCenter]);
  }
  mesh.from_pydata(verts, [], faces);
  mesh.update();
  const ob = D.objects.new(name, mesh);
  C.collection.objects.link(ob);
  return ob;
}

function deformVertices(ob, fn) {
  const mesh = ob.data;
  const n = mesh.vertices.length;
  const co = new Float32Array(n * 3);
  mesh.vertices.foreach_get('co', co);
  for (let i = 0; i < n; i++) {
    const x = co[i * 3], y = co[i * 3 + 1], z = co[i * 3 + 2];
    const [nx, ny, nz] = fn(x, y, z);
    co[i * 3] = nx;
    co[i * 3 + 1] = ny;
    co[i * 3 + 2] = nz;
  }
  mesh.vertices.foreach_set('co', co);
  mesh.update();
}

// Export a list of Blender part specs { ob, group, smooth } into a normalized Y-up .obj string
function exportPartsToObj(parts, targetScaleRef = 1.0) {
  C.view_layer.update();
  const dg = C.evaluated_depsgraph_get();

  // First pass: collect transformed world vertices & triangles per part and compute core bounding scale
  const extracted = [];
  let maxCoreR = 0.001;

  for (const part of parts) {
    const evalOb = part.ob.evaluated_get(dg);
    const mesh = evalOb.to_mesh();
    mesh.calc_loop_triangles();
    const mw = part.ob.matrix_world;

    const vCount = mesh.vertices.length;
    const rawCo = new Float32Array(vCount * 3);
    mesh.vertices.foreach_get('co', rawCo);

    // Transform vertices to world space, converting Blender Z-up -> WebGL Y-up: (x, z, -y)
    const worldPts = new Float32Array(vCount * 3);
    for (let i = 0; i < vCount; i++) {
      const p = mw.matmul(Vector([rawCo[i * 3], rawCo[i * 3 + 1], rawCo[i * 3 + 2]]));
      const wx = p.x, wy = p.z, wz = -p.y;
      worldPts[i * 3] = wx;
      worldPts[i * 3 + 1] = wy;
      worldPts[i * 3 + 2] = wz;
      if (part.scaleRef) {
        const r = Math.hypot(wx, wy, wz);
        if (r > maxCoreR) maxCoreR = r;
      }
    }

    const triCount = mesh.loop_triangles.length;
    const triIdx = new Int32Array(triCount * 3);
    mesh.loop_triangles.foreach_get('vertices', triIdx);

    evalOb.to_mesh_clear();
    extracted.push({
      group: part.group,
      smooth: part.smooth,
      worldPts,
      triIdx,
      triCount,
    });
  }

  const invScale = targetScaleRef / maxCoreR;
  const lines = ['# Sculpted in Blender 5.3 via Baku'];
  let vOffset = 1;
  let vnOffset = 1;
  let totalTris = 0;

  for (const ex of extracted) {
    lines.push(`g ${ex.group}`);
    const { worldPts, triIdx, triCount, smooth } = ex;
    const vCount = worldPts.length / 3;
    totalTris += triCount;

    // Accumulate area-weighted smooth normals in Y-up space
    const smoothN = new Float32Array(vCount * 3);
    const triN = new Float32Array(triCount * 3);

    for (let t = 0; t < triCount; t++) {
      const ia = triIdx[t * 3] * 3;
      const ib = triIdx[t * 3 + 1] * 3;
      const ic = triIdx[t * 3 + 2] * 3;
      const ax = worldPts[ia], ay = worldPts[ia + 1], az = worldPts[ia + 2];
      const bx = worldPts[ib], by = worldPts[ib + 1], bz = worldPts[ib + 2];
      const cx = worldPts[ic], cy = worldPts[ic + 1], cz = worldPts[ic + 2];
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      const len = Math.hypot(nx, ny, nz) || 1;
      triN[t * 3] = nx / len;
      triN[t * 3 + 1] = ny / len;
      triN[t * 3 + 2] = nz / len;

      // Area-weighted accumulation
      smoothN[ia] += nx; smoothN[ia + 1] += ny; smoothN[ia + 2] += nz;
      smoothN[ib] += nx; smoothN[ib + 1] += ny; smoothN[ib + 2] += nz;
      smoothN[ic] += nx; smoothN[ic + 1] += ny; smoothN[ic + 2] += nz;
    }

    for (let i = 0; i < vCount; i++) {
      const vx = (worldPts[i * 3] * invScale).toFixed(4);
      const vy = (worldPts[i * 3 + 1] * invScale).toFixed(4);
      const vz = (worldPts[i * 3 + 2] * invScale).toFixed(4);
      lines.push(`v ${vx} ${vy} ${vz}`);
    }

    if (smooth) {
      for (let i = 0; i < vCount; i++) {
        let nx = smoothN[i * 3], ny = smoothN[i * 3 + 1], nz = smoothN[i * 3 + 2];
        const len = Math.hypot(nx, ny, nz) || 1;
        lines.push(`vn ${(nx / len).toFixed(4)} ${(ny / len).toFixed(4)} ${(nz / len).toFixed(4)}`);
      }
      for (let t = 0; t < triCount; t++) {
        const a = triIdx[t * 3] + vOffset;
        const b = triIdx[t * 3 + 1] + vOffset;
        const c = triIdx[t * 3 + 2] + vOffset;
        const na = triIdx[t * 3] + vnOffset;
        const nb = triIdx[t * 3 + 1] + vnOffset;
        const nc = triIdx[t * 3 + 2] + vnOffset;
        lines.push(`f ${a}//${na} ${b}//${nb} ${c}//${nc}`);
      }
      vnOffset += vCount;
    } else {
      for (let t = 0; t < triCount; t++) {
        lines.push(`vn ${triN[t * 3].toFixed(4)} ${triN[t * 3 + 1].toFixed(4)} ${triN[t * 3 + 2].toFixed(4)}`);
        const a = triIdx[t * 3] + vOffset;
        const b = triIdx[t * 3 + 1] + vOffset;
        const c = triIdx[t * 3 + 2] + vOffset;
        const nIdx = vnOffset + t;
        lines.push(`f ${a}//${nIdx} ${b}//${nIdx} ${c}//${nIdx}`);
      }
      vnOffset += triCount;
    }

    vOffset += vCount;
  }

  return { text: lines.join('\n') + '\n', tris: totalTris };
}

function makeGlassMat(name, rgb, ior = 1.48, rough = 0.08, emit = 0.08) {
  const mat = D.materials.new(name);
  mat.use_nodes = true;
  const nt = mat.node_tree;
  const bsdf = nt.nodes.get('Principled BSDF');
  bsdf.inputs.get('Base Color').default_value = [rgb[0], rgb[1], rgb[2], 1.0];
  bsdf.inputs.get('Roughness').default_value = rough;
  bsdf.inputs.get('IOR').default_value = ior;
  bsdf.inputs.get('Transmission Weight').default_value = 0.86;
  bsdf.inputs.get('Coat Weight').default_value = 0.55;
  bsdf.inputs.get('Coat Roughness').default_value = 0.04;
  bsdf.inputs.get('Emission Color').default_value = [rgb[0], rgb[1], rgb[2], 1.0];
  bsdf.inputs.get('Emission Strength').default_value = emit;
  return mat;
}

const builtCollections = [];
const exportReport = {};

function finalizePlanet(key, fileName, parts, previewPos, rgb) {
  const { text, tris } = exportPartsToObj(parts, 1.0);
  fs.write(`public/models/planets/${fileName}`, text);
  exportReport[key] = { file: fileName, tris, bytes: text.length };

  // Assign studio glass material & place into contact-sheet grid for GPU Cycles QA render
  const matCore = makeGlassMat(`${key}_glass`, rgb, 1.50, 0.07, 0.07);
  const matAccent = makeGlassMat(`${key}_accent`, [
    Math.min(1, rgb[0] * 1.15 + 0.12),
    Math.min(1, rgb[1] * 1.15 + 0.12),
    Math.min(1, rgb[2] * 1.15 + 0.12),
  ], 1.56, 0.05, 0.16);

  const root = D.objects.new(`${key}_root`, null);
  C.collection.objects.link(root);
  root.location = Vector(previewPos);
  for (const part of parts) {
    part.ob.parent = root;
    part.ob.data.materials.append(part.group === 'core' ? matCore : matAccent);
    if (part.smooth) part.ob.data.shade_smooth();
    else part.ob.data.shade_flat();
  }
  builtCollections.push(root);
}

// =========================================================================
// 1. CHATTER — Teal Ringed Saturnian Gas Giant (banded core + 3 Cassini rings)
// =========================================================================
{
  const core = makeSubdivSphere('chatter_core', 4, 1.0);
  deformVertices(core, (x, y, z) => {
    const len = Math.hypot(x, y, z) || 1;
    const ux = x / len, uy = y / len, uz = z / len;
    // Oblate gas giant + crisp equatorial cloud-belt ridges + subtle vortex storm eye
    const bands = 0.056 * Math.sin(uz * 15.0) + 0.026 * Math.cos(uz * 28.0 + 0.7);
    const stormDist = Math.hypot(ux - 0.65, uy - 0.45, uz - 0.25);
    const storm = 0.072 * Math.exp(-stormDist * stormDist * 14.0);
    const micro = 0.018 * fbm3(ux * 3.8, uy * 3.8, uz * 5.5, 3);
    const r = 1.0 + bands + storm + micro;
    return [ux * r, uy * r, uz * r * 0.87];
  });
  const ringInner = makeBevelRing('chatter_ring_in', 1.16, 1.38, 0.036, 40, [0.36, -0.18, 0.1]);
  const ringMain  = makeBevelRing('chatter_ring_mid', 1.44, 1.84, 0.050, 44, [0.36, -0.18, 0.1]);
  const ringOuter = makeBevelRing('chatter_ring_out', 1.94, 2.14, 0.032, 44, [0.36, -0.18, 0.1]);
  finalizePlanet('chatter', 'planet_chatter.obj', [
    { ob: core, group: 'core', smooth: true, scaleRef: true },
    { ob: ringInner, group: 'ring', smooth: false, scaleRef: false },
    { ob: ringMain, group: 'ring', smooth: false, scaleRef: false },
    { ob: ringOuter, group: 'ring', smooth: false, scaleRef: false },
  ], [-4.8, 0, 2.2], [0.16, 0.88, 0.78]);
}

// =========================================================================
// 2. KAYBER — Cyan-Gold Faceted Quartz Crystal World (geode core + 10 spires)
// =========================================================================
{
  const core = makeSubdivSphere('kayber_core', 3, 1.0);
  deformVertices(core, (x, y, z) => {
    const len = Math.hypot(x, y, z) || 1;
    const ux = x / len, uy = y / len, uz = z / len;
    const ridge = Math.abs(fbm3(ux * 2.8 + 1.3, uy * 2.8, uz * 2.8 - 0.8, 3));
    const r = 0.88 + 0.24 * ridge;
    return [ux * r, uy * r, uz * r];
  });
  const parts = [{ ob: core, group: 'core', smooth: false, scaleRef: true }];
  // 10 erupting hexagonal quartz spires distributed around the crystal geode
  const spireDirs = [
    [0.82, 0.35, 0.45, 0.88, 0.22],
    [-0.78, 0.42, 0.46, 0.94, 0.24],
    [0.25, -0.84, 0.48, 0.80, 0.20],
    [-0.38, -0.68, -0.62, 0.90, 0.22],
    [0.72, -0.45, -0.52, 0.78, 0.19],
    [-0.86, -0.25, 0.18, 0.76, 0.19],
    [0.12, 0.22, 0.96, 0.96, 0.25],
    [-0.18, 0.15, -0.97, 0.84, 0.21],
    [0.42, 0.86, -0.28, 0.82, 0.20],
    [-0.55, 0.74, -0.38, 0.72, 0.18],
  ];
  spireDirs.forEach((d, idx) => {
    const dir = Vector([d[0], d[1], d[2]]).normalized();
    const spire = makeCrystalSpire(`kayber_spire_${idx}`, d[4], d[4] * 0.54, d[3], 6);
    spire.location = dir.mul(0.76);
    spire.rotation_euler = dir.to_track_quat('Z', 'Y').to_euler();
    parts.push({ ob: spire, group: 'spire', smooth: false, scaleRef: false });
  });
  finalizePlanet('kayber', 'planet_kayber.obj', parts, [0.0, 0, 2.2], [0.08, 0.84, 1.0]);
}

// =========================================================================
// 3. YOUTUBE — Ruby-Red Volcanic Super-Planet (rift canyon + 4 volcanic calderas)
// =========================================================================
{
  const core = makeSubdivSphere('youtube_core', 4, 1.0);
  const calderas = [
    [Vector([0.74, 0.42, 0.52]).normalized(), 0.48, 0.22, 0.18],
    [Vector([-0.68, -0.52, 0.51]).normalized(), 0.44, 0.19, 0.16],
    [Vector([0.18, -0.88, -0.44]).normalized(), 0.40, 0.18, 0.15],
    [Vector([-0.55, 0.65, -0.52]).normalized(), 0.42, 0.18, 0.14],
  ];
  deformVertices(core, (x, y, z) => {
    const len = Math.hypot(x, y, z) || 1;
    const ux = x / len, uy = y / len, uz = z / len;
    const u = Vector([ux, uy, uz]);
    // Sculpted tectonic volcanic ridge + deep glowing magma rift band
    const tiltLat = uz * 0.90 + ux * 0.44;
    const rift = -0.115 * Math.exp(-Math.pow((tiltLat - 0.08) * 7.5, 2));
    const ridge = 0.095 * Math.exp(-Math.pow((tiltLat + 0.18) * 5.2, 2)) * (0.65 + 0.35 * Math.sin(Math.atan2(uy, ux) * 6.0));
    const lavaTex = 0.048 * fbm3(ux * 3.8 + 4.1, uy * 3.8, uz * 3.8, 4);
    let cDisp = 0;
    for (const [dir, rad, dep, rim] of calderas) {
      const dist = u.sub(dir).length;
      cDisp += craterProfile(dist, rad, dep, rim);
    }
    const r = 1.0 + rift + ridge + lavaTex + cDisp;
    return [ux * r, uy * r, uz * r * 0.91];
  });
  // Thin tilted magma-ash volcanic ring shard
  const magmaRing = makeBevelRing('youtube_ring', 1.24, 1.38, 0.032, 40, [-0.42, 0.28, 0.0]);
  finalizePlanet('youtube', 'planet_youtube.obj', [
    { ob: core, group: 'core', smooth: true, scaleRef: true },
    { ob: magmaRing, group: 'ring', smooth: false, scaleRef: false },
  ], [4.8, 0, 2.2], [1.0, 0.22, 0.22]);
}

// =========================================================================
// 4. HINDSIGHT — Ice-Cyan Cryo-Prism Moon (sculpted hex diamond + fins + gyro rings)
// =========================================================================
{
  const mesh = D.meshes.new('hindsight_core_mesh');
  const sides = 6;
  const zRings = [
    [-1.22, 0.0],
    [-0.78, 0.68],
    [-0.18, 0.94],
    [0.0,   0.78], // recessed equatorial gyro channel
    [0.18,  0.94],
    [0.78,  0.68],
    [1.22,  0.0],
  ];
  const verts = [];
  const faces = [];
  const botApex = 0;
  verts.push([0, 0, zRings[0][0]]);
  for (let r = 1; r <= 5; r++) {
    const [z, rad] = zRings[r];
    const twist = (r === 3) ? 0.14 : 0;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + twist;
      verts.push([Math.cos(a) * rad, Math.sin(a) * rad, z]);
    }
  }
  const topApex = verts.length;
  verts.push([0, 0, zRings[6][0]]);

  // Bottom cap
  for (let i = 0; i < sides; i++) {
    const ni = (i + 1) % sides;
    faces.push([botApex, 1 + ni, 1 + i]);
  }
  // Middle bands
  for (let r = 0; r < 4; r++) {
    const base0 = 1 + r * sides;
    const base1 = 1 + (r + 1) * sides;
    for (let i = 0; i < sides; i++) {
      const ni = (i + 1) % sides;
      faces.push([base0 + i, base0 + ni, base1 + ni, base1 + i]);
    }
  }
  // Top cap
  const lastBase = 1 + 4 * sides;
  for (let i = 0; i < sides; i++) {
    const ni = (i + 1) % sides;
    faces.push([lastBase + i, lastBase + ni, topApex]);
  }
  mesh.from_pydata(verts, [], faces);
  mesh.update();
  const core = D.objects.new('hindsight_core', mesh);
  C.collection.objects.link(core);

  const parts = [{ ob: core, group: 'core', smooth: false, scaleRef: true }];
  // 6 sculpted crystal fins jutting out from the equatorial waist
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const dir = Vector([Math.cos(a), Math.sin(a), 0]);
    const fin = makeCrystalSpire(`hindsight_fin_${i}`, 0.19, 0.09, 0.56, 4);
    fin.location = dir.mul(0.76);
    fin.rotation_euler = dir.to_track_quat('Z', 'Y').to_euler();
    parts.push({ ob: fin, group: 'spire', smooth: false, scaleRef: false });
  }
  // Twin intersecting thin gyroscopic memory rings
  const gyro1 = makeBevelRing('hindsight_gyro1', 1.28, 1.38, 0.025, 44, [0.72, 0.35, 0.0]);
  const gyro2 = makeBevelRing('hindsight_gyro2', 1.34, 1.43, 0.022, 44, [-0.68, 0.45, 0.6]);
  parts.push({ ob: gyro1, group: 'ring', smooth: false, scaleRef: false });
  parts.push({ ob: gyro2, group: 'ring', smooth: false, scaleRef: false });

  finalizePlanet('hindsight', 'planet_hindsight.obj', parts, [-4.8, 0, -2.1], [0.42, 0.90, 0.98]);
}

// =========================================================================
// 5. BRICK 9999 — Warm-Gold Sculpted Cratered Asteroid + Captured Moonlet
// =========================================================================
{
  const core = makeSubdivSphere('brick_core', 4, 1.0);
  const craters = [
    [Vector([0.62, 0.55, 0.56]).normalized(),  0.50, 0.26, 0.14],
    [Vector([-0.78, 0.34, 0.52]).normalized(), 0.44, 0.23, 0.12],
    [Vector([0.22, -0.82, 0.52]).normalized(), 0.48, 0.24, 0.13],
    [Vector([-0.42, -0.72, -0.55]).normalized(), 0.46, 0.22, 0.12],
    [Vector([0.76, -0.35, -0.54]).normalized(), 0.38, 0.20, 0.11],
    [Vector([-0.25, 0.68, -0.69]).normalized(), 0.40, 0.20, 0.10],
    [Vector([0.05, 0.15, 0.98]).normalized(),   0.34, 0.18, 0.09],
    [Vector([-0.92, -0.25, -0.28]).normalized(), 0.34, 0.17, 0.09],
  ];
  deformVertices(core, (x, y, z) => {
    const len = Math.hypot(x, y, z) || 1;
    const ux = x / len, uy = y / len, uz = z / len;
    const u = Vector([ux, uy, uz]);
    // Asymmetric asteroid potato body + rugged craggy strata
    const macro = 1.0 + 0.14 * fbm3(ux * 1.45 + 2.7, uy * 1.45 - 1.2, uz * 1.45 + 0.5, 3);
    const crag = 0.048 * fbm3(ux * 4.5, uy * 4.5 + 3.1, uz * 4.5, 3);
    let cDisp = 0;
    for (const [dir, rad, dep, rim] of craters) {
      cDisp += craterProfile(u.sub(dir).length, rad, dep, rim);
    }
    const r = macro + crag + cDisp;
    return [ux * r * 1.12, uy * r * 0.94, uz * r * 0.88];
  });

  // Captured rocky moonlet orbiting nearby
  const moonlet = makeSubdivSphere('brick_moonlet', 2, 0.26);
  deformVertices(moonlet, (x, y, z) => {
    const len = Math.hypot(x, y, z) || 1;
    const ux = x / len, uy = y / len, uz = z / len;
    const r = 0.26 * (1.0 + 0.16 * fbm3(ux * 2.5, uy * 2.5, uz * 2.5, 2));
    return [ux * r, uy * r * 0.86, uz * r * 1.08];
  });
  moonlet.location = Vector([1.36, 0.42, 0.48]);

  finalizePlanet('brick', 'planet_brick.obj', [
    { ob: core, group: 'core', smooth: true, scaleRef: true },
    { ob: moonlet, group: 'moon', smooth: false, scaleRef: false },
  ], [0.0, 0, -2.2], [1.0, 0.78, 0.34]);
}

// =========================================================================
// 6. SPOTIFY — Emerald Terraced Continental Exoplanet + Orbiting Moon + Acoustic Ring
// =========================================================================
{
  const core = makeSubdivSphere('spotify_core', 4, 1.0);
  deformVertices(core, (x, y, z) => {
    const len = Math.hypot(x, y, z) || 1;
    const ux = x / len, uy = y / len, uz = z / len;
    const cont = fbm3(ux * 2.2 - 3.4, uy * 2.2 + 1.9, uz * 2.2 + 0.6, 4);
    // Stepped continental shelves + mountain ranges above sea level
    let h = 0;
    if (cont > 0.03) {
      h = 0.075 + Math.max(0, cont - 0.03) * 0.28;
      // Add alpine spine detail
      const spine = Math.abs(fbm3(ux * 5.2, uy * 5.2, uz * 5.2, 3));
      h += spine * 0.065;
    } else {
      h = -0.030; // smooth ocean basin
    }
    const r = 1.0 + h;
    return [ux * r, uy * r, uz * r];
  });

  // Sculpted cratered emerald-jade companion moon
  const moon = makeSubdivSphere('spotify_moon', 3, 0.32);
  deformVertices(moon, (x, y, z) => {
    const len = Math.hypot(x, y, z) || 1;
    const ux = x / len, uy = y / len, uz = z / len;
    const u = Vector([ux, uy, uz]);
    const c1 = craterProfile(u.sub(Vector([0.7, 0.5, 0.5]).normalized()).length, 0.55, 0.16, 0.09);
    const r = 0.32 * (1.0 + 0.06 * fbm3(ux * 3.0, uy * 3.0, uz * 3.0, 2) + c1);
    return [ux * r, uy * r, uz * r];
  });
  moon.location = Vector([1.46, -0.32, 0.52]);

  // Subtle acoustic-wave orbital ring
  const waveRing = makeBevelRing('spotify_ring', 1.26, 1.35, 0.028, 40, [0.46, 0.32, -0.15]);

  finalizePlanet('spotify', 'planet_spotify.obj', [
    { ob: core, group: 'core', smooth: true, scaleRef: true },
    { ob: moon, group: 'moon', smooth: true, scaleRef: false },
    { ob: waveRing, group: 'ring', smooth: false, scaleRef: false },
  ], [4.8, 0, -2.2], [0.18, 0.92, 0.54]);
}

// =========================================================================
// Studio GPU Cycles Preview Setup (3x2 Showcase Sheet)
// =========================================================================
const world = D.worlds.new('StudioWorld');
C.scene.world = world;
world.use_nodes = true;
const bg = world.node_tree.nodes.get('Background');
bg.inputs.get('Color').default_value = [0.022, 0.026, 0.036, 1.0];
bg.inputs.get('Strength').default_value = 1.0;

// Warm accretion-like key light + cool teal rim + top softbox
const addAreaLight = (name, loc, target, energy, color, size) => {
  const ld = D.lights.new(name, 'AREA');
  ld.energy = energy;
  ld.color = color;
  ld.size = size;
  const lo = D.objects.new(name, ld);
  C.collection.objects.link(lo);
  lo.location = Vector(loc);
  lo.rotation_euler = Vector(target).sub(lo.location).to_track_quat('-Z', 'Y').to_euler();
};
addAreaLight('KeyWarm', [-6, -9, 7], [0, 0, 0], 1400, [1.0, 0.85, 0.68], 6.0);
addAreaLight('RimCyan', [7, -6, 5], [0, 0, 0], 1100, [0.45, 0.90, 1.0], 5.5);
addAreaLight('FillBack', [0, 8, -4], [0, 0, 0], 800, [0.75, 0.88, 1.0], 9.0);

const camData = D.cameras.new('Cam');
camData.lens = 50;
const cam = D.objects.new('Cam', camData);
C.collection.objects.link(cam);
cam.location = Vector([0, -20.5, 0.1]);
cam.rotation_euler = Vector([0, 0, 0]).sub(cam.location).to_track_quat('-Z', 'Y').to_euler();
C.scene.camera = cam;

C.scene.render.engine = 'CYCLES';
C.scene.cycles.device = 'GPU';
C.scene.cycles.samples = 24;
C.scene.cycles.use_denoising = true;

await ba.session.save({ path: '/home/alex/Documents/own-cv-blog-site/models/baku/hero_planets.blend' });
const preview = await ba.render.frame({
  path: '/home/alex/.gemini/antigravity-cli/brain/2b1f099d-9d90-4e19-990e-d1c8ee3fe7ce/scratch/shots/baku-hero-planets-cycles.png',
  device: 'GPU',
});

return {
  exported: exportReport,
  device: preview.device,
  mean_luma: preview.stats?.mean_luma,
  preview_path: preview.path,
};
