// Deterministic math for the interactive calculators and keyboard tester.
// Zero randomness, zero hardcoded fake outputs.

export const HOURS_PER_MONTH = 730;
export const MIB = 1024 * 1024;
export const GIB = 1024 * 1024 * 1024;

// Measured 100k-player server presets from /blog/100k-player-quic-rust-64mb-ram/
// (Ryzen 7 5800X, Linux, real TLS 1.3 + AES-128-GCM connections).
export const SERVER_PRESETS = {
  'slim-quic': {
    id: 'slim-quic',
    label: 'SlimQuicConn (8 UDP sockets)',
    short: 'SlimQuicConn · QUIC/H3',
    userspaceBytesPerConn: Math.round((64.37 * MIB) / 100_000), // 64.37 MiB VmRSS @ 100k (376 B struct)
    kernelBytesPerConn: 0,
    wireOverheadIn: 48,
    wireOverheadOut: 48,
    note: '376 B struct; 64.37 MiB VmRSS + 0.00 MiB per-conn kernel TCP slab @ 100k.',
  },
  'wss-iouring': {
    id: 'wss-iouring',
    label: 'Extracted-AEAD WSS (io_uring)',
    short: 'LiveConn · TLS 1.3 WSS',
    userspaceBytesPerConn: Math.round((23.25 * MIB) / 100_000), // 23.25 MiB VmRSS @ 100k (80 B struct)
    kernelBytesPerConn: Math.round((286 * MIB) / 100_000), // ~286 MiB kernel TCP slab @ 100k
    wireOverheadIn: 54,
    wireOverheadOut: 54,
    note: '80 B struct; 23.25 MiB VmRSS + ~286 MiB Linux kernel TCP slab @ 100k.',
  },
  'quinn-proto': {
    id: 'quinn-proto',
    label: 'Sans-IO quinn-proto (RFC 9000)',
    short: 'quinn-proto · full RFC 9000',
    userspaceBytesPerConn: Math.round((1804 * MIB) / 100_000), // 1,804 MiB @ 100k (~18.5 KiB/conn)
    kernelBytesPerConn: 0,
    wireOverheadIn: 48,
    wireOverheadOut: 48,
    note: 'Full RFC 9000 Connection retained; 1,804 MiB @ 100k, 0 MiB TCP slab.',
  },
  'tokio-wtransport': {
    id: 'tokio-wtransport',
    label: 'Tokio + wtransport (async)',
    short: 'Tokio + wtransport',
    userspaceBytesPerConn: Math.round((3765 * MIB) / 50_000), // 3,765 MiB @ 50k
    kernelBytesPerConn: 0,
    wireOverheadIn: 48,
    wireOverheadOut: 48,
    note: 'Async HTTP/3 baseline; 3,765 MiB VmRSS @ 50k before swapping.',
  },
};

export const CONNTRACK_BYTES_PER_FLOW = 320;

