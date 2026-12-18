import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SERVER_PRESETS,
  EKS_INSTANCES,
  LLM_MODELS,
  MIB,
  calcNatGateway,
  calcServerFootprint,
  calcEksMaxPods,
  calcEksCost,
  formatEksBrief,
  scoreAiAppAudit,
  formatAiAuditReport,
  AI_APP_CHECKS,
  calcLlmVram,
  generateRobotsTxt,
  validateLlmsTxt,
  validateRobotsTxt,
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

test('calcEksMaxPods matches AWS ENI formula, prefix cap, and subnet CIDR math', () => {
  const m6i = calcEksMaxPods({ ...EKS_INSTANCES['m6i.large'], podCount: 100, podCpuM: 10, podRamMi: 32, subnetCidr: 24 });
  assert.equal(m6i.maxPodsStandard, 29);
  assert.equal(m6i.maxPodsPrefix, 110);
  assert.equal(m6i.standard.bottleneck, 'ENI / IP limit');
  assert.equal(m6i.usableSubnetIps, 251); // 256 - 5 AWS reserved
  assert.equal(m6i.nodesSaved > 0, true);

  const big = calcEksMaxPods({ ...EKS_INSTANCES['m6i.8xlarge'] });
  assert.equal(big.awsPrefixCap, 250);
  assert.equal(big.maxPodsPrefix, 250);
});

test('calcLlmVram computes GQA KV cache, fit status, and layer offload', () => {
  const r8 = calcLlmVram({ ...LLM_MODELS['llama-3.1-8b'], weightBpw: 4.85, kvBits: 16, contextLen: 8192, gpuVramGiB: 16, gpuBwGBs: 672 });
  assert.equal(r8.fits, true);
  assert.equal(r8.layersOnGpu, 32);
  // KV cache for Llama 3.1 8B @ 8192 FP16 = 2 * 32 * 8 * 128 * 8192 * 2 = 1.0 GiB exact!
  assert.ok(Math.abs(r8.kvGiB - 1.0) < 1e-6);

  const r70 = calcLlmVram({ ...LLM_MODELS['llama-3.3-70b'], weightBpw: 4.85, kvBits: 16, contextLen: 8192, gpuVramGiB: 16, gpuBwGBs: 672 });
  assert.equal(r70.fits, false);
  assert.equal(r70.gpusNeeded, 3);
  assert.ok(r70.layersOnGpu > 0 && r70.layersOnGpu < 80);
});

test('generateRobotsTxt and validators catch real errors and accept clean output', () => {
  const txt = generateRobotsTxt({ allowedMap: { GPTBot: false, ClaudeBot: false, Googlebot: true }, disallowPaths: ['admin'], sitemapUrl: 'https://example.com/sitemap.xml' });
  assert.match(txt, /User-agent: GPTBot\nDisallow: \//);
  assert.match(txt, /Disallow: \/admin/);
  const vr = validateRobotsTxt(txt);
  assert.equal(vr.issues.length, 0);

  const badR = validateRobotsTxt('Disallow: /x\nUser-agent: *\nDisallow: /');
  assert.ok(badR.issues.some((i) => i.level === 'error'));
  assert.ok(badR.issues.some((i) => /blocks all unspecified/i.test(i.message)));

  const goodL = validateLlmsTxt('# My Site\n\n> Summary.\n\n## Docs\n- [Guide](https://example.com/guide): Main guide\n');
  assert.equal(goodL.issues.length, 0);
  assert.equal(goodL.stats.links, 1);

  const badL = validateLlmsTxt('No H1 here\n- [Rel](/foo)\n');
  assert.ok(badL.issues.filter((i) => i.level === 'error').length >= 2);
});

test('calcEksCost computes extended support penalty, compounding levers, and Auto Mode surcharge', () => {
  const r = calcEksCost({
    standardClusters: 2,
    extendedClusters: 1,
    monthlyCompute: 25_000,
    gp2GiB: 10_000,
    rightSizePct: 20,
    spotSharePct: 35,
    spotDiscountPct: 60,
    gravitonSharePct: 50,
    gravitonDiscountPct: 18,
    spSharePct: 60,
    spDiscountPct: 22,
    autoModeSurchargePct: 12,
  });
  // 1 extended cluster saves 730 * 0.50 = 365/mo
  assert.ok(Math.abs(r.cpSavings - 365) < 1e-6);
  // 10,000 GiB gp2 -> gp3 saves 10,000 * 0.02 = 200/mo
  assert.ok(Math.abs(r.storageSavings - 200) < 1e-6);
  // right-size 20% of 25k = 5k -> 20k remaining
  assert.ok(Math.abs(r.rightSizeSavings - 5000) < 1e-6);
  // spot: 35% of 20k = 7k * 60% = 4200
  assert.ok(Math.abs(r.spotSavings - 4200) < 1e-6);
  // Auto Mode surcharge strictly positive and adds to karpenterTotal
  assert.ok(r.autoModeSurcharge > 0);
  assert.ok(Math.abs(r.autoModeTotal - (r.karpenterTotal + r.autoModeSurcharge)) < 1e-6);
  assert.match(formatEksBrief(r), /AWS EKS Cost Optimization Estimate/);
});

test('scoreAiAppAudit sums to 100 exact, blocks on any critical gap, and sorts failures first', () => {
  assert.equal(AI_APP_CHECKS.length, 20);
  const empty = scoreAiAppAudit({});
  assert.equal(empty.maxScore, 100);
  assert.equal(empty.score, 0);
  assert.equal(empty.criticalGaps, 5);
  assert.equal(empty.verdict, 'block');

  const allPass = Object.fromEntries(AI_APP_CHECKS.map((c) => [c.id, 'pass']));
  const ready = scoreAiAppAudit(allPass);
  assert.equal(ready.score, 100);
  assert.equal(ready.verdict, 'ready');
  assert.equal(ready.gaps.length, 0);

  const oneCritFail = { ...allPass, 'inp-pay': 'fail' };
  const blocked = scoreAiAppAudit(oneCritFail);
  assert.equal(blocked.score, 90);
  assert.equal(blocked.verdict, 'block');
  assert.equal(blocked.gaps[0].id, 'inp-pay');
  assert.match(formatAiAuditReport('Acme', blocked), /DO NOT LAUNCH/);
});
