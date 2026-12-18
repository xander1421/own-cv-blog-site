import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SERVER_PRESETS,
  MIB,
  calcNatGateway,
  calcServerFootprint,
  estimatePolling,
  isChatter,
  formatBytes,
} from './tool-math.mjs';

test('calcNatGateway matches exact us-east-1 default math', () => {
  const r = calcNatGateway({
    azs: 3,
    totalGb: 5000,
    gatewayPct: 40,
    interfacePct: 30,
    interfaceServices: 4,
  });
  // 3 * 730 * 0.045 = 98.55; 5000 * 0.045 = 225 -> 323.55
  assert.ok(Math.abs(r.allNat - 323.55) < 1e-6);
  // 40% S3/DDB free -> 3000 GB left -> 98.55 + 135 = 233.55
  assert.ok(Math.abs(r.gwOnly - 233.55) < 1e-6);
  // 3 * 4 * 730 * 0.01 = 87.60; 1500 * 0.01 = 15; 1500 * 0.045 = 67.50 -> 98.55 + 87.60 + 15 + 67.50 = 268.65
  assert.ok(Math.abs(r.hybrid - 268.65) < 1e-6);
  // 1500 GB across 4 services = 375 GB/svc < 625.71 break-even -> interface endpoints cost MORE than gwOnly!
  assert.equal(r.interfaceSaves, false);
  assert.equal(r.recommended.id, 'gwOnly');
  assert.ok(Math.abs(r.breakEvenGbPerAz - 7.3 / 0.035) < 1e-6);
});

test('calcNatGateway flags interface endpoints as saving above break-even and clamps pct sum', () => {
  const r = calcNatGateway({ azs: 1, totalGb: 1000, gatewayPct: 70, interfacePct: 80, interfaceServices: 1 });
  assert.equal(r.ifPct, 30);
  assert.equal(r.remPct, 0);
  // 300 GB > 208.57 GB/AZ break-even -> saves
  assert.equal(r.interfaceSaves, true);
  assert.equal(r.recommended.id, 'hybrid');

  const zeroSpread = calcNatGateway({ natPerGb: 0.01, interfacePerGb: 0.01 });
  assert.equal(zeroSpread.breakEvenGbPerAz, Number.POSITIVE_INFINITY);
});

test('calcServerFootprint matches 100k blog measurements and 44.0 KB/s regional fanout', () => {
  const quic = calcServerFootprint({ connections: 100_000, ...SERVER_PRESETS['slim-quic'] });
  assert.ok(Math.abs(quic.userspaceBytes / MIB - 64.37) < 0.05);
  assert.equal(quic.kernelBytes, 0);
  assert.equal(quic.backboneKbPerSecPerRegion, 44);
  assert.equal(quic.backboneKbPerSecTotal, 176);

  const wss = calcServerFootprint({ connections: 100_000, ...SERVER_PRESETS['wss-iouring'], includeConntrack: true });
  assert.ok(Math.abs(wss.userspaceBytes / MIB - 23.25) < 0.05);
  assert.ok(Math.abs(wss.kernelBytes / MIB - 286) < 0.1);
  assert.ok(Math.abs(wss.conntrackBytes / MIB - (100_000 * 320) / MIB) < 1e-6);
  assert.ok(quic.totalBytes < wss.totalBytes / 4);
});

test('estimatePolling and isChatter ignore invalid ticks and flag bounce', () => {
  assert.deepEqual(estimatePolling([0, -1, 500, NaN]), { minMs: null, medianMs: null, estHz: null, samples: 0 });
  const p = estimatePolling([8, 2, 4, 2, 16]);
  assert.equal(p.minMs, 2);
  assert.equal(p.medianMs, 4);
  assert.equal(p.estHz, 500);
  assert.equal(p.samples, 5);

  assert.equal(isChatter(12, 35), true);
  assert.equal(isChatter(35, 35), false);
  assert.equal(isChatter(null, 35), false);
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(2 * MIB), '2.00 MiB');
});