export const NAT_INSTANCE_PRESETS = {
  't4g.nano': { label: 't4g.nano (up to 5 Gbps burst)', hourly: 0.0042 },
  't4g.micro': { label: 't4g.micro (up to 5 Gbps burst)', hourly: 0.0084 },
  't4g.small': { label: 't4g.small (up to 5 Gbps burst)', hourly: 0.0168 },
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

export function calcNatGateway({
  azs = 3,
  totalGb = 5000,
  gatewayPct = 40,
  interfacePct = 30,
  interfaceServices = 4,
  natHourly = 0.045,
  natPerGb = 0.045,
  interfaceHourly = 0.01,
  interfacePerGb = 0.01,
  instanceHourly = 0.0084,
} = {}) {
  const nAz = Math.round(clamp(azs, 1, 12));
  const gb = clamp(totalGb, 0, 1e9);
  const gwPct = clamp(gatewayPct, 0, 100);
  const ifPct = clamp(interfacePct, 0, 100 - gwPct);
  const remPct = 100 - gwPct - ifPct;
  const nIf = Math.round(clamp(interfaceServices, 0, 100));
  const rNatHr = clamp(natHourly, 0, 100);
  const rNatGb = clamp(natPerGb, 0, 100);
  const rIfHr = clamp(interfaceHourly, 0, 100);
  const rIfGb = clamp(interfacePerGb, 0, 100);
  const rInstHr = clamp(instanceHourly, 0, 100);

  const gwGb = (gb * gwPct) / 100;
  const ifGb = (gb * ifPct) / 100;
  const remGb = (gb * remPct) / 100;

  const natBaseHourly = nAz * HOURS_PER_MONTH * rNatHr;
  const allNat = natBaseHourly + gb * rNatGb;

  // Gateway VPC Endpoints (S3, DynamoDB) are $0/hr and $0/GB in AWS.
  const gwOnly = natBaseHourly + (ifGb + remGb) * rNatGb;

  const ifEndpointHourly = nAz * nIf * HOURS_PER_MONTH * rIfHr;
  const ifEndpointData = nIf > 0 ? ifGb * rIfGb : ifGb * rNatGb;
  const hybrid = natBaseHourly + remGb * rNatGb + ifEndpointHourly + ifEndpointData;

  const natInstance = nAz * HOURS_PER_MONTH * rInstHr;

  const perGbSpread = rNatGb - rIfGb;
  const breakEvenGbPerAz =
    perGbSpread > 0 ? (HOURS_PER_MONTH * rIfHr) / perGbSpread : Number.POSITIVE_INFINITY;
  const breakEvenGbPerService = breakEvenGbPerAz * nAz;
  const avgGbPerService = nIf > 0 ? ifGb / nIf : 0;
  const interfaceSaves = nIf > 0 && ifEndpointHourly + ifGb * rIfGb < ifGb * rNatGb;

  return {
    azs: nAz,
    totalGb: gb,
    gwPct,
    ifPct,
    remPct,
    gwGb,
    ifGb,
    remGb,
    interfaceServices: nIf,
    natBaseHourly,
    allNat,
    gwOnly,
    hybrid,
    natInstance,
    savingsGwOnly: allNat - gwOnly,
    savingsHybrid: allNat - hybrid,
    savingsInstance: allNat - natInstance,
    breakEvenGbPerAz,
    breakEvenGbPerService,
    avgGbPerService,
    interfaceSaves,
    recommended:
      nIf > 0 && hybrid < gwOnly
        ? { id: 'hybrid', cost: hybrid, savings: allNat - hybrid }
        : { id: 'gwOnly', cost: gwOnly, savings: allNat - gwOnly },
  };
}

export function calcServerFootprint({
  connections = 100_000,
  userspaceBytesPerConn = SERVER_PRESETS['slim-quic'].userspaceBytesPerConn,
  kernelBytesPerConn = SERVER_PRESETS['slim-quic'].kernelBytesPerConn,
  includeConntrack = false,
  tickHz = 1,
  payloadIn = 12,
  payloadOut = 16,
  wireOverheadIn = 48,
  wireOverheadOut = 48,
  regions = 4,
  deltaFrameBytes = 1084,
  snapshotFrameBytes = 1116,
  syncHz = 20,
} = {}) {
  const n = Math.round(clamp(connections, 0, 50_000_000));
  const uB = clamp(userspaceBytesPerConn, 0, 1e8);
  const kB = clamp(kernelBytesPerConn, 0, 1e8);
  const hz = clamp(tickHz, 0, 1000);
  const pIn = clamp(payloadIn, 0, 65_535);
  const pOut = clamp(payloadOut, 0, 65_535);
  const oIn = clamp(wireOverheadIn, 0, 1500);
  const oOut = clamp(wireOverheadOut, 0, 1500);
  const reg = Math.round(clamp(regions, 1, 64));
  const dBytes = clamp(deltaFrameBytes, 0, 1_048_576);
  const sBytes = clamp(snapshotFrameBytes, 0, 1_048_576);
  const sHz = clamp(syncHz, 0, 240);

  const userspaceBytes = n * uB;
  const kernelBytes = n * kB;
  const conntrackBytes = includeConntrack ? n * CONNTRACK_BYTES_PER_FLOW : 0;
  const totalBytes = userspaceBytes + kernelBytes + conntrackBytes;

  const updatesPerSec = n * hz;
  const ingressBytesPerSec = updatesPerSec * (pIn + oIn);
  const egressBytesPerSec = updatesPerSec * (pOut + oOut);
  const ingressMbps = (ingressBytesPerSec * 8) / 1_000_000;
  const egressMbps = (egressBytesPerSec * 8) / 1_000_000;

  const backboneBytesPerSecPerRegion = (dBytes + sBytes) * sHz;
  const backboneKbPerSecPerRegion = backboneBytesPerSecPerRegion / 1000;
  const backboneKbPerSecTotal = backboneKbPerSecPerRegion * reg;

  return {
    connections: n,
    userspaceBytes,
    kernelBytes,
    conntrackBytes,
    totalBytes,
    updatesPerSec,
    ingressMbps,
    egressMbps,
    totalMbps: ingressMbps + egressMbps,
    backboneKbPerSecPerRegion,
    backboneKbPerSecTotal,
    regions: reg,
  };
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= GIB) return `${(bytes / GIB).toFixed(2)} GiB`;
  if (bytes >= MIB) return `${(bytes / MIB).toFixed(2)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${Math.round(bytes)} B`;
}

export function formatUsd(n) {
  if (!Number.isFinite(n)) return '—';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  return `${sign}$${abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function estimatePolling(deltasMs) {
  const valid = deltasMs.filter((d) => Number.isFinite(d) && d >= 0.1 && d <= 250).sort((a, b) => a - b);
  if (valid.length === 0) return { minMs: null, medianMs: null, estHz: null, samples: 0 };
  const minMs = valid[0];
  const mid = Math.floor(valid.length / 2);
  const medianMs = valid.length % 2 === 1 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
  return {
    minMs,
    medianMs,
    estHz: Math.round(1000 / minMs),
    samples: valid.length,
  };
}

export function isChatter(gapSinceLastUpMs, thresholdMs = 35) {
  return Number.isFinite(gapSinceLastUpMs) && gapSinceLastUpMs >= 0 && gapSinceLastUpMs < thresholdMs;
}
