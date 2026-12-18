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

// --- AWS EKS Max Pods & ENI Prefix Delegation ---
// ENI & IPv4-per-ENI specs from AWS EC2 DescribeInstanceTypes (all Nitro).
export const EKS_INSTANCES = {
  't3.medium': { vcpu: 2, ramGiB: 4, enis: 3, ipsPerEni: 6 },
  't3.large': { vcpu: 2, ramGiB: 8, enis: 3, ipsPerEni: 12 },
  't3.xlarge': { vcpu: 4, ramGiB: 16, enis: 4, ipsPerEni: 15 },
  'm6i.large': { vcpu: 2, ramGiB: 8, enis: 3, ipsPerEni: 10 },
  'm6i.xlarge': { vcpu: 4, ramGiB: 16, enis: 4, ipsPerEni: 15 },
  'm6i.2xlarge': { vcpu: 8, ramGiB: 32, enis: 4, ipsPerEni: 30 },
  'm6i.4xlarge': { vcpu: 16, ramGiB: 64, enis: 8, ipsPerEni: 30 },
  'm6i.8xlarge': { vcpu: 32, ramGiB: 128, enis: 8, ipsPerEni: 30 },
  'm7g.large': { vcpu: 2, ramGiB: 8, enis: 3, ipsPerEni: 10 },
  'm7g.xlarge': { vcpu: 4, ramGiB: 16, enis: 4, ipsPerEni: 15 },
  'm7g.2xlarge': { vcpu: 8, ramGiB: 32, enis: 4, ipsPerEni: 30 },
  'c7g.xlarge': { vcpu: 4, ramGiB: 8, enis: 4, ipsPerEni: 15 },
  'r7g.xlarge': { vcpu: 4, ramGiB: 32, enis: 4, ipsPerEni: 15 },
};

// Official EKS bootstrap.sh / eks-node-adm kube-reserved CPU formula (millicores).
export function eksReservedCpuM(vcpu) {
  const c = Math.max(1, vcpu);
  let r = 60;
  if (c >= 2) r += 10;
  if (c >= 3) r += Math.min(2, c - 2) * 5;
  if (c > 4) r += (c - 4) * 2.5;
  return Math.round(r);
}

export function calcEksMaxPods({
  vcpu = 2,
  ramGiB = 8,
  enis = 3,
  ipsPerEni = 10,
  customNetworking = false,
  podCount = 120,
  podCpuM = 100,
  podRamMi = 256,
  subnetCidr = 22,
  warmPrefixes = 1,
} = {}) {
  const c = clamp(vcpu, 1, 192);
  const ramMi = clamp(ramGiB, 1, 24576) * 1024;
  const nEni = Math.max(1, Math.round(clamp(enis, 1, 16)) - (customNetworking ? 1 : 0));
  const ips = Math.max(1, Math.round(clamp(ipsPerEni, 1, 64)));
  const pods = Math.max(1, Math.round(clamp(podCount, 1, 100_000)));
  const reqCpu = clamp(podCpuM, 1, 192_000);
  const reqRam = clamp(podRamMi, 1, ramMi);
  const cidr = Math.round(clamp(subnetCidr, 16, 28));
  const warm = Math.round(clamp(warmPrefixes, 0, 4));

  const maxPodsStandard = nEni * (ips - 1) + 2;
  const rawPrefixPods = nEni * (ips - 1) * 16 + 2;
  const awsPrefixCap = c > 30 ? 250 : 110;
  const maxPodsPrefix = Math.min(awsPrefixCap, rawPrefixPods);

  const allocCpuM = Math.max(100, c * 1000 - eksReservedCpuM(c));
  const allocRamFor = (mp) => Math.max(128, ramMi - (11 * mp + 255) - 100);

  const sizeFor = (mp) => {
    const allocRamMi = allocRamFor(mp);
    const byCpu = Math.max(1, Math.floor(allocCpuM / reqCpu));
    const byRam = Math.max(1, Math.floor(allocRamMi / reqRam));
    const podsPerNode = Math.max(1, Math.min(mp, byCpu, byRam));
    const nodes = Math.ceil(pods / podsPerNode);
    const bottleneck =
      podsPerNode === mp && mp < byCpu && mp < byRam
        ? 'ENI / IP limit'
        : byRam <= byCpu
          ? 'Memory'
          : 'CPU';
    const cpuUtilPct = Math.min(100, Math.round(((podsPerNode * reqCpu) / allocCpuM) * 100));
    const ramUtilPct = Math.min(100, Math.round(((podsPerNode * reqRam) / allocRamMi) * 100));
    return { maxPods: mp, allocRamMi, byCpu, byRam, podsPerNode, nodes, bottleneck, cpuUtilPct, ramUtilPct };
  };

  const standard = sizeFor(maxPodsStandard);
  const prefix = sizeFor(maxPodsPrefix);

  const usableSubnetIps = 2 ** (32 - cidr) - 5;
  const ipsNeededStandard = standard.nodes * (standard.podsPerNode + 1);
  const prefixesPerNode = Math.ceil(Math.max(0, prefix.podsPerNode - 2) / 16) + warm;
  const ipsNeededPrefix = prefix.nodes * (prefixesPerNode * 16 + 1);

  return {
    vcpu: c,
    ramGiB: ramMi / 1024,
    allocCpuM,
    maxPodsStandard,
    maxPodsPrefix,
    awsPrefixCap,
    standard,
    prefix,
    nodesSaved: standard.nodes - prefix.nodes,
    cidr,
    usableSubnetIps,
    ipsNeededStandard,
    ipsNeededPrefix,
    prefixesPerNode,
    standardFitsSubnet: ipsNeededStandard <= usableSubnetIps,
    prefixFitsSubnet: ipsNeededPrefix <= usableSubnetIps,
  };
}

// --- LLM VRAM, GQA KV Cache & Quantization Calculator ---
// Architecture fields from published Hugging Face config.json files.
export const LLM_MODELS = {
  'llama-3.1-8b': { label: 'Llama 3.1 8B', paramsB: 8.03, activeParamsB: 8.03, layers: 32, kvHeads: 8, headDim: 128 },
  'llama-3.3-70b': { label: 'Llama 3.3 70B', paramsB: 70.6, activeParamsB: 70.6, layers: 80, kvHeads: 8, headDim: 128 },
  'qwen-2.5-7b': { label: 'Qwen 2.5 7B', paramsB: 7.6, activeParamsB: 7.6, layers: 28, kvHeads: 4, headDim: 128 },
  'qwen-2.5-14b': { label: 'Qwen 2.5 14B', paramsB: 14.8, activeParamsB: 14.8, layers: 48, kvHeads: 8, headDim: 128 },
  'qwen-2.5-32b': { label: 'Qwen 2.5 32B', paramsB: 32.8, activeParamsB: 32.8, layers: 64, kvHeads: 8, headDim: 128 },
};

// Typical llama.cpp / GGUF effective bits per weight (editable in UI).
export const LLM_QUANTS = {
  FP16: { label: 'FP16 / BF16 (16.0 bpw)', bpw: 16 },
  Q8_0: { label: 'Q8_0 (8.50 bpw)', bpw: 8.5 },
  FP8: { label: 'FP8 (8.00 bpw)', bpw: 8 },
  Q6_K: { label: 'Q6_K (6.56 bpw)', bpw: 6.56 },
  Q5_K_M: { label: 'Q5_K_M (5.69 bpw)', bpw: 5.69 },
  Q4_K_M: { label: 'Q4_K_M (4.85 bpw)', bpw: 4.85 },
  Q3_K_M: { label: 'Q3_K_M (3.91 bpw)', bpw: 3.91 },
  IQ2_XXS: { label: 'IQ2_XXS (2.06 bpw)', bpw: 2.06 },
};

export const LLM_GPUS = [
  { id: 'rtx-3060-12', label: 'RTX 3060 (12 GB)', vramGiB: 12, bwGBs: 360 },
  { id: 'rtx-4070tis', label: 'RTX 4070 Ti SUPER (16 GB)', vramGiB: 16, bwGBs: 672 },
  { id: 'rtx-3090', label: 'RTX 3090 (24 GB)', vramGiB: 24, bwGBs: 936 },
  { id: 'rtx-4090', label: 'RTX 4090 (24 GB)', vramGiB: 24, bwGBs: 1008 },
  { id: 'rtx-5090', label: 'RTX 5090 (32 GB)', vramGiB: 32, bwGBs: 1792 },
  { id: 'a100-pcie', label: 'A100 80GB PCIe', vramGiB: 80, bwGBs: 1935 },
  { id: 'a100-sxm', label: 'A100 80GB SXM', vramGiB: 80, bwGBs: 2039 },
  { id: 'h100-sxm', label: 'H100 80GB SXM', vramGiB: 80, bwGBs: 3350 },
  { id: 'm4-max-128', label: 'Apple M4 Max (128 GB)', vramGiB: 128, bwGBs: 546 },
];

export function calcLlmVram({
  paramsB = 8.03,
  activeParamsB = 8.03,
  layers = 32,
  kvHeads = 8,
  headDim = 128,
  weightBpw = 4.85,
  kvBits = 16,
  contextLen = 8192,
  batchSize = 1,
  overheadGiB = 0.75,
  gpuVramGiB = 16,
  gpuBwGBs = 672,
  gpuCount = 1,
} = {}) {
  const p = clamp(paramsB, 0.05, 5000);
  const ap = clamp(activeParamsB, 0.05, p);
  const L = Math.max(1, Math.round(clamp(layers, 1, 512)));
  const kvh = Math.max(1, Math.round(clamp(kvHeads, 1, 256)));
  const hd = Math.max(16, Math.round(clamp(headDim, 16, 1024)));
  const wBpw = clamp(weightBpw, 1, 32);
  const kvB = clamp(kvBits, 2, 32);
  const ctx = Math.max(128, Math.round(clamp(contextLen, 128, 2_097_152)));
  const bs = Math.max(1, Math.round(clamp(batchSize, 1, 256)));
  const ov = clamp(overheadGiB, 0, 64);
  const vramOne = clamp(gpuVramGiB, 1, 1024);
  const bwOne = clamp(gpuBwGBs, 10, 20_000);
  const gpus = Math.max(1, Math.round(clamp(gpuCount, 1, 16)));

  const weightsBytes = p * 1e9 * (wBpw / 8);
  const activeBytes = ap * 1e9 * (wBpw / 8);
  const kvBytes = 2 * L * kvh * hd * ctx * bs * (kvB / 8);
  const weightsGiB = weightsBytes / GIB;
  const kvGiB = kvBytes / GIB;
  const totalGiB = weightsGiB + kvGiB + ov;

  const availGiB = vramOne * gpus;
  const headroomGiB = availGiB - totalGiB;
  const fits = headroomGiB >= 0;
  const status = headroomGiB >= 1.5 ? 'fits' : headroomGiB >= 0 ? 'tight' : 'overflow';
  const gpusNeeded = Math.max(1, Math.ceil(totalGiB / vramOne));
  const layersOnGpu = fits
    ? L
    : Math.max(0, Math.min(L, Math.floor(((availGiB - kvGiB - ov) / Math.max(weightsGiB, 1e-6)) * L)));

  // Single-stream memory-bandwidth decode ceiling (weights + 1x KV cache read per token).
  const singleStreamReadGB = (activeBytes + kvBytes / bs) / 1e9;
  const ceilingTokPerSec = singleStreamReadGB > 0 ? (bwOne * gpus) / singleStreamReadGB : 0;

  return {
    weightsGiB,
    kvGiB,
    overheadGiB: ov,
    totalGiB,
    availGiB,
    headroomGiB,
    fits,
    status,
    gpusNeeded,
    layers: L,
    layersOnGpu,
    ceilingTokPerSec,
    typicalLowTok: ceilingTokPerSec * 0.65,
    typicalHighTok: ceilingTokPerSec * 0.8,
  };
}

// --- AI robots.txt & llms.txt Generator + Validator ---
export const AI_BOTS = [
  { ua: 'Googlebot', group: 'search', owner: 'Google', note: 'Google Search indexing' },
  { ua: 'Bingbot', group: 'search', owner: 'Microsoft', note: 'Bing & DuckDuckGo index' },
  { ua: 'Applebot', group: 'search', owner: 'Apple', note: 'Siri & Spotlight search' },
  { ua: 'DuckDuckBot', group: 'search', owner: 'DuckDuckGo', note: 'DuckDuckGo crawler' },
  { ua: 'OAI-SearchBot', group: 'ai-search', owner: 'OpenAI', note: 'ChatGPT Search citations' },
  { ua: 'ChatGPT-User', group: 'ai-search', owner: 'OpenAI', note: 'On-demand user fetch' },
  { ua: 'Claude-SearchBot', group: 'ai-search', owner: 'Anthropic', note: 'Claude Search indexing' },
  { ua: 'Claude-User', group: 'ai-search', owner: 'Anthropic', note: 'On-demand user fetch' },
  { ua: 'PerplexityBot', group: 'ai-search', owner: 'Perplexity', note: 'Perplexity search index' },
  { ua: 'Perplexity-User', group: 'ai-search', owner: 'Perplexity', note: 'On-demand user fetch' },
  { ua: 'GPTBot', group: 'ai-train', owner: 'OpenAI', note: 'Model training crawler' },
  { ua: 'ClaudeBot', group: 'ai-train', owner: 'Anthropic', note: 'Model training crawler' },
  { ua: 'Google-Extended', group: 'ai-train', owner: 'Google', note: 'Gemini / Vertex training opt-out' },
  { ua: 'Applebot-Extended', group: 'ai-train', owner: 'Apple', note: 'Apple Intelligence training opt-out' },
  { ua: 'meta-externalagent', group: 'ai-train', owner: 'Meta', note: 'Meta AI training / fetch' },
  { ua: 'CCBot', group: 'ai-train', owner: 'Common Crawl', note: 'Open crawl used in LLM datasets' },
  { ua: 'Bytespider', group: 'ai-train', owner: 'ByteDance', note: 'Model training crawler' },
  { ua: 'Amazonbot', group: 'ai-train', owner: 'Amazon', note: 'Alexa / AI crawler' },
  { ua: 'cohere-ai', group: 'ai-train', owner: 'Cohere', note: 'Cohere AI crawler' },
  { ua: 'Diffbot', group: 'ai-train', owner: 'Diffbot', note: 'Knowledge-graph scraper' },
];

export function generateRobotsTxt({ allowedMap = {}, disallowPaths = [], sitemapUrl = '' } = {}) {
  const cleanPaths = disallowPaths
    .map((p) => String(p).trim())
    .filter(Boolean)
    .map((p) => (p.startsWith('/') ? p : `/${p}`));
  const lines = ['# Generated per RFC 9309 — one standalone block per User-agent', ''];
  for (const bot of AI_BOTS) {
    const allow = allowedMap[bot.ua] !== false;
    lines.push(`User-agent: ${bot.ua}`);
    if (allow) {
      lines.push('Allow: /');
      for (const p of cleanPaths) lines.push(`Disallow: ${p}`);
    } else {
      lines.push('Disallow: /');
    }
    lines.push('');
  }
  lines.push('User-agent: *');
  lines.push('Allow: /');
  for (const p of cleanPaths) lines.push(`Disallow: ${p}`);
  const sm = String(sitemapUrl || '').trim();
  if (sm) {
    lines.push('');
    lines.push(`Sitemap: ${sm}`);
  }
  return lines.join('\n') + '\n';
}

export function validateLlmsTxt(raw) {
  const text = String(raw || '');
  const lines = text.split(/\r?\n/);
  const issues = [];
  let h1Count = 0;
  let firstNonEmpty = -1;
  let hasQuote = false;
  let sections = 0;
  let links = 0;
  const seenUrls = new Set();

  lines.forEach((line, idx) => {
    const ln = idx + 1;
    const t = line.trim();
    if (!t) return;
    if (firstNonEmpty === -1) {
      firstNonEmpty = ln;
      if (!/^#\s+\S/.test(t)) {
        issues.push({ level: 'error', line: ln, message: 'First non-empty line must be an H1 title (`# Site Name`).' });
      }
    }
    if (/^#\s+/.test(t)) {
      h1Count++;
      if (h1Count > 1) issues.push({ level: 'warn', line: ln, message: 'Multiple H1 headings found; llmstxt.org expects exactly one.' });
    } else if (/^>\s+/.test(t)) {
      hasQuote = true;
    } else if (/^##\s+\S/.test(t)) {
      sections++;
    } else if (/^-\s+\[/.test(t)) {
      const m = /^-\s+\[([^\]]+)\]\(([^)\s]+)\)(?::\s*(.*))?$/.exec(t);
      if (!m) {
        issues.push({ level: 'error', line: ln, message: 'Malformed list link; expected `- [Title](https://...): description`.' });
        return;
      }
      links++;
      const url = m[2];
      try {
        const parsed = new URL(url);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          issues.push({ level: 'error', line: ln, message: `Unsupported URL protocol: ${parsed.protocol}` });
        }
      } catch {
        issues.push({ level: 'error', line: ln, message: `Link URL must be absolute: ${url}` });
      }
      if (seenUrls.has(url)) issues.push({ level: 'warn', line: ln, message: `Duplicate URL: ${url}` });
      seenUrls.add(url);
      if (!m[3] || !m[3].trim()) {
        issues.push({ level: 'warn', line: ln, message: 'Link has no trailing `: description` (helps LLMs decide whether to fetch).' });
      }
    }
  });

  if (firstNonEmpty === -1) issues.push({ level: 'error', line: 1, message: 'File is empty.' });
  if (firstNonEmpty !== -1 && !hasQuote) issues.push({ level: 'warn', line: 2, message: 'Missing optional `> blockquote` summary right under the H1.' });
  if (firstNonEmpty !== -1 && sections === 0) issues.push({ level: 'warn', line: 1, message: 'No `## Section` headings found.' });
  if (firstNonEmpty !== -1 && links === 0) issues.push({ level: 'error', line: 1, message: 'No markdown resource links (`- [Title](url)`) found.' });
  const bytes = new TextEncoder().encode(text).length;
  const estTokens = Math.ceil(text.length / 4);
  if (estTokens > 12_000) issues.push({ level: 'warn', line: 1, message: `Large llms.txt (~${estTokens.toLocaleString('en-US')} est. tokens); keep the index compact and put full docs in llms-full.txt.` });

  return { issues, stats: { bytes, estTokens, sections, links } };
}

export function validateRobotsTxt(raw) {
  const lines = String(raw || '').split(/\r?\n/);
  const issues = [];
  let groups = 0;
  let sitemaps = 0;
  let disallows = 0;
  let allows = 0;
  let inGroup = false;
  let wildcard = false;
  let blocksAllWildcard = false;

  lines.forEach((line, idx) => {
    const ln = idx + 1;
    const stripped = line.replace(/#.*$/, '').trim();
    if (!stripped) {
      wildcard = false;
      return;
    }
    const colon = stripped.indexOf(':');
    if (colon === -1) {
      issues.push({ level: 'error', line: ln, message: 'Missing `:` directive separator.' });
      return;
    }
    const key = stripped.slice(0, colon).trim().toLowerCase();
    const val = stripped.slice(colon + 1).trim();
    if (key === 'user-agent') {
      if (!val) issues.push({ level: 'error', line: ln, message: 'Empty User-agent value.' });
      groups++;
      inGroup = true;
      wildcard = val === '*';
    } else if (key === 'disallow' || key === 'allow') {
      if (!inGroup) issues.push({ level: 'error', line: ln, message: `${key} appears before any User-agent directive.` });
      if (val && !val.startsWith('/')) issues.push({ level: 'warn', line: ln, message: `Path should start with '/': ${val}` });
      if (key === 'disallow') {
        disallows++;
        if (wildcard && val === '/') blocksAllWildcard = true;
      } else {
        allows++;
      }
    } else if (key === 'sitemap') {
      sitemaps++;
      try {
        const u = new URL(val);
        if (!['http:', 'https:'].includes(u.protocol)) issues.push({ level: 'error', line: ln, message: 'Sitemap must use http/https.' });
      } catch {
        issues.push({ level: 'error', line: ln, message: `Sitemap URL must be absolute: ${val || '(empty)'}` });
      }
    } else if (key !== 'crawl-delay' && key !== 'host') {
      issues.push({ level: 'warn', line: ln, message: `Non-standard directive: ${key}` });
    }
  });

  if (groups === 0) issues.push({ level: 'warn', line: 1, message: 'No User-agent blocks found.' });
  if (sitemaps === 0) issues.push({ level: 'warn', line: 1, message: 'No Sitemap directive declared.' });
  if (blocksAllWildcard) issues.push({ level: 'warn', line: 1, message: '`User-agent: *` with `Disallow: /` blocks all unspecified crawlers (including search engines without an explicit Allow block).' });

  return { issues, stats: { groups, sitemaps, disallows, allows } };
}

// --- AWS EKS Cost, Extended Support & Auto Mode Savings Calculator ---
// Published us-east-1 defaults (730 hrs/mo).
export const EKS_CP_STANDARD_HR = 0.10;
export const EKS_CP_EXTENDED_HR = 0.60;
export const EBS_GP2_PER_GIB = 0.10;
export const EBS_GP3_PER_GIB = 0.08;

export function calcEksCost({
  standardClusters = 2,
  extendedClusters = 1,
  monthlyCompute = 25_000,
  gp2GiB = 10_000,
  rightSizePct = 20,
  spotSharePct = 35,
  spotDiscountPct = 60,
  gravitonSharePct = 50,
  gravitonDiscountPct = 18,
  spSharePct = 60,
  spDiscountPct = 22,
  autoModeSurchargePct = 12,
} = {}) {
  const std = Math.round(clamp(standardClusters, 0, 500));
  const ext = Math.round(clamp(extendedClusters, 0, 500));
  const compute = clamp(monthlyCompute, 0, 1e8);
  const gp2 = clamp(gp2GiB, 0, 1e9);

  const rsPct = clamp(rightSizePct, 0, 80);
  const spSh = clamp(spotSharePct, 0, 100);
  const spDisc = clamp(spotDiscountPct, 0, 90);
  const gravSh = clamp(gravitonSharePct, 0, 100);
  const gravDisc = clamp(gravitonDiscountPct, 0, 60);
  const planSh = clamp(spSharePct, 0, 100);
  const planDisc = clamp(spDiscountPct, 0, 75);
  const amPct = clamp(autoModeSurchargePct, 0, 30);

  const cpCurrent = std * HOURS_PER_MONTH * EKS_CP_STANDARD_HR + ext * HOURS_PER_MONTH * EKS_CP_EXTENDED_HR;
  const cpAfterUpgrade = (std + ext) * HOURS_PER_MONTH * EKS_CP_STANDARD_HR;
  const cpSavings = cpCurrent - cpAfterUpgrade;

  const storageCurrent = gp2 * EBS_GP2_PER_GIB;
  const storageAfter = gp2 * EBS_GP3_PER_GIB;
  const storageSavings = storageCurrent - storageAfter;

  const rightSizeSavings = compute * (rsPct / 100);
  const afterRightSize = compute - rightSizeSavings;

  const spotBase = afterRightSize * (spSh / 100);
  const spotSavings = spotBase * (spDisc / 100);

  const onDemandRem = afterRightSize - spotBase;
  const gravitonSavings = onDemandRem * (gravSh / 100) * (gravDisc / 100);

  const afterGravitonOd = onDemandRem - gravitonSavings;
  const spSavings = afterGravitonOd * (planSh / 100) * (planDisc / 100);

  const computeAfter = afterRightSize - spotSavings - gravitonSavings - spSavings;
  const currentTotal = cpCurrent + compute + storageCurrent;
  const karpenterTotal = cpAfterUpgrade + computeAfter + storageAfter;
  const totalSavings = currentTotal - karpenterTotal;
  const savingsPct = currentTotal > 0 ? (totalSavings / currentTotal) * 100 : 0;

  // Auto Mode fee applies to On-Demand instance price (Savings Plans do not discount the surcharge).
  const autoModeBaseOd = afterRightSize - gravitonSavings;
  const autoModeSurcharge = autoModeBaseOd * (amPct / 100);
  const autoModeTotal = karpenterTotal + autoModeSurcharge;

  return {
    standardClusters: std,
    extendedClusters: ext,
    monthlyCompute: compute,
    gp2GiB: gp2,
    cpCurrent,
    cpAfterUpgrade,
    cpSavings,
    storageCurrent,
    storageAfter,
    storageSavings,
    rightSizeSavings,
    spotSavings,
    gravitonSavings,
    spSavings,
    computeAfter,
    currentTotal,
    karpenterTotal,
    totalSavings,
    annualSavings: totalSavings * 12,
    savingsPct,
    autoModeSurcharge,
    autoModeAnnual: autoModeSurcharge * 12,
    autoModeTotal,
  };
}

export function formatEksBrief(r) {
  return [
    '# AWS EKS Cost Optimization Estimate',
    '',
    `- Clusters: ${r.standardClusters} standard + ${r.extendedClusters} extended support`,
    `- Current monthly spend (control plane + compute + gp2): ${formatUsd(r.currentTotal)} (${formatUsd(r.currentTotal * 12)}/yr)`,
    `- Optimized (self-managed Karpenter): ${formatUsd(r.karpenterTotal)}/mo`,
    `- Estimated savings: ${formatUsd(r.totalSavings)}/mo (${formatUsd(r.annualSavings)}/yr, ${r.savingsPct.toFixed(1)}%)`,
    '',
    '## Breakdown (monthly)',
    `- Upgrade extended-support clusters ($0.60 -> $0.10/hr): -${formatUsd(r.cpSavings)}`,
    `- Right-sizing + Karpenter consolidation: -${formatUsd(r.rightSizeSavings)}`,
    `- Spot for interruptible workloads: -${formatUsd(r.spotSavings)}`,
    `- Graviton (ARM64) on eligible On-Demand: -${formatUsd(r.gravitonSavings)}`,
    `- Compute Savings Plan on stable baseline: -${formatUsd(r.spSavings)}`,
    `- EBS gp2 -> gp3 migration: -${formatUsd(r.storageSavings)}`,
    '',
    `## EKS Auto Mode comparison`,
    `- Estimated management surcharge (not discounted by Savings Plans): +${formatUsd(r.autoModeSurcharge)}/mo (+${formatUsd(r.autoModeAnnual)}/yr)`,
    `- Total with EKS Auto Mode: ${formatUsd(r.autoModeTotal)}/mo`,
    '',
    '_Estimate based on user-supplied editable assumptions via https://www.alexpruteanu.cloud/tools/eks-cost-calculator/_',
  ].join('\n');
}

// --- AI-Built App 20-Point Security & Launch Readiness Checklist ---
// 5 categories × (1 critical=10, 2 high=4, 1 medium=2) = 20 pts/category = 100 exact.
export const AI_CHECK_WEIGHTS = { critical: 10, high: 4, medium: 2 };

export const AI_APP_CHECKS = [
  { id: 'auth-server', cat: 'Auth & Access', sev: 'critical', title: 'Server-side auth on every private route & mutation', fix: 'Enforce session/JWT checks in API middleware or server handlers, not only in hidden frontend buttons or client routers.' },
  { id: 'auth-idor', cat: 'Auth & Access', sev: 'high', title: 'Row-level ownership / IDOR checks on every record read & write', fix: 'Scope every query by the authenticated user/tenant ID (or enable and test Postgres RLS policies) so changing an ID in the URL never returns another user\'s row.' },
  { id: 'auth-role', cat: 'Auth & Access', sev: 'high', title: 'Client-supplied userId, role, or isAdmin fields ignored', fix: 'Derive identity and roles exclusively from the verified server session or DB record — never from JSON request bodies.' },
  { id: 'auth-webhook', cat: 'Auth & Access', sev: 'medium', title: 'Webhook HMAC signatures verified before processing', fix: 'Verify raw-body HMAC signatures (Stripe, Dodo, GitHub, Slack) using constant-time comparison and reject unsigned/replayed requests.' },

  { id: 'sec-bundle', cat: 'Secrets & Data', sev: 'critical', title: 'Zero secret API or service-role keys in frontend bundle or Git', fix: 'Move service-role/secret keys strictly server-side, scan git history with gitleaks/trufflehog, and rotate any key that was ever committed or prefixed with NEXT_PUBLIC_/VITE_.' },
  { id: 'sec-prompt', cat: 'Secrets & Data', sev: 'high', title: 'Credentials pasted into AI chats or logs have been rotated', fix: 'Rotate DB passwords, API tokens, and signing secrets that appeared in chat transcripts, screenshots, or console.log output.' },
  { id: 'sec-cookie', cat: 'Secrets & Data', sev: 'high', title: 'HTTPS enforced + HttpOnly, Secure, SameSite session cookies', fix: 'Avoid storing long-lived auth tokens in localStorage where any XSS can steal them; set HttpOnly, Secure, and SameSite=Lax/Strict.' },
  { id: 'sec-fields', cat: 'Secrets & Data', sev: 'medium', title: 'API responses use explicit field allowlists (no SELECT *)', fix: 'Return explicit DTO projections so password hashes, reset tokens, internal flags, or other users\' emails never leak into JSON.' },

  { id: 'inp-pay', cat: 'Input & Payments', sev: 'critical', title: 'Prices, quotas & paid entitlements verified server-side', fix: 'Look up prices from your backend/payment provider catalog and unlock features only from verified webhooks — never trust client `price`, `plan`, or `?paid=true`.' },
  { id: 'inp-sqli', cat: 'Input & Payments', sev: 'high', title: 'Parameterized SQL queries & schema-validated inputs', fix: 'Validate every payload with Zod/Pydantic/Protovalidate and pass all variables as bound query parameters (zero string concatenation in SQL/shell).' },
  { id: 'inp-rate', cat: 'Input & Payments', sev: 'high', title: 'Rate limits + hard spend caps on AI/LLM & auth endpoints', fix: 'Apply per-IP/per-user rate limiting on login, signup, and LLM endpoints, and configure hard monthly provider billing caps so a bot can\'t drain your API key.' },
  { id: 'inp-xss', cat: 'Input & Payments', sev: 'medium', title: 'No raw HTML injection, eval(), or unvalidated SSRF fetches', fix: 'Remove dangerouslySetInnerHTML/eval on user input and block private/metadata IP ranges (127.0.0.0/8, 169.254.169.254) on server-side URL fetches.' },

  { id: 'db-backup', cat: 'Data & Backups', sev: 'critical', title: 'Automated encrypted backups + at least one verified restore', fix: 'Enable daily automated encrypted backups (plus PITR if available) and run an actual restore into a staging DB — untested backups fail silently.' },
  { id: 'db-tx', cat: 'Data & Backups', sev: 'high', title: 'Atomic transactions, unique keys & foreign keys on writes', fix: 'Wrap credit/balance/inventory mutations in DB transactions with unique idempotency keys so double-clicks or webhook retries cannot double-grant.' },
  { id: 'db-mig', cat: 'Data & Backups', sev: 'high', title: 'Versioned, backward-compatible database migrations', fix: 'Track schema changes in versioned SQL/ORM migrations (never ad-hoc console edits) and follow expand-contract so deploys stay zero-downtime.' },
  { id: 'db-pii', cat: 'Data & Backups', sev: 'medium', title: 'Account deletion path & accurate privacy policy published', fix: 'Implement cascading user deletion/export and document every sub-processor (hosting, analytics, LLM APIs, payments) in /privacy.' },

  { id: 'ops-ci', cat: 'Deploy & Ops', sev: 'critical', title: 'Automated CI builds, tests & dependency/CVE scans before deploy', fix: 'Block merges to main on failing tests, typecheck, and vulnerability scans (npm audit / trivy) — never deploy straight from a dirty laptop.' },
  { id: 'ops-img', cat: 'Deploy & Ops', sev: 'high', title: 'Non-root, pinned runtime/container versions (no :latest)', fix: 'Pin exact base image tags/digests, run as a non-root user on a minimal/distroless image, and drop unnecessary Linux capabilities.' },
  { id: 'ops-roll', cat: 'Deploy & Ops', sev: 'high', title: 'Health checks, zero-downtime deploy & tested rollback', fix: 'Add readiness/liveness probes, graceful SIGTERM shutdown, and practice rolling back one release before launch day.' },
  { id: 'ops-obs', cat: 'Deploy & Ops', sev: 'medium', title: 'Structured logs (no secrets), error tracking & 5xx alerts', fix: 'Redact auth headers/tokens from logs, ship exceptions to Sentry/OpenTelemetry, and alert on 5xx spikes or downtime.' },
];

const SEV_RANK = { critical: 0, high: 1, medium: 2 };

export function scoreAiAppAudit(answers = {}) {
  let score = 0;
  let maxScore = 0;
  let passed = 0;
  let failed = 0;
  let unsure = 0;
  let criticalGaps = 0;
  let highGaps = 0;
  let mediumGaps = 0;
  const catMap = new Map();
  const gaps = [];

  for (const item of AI_APP_CHECKS) {
    const w = AI_CHECK_WEIGHTS[item.sev];
    maxScore += w;
    if (!catMap.has(item.cat)) catMap.set(item.cat, { name: item.cat, score: 0, max: 0, passed: 0, total: 0 });
    const c = catMap.get(item.cat);
    c.max += w;
    c.total += 1;

    const st = answers[item.id] === 'pass' ? 'pass' : answers[item.id] === 'fail' ? 'fail' : 'unsure';
    if (st === 'pass') {
      score += w;
      c.score += w;
      c.passed += 1;
      passed += 1;
    } else {
      if (st === 'fail') failed += 1;
      else unsure += 1;
      if (item.sev === 'critical') criticalGaps += 1;
      else if (item.sev === 'high') highGaps += 1;
      else mediumGaps += 1;
      gaps.push({ ...item, state: st, weight: w });
    }
  }

  gaps.sort((a, b) => SEV_RANK[a.sev] - SEV_RANK[b.sev] || (a.state === 'fail' ? -1 : 1) - (b.state === 'fail' ? -1 : 1));
  const verdict = criticalGaps > 0 ? 'block' : score < 80 ? 'caution' : 'ready';

  return {
    score,
    maxScore,
    passed,
    failed,
    unsure,
    criticalGaps,
    highGaps,
    mediumGaps,
    verdict,
    categories: Array.from(catMap.values()),
    gaps,
  };
}

export function formatAiAuditReport(appName, r) {
  const name = (appName || 'Untitled App').trim() || 'Untitled App';
  const verdictLabel =
    r.verdict === 'block'
      ? 'DO NOT LAUNCH — unresolved CRITICAL gaps'
      : r.verdict === 'caution'
        ? 'CAUTION — fix high-risk gaps before scaling'
        : 'READY — all critical checks passed';
  const lines = [
    `# AI-Built App Launch Audit: ${name}`,
    '',
    `- Verified score: **${r.score} / ${r.maxScore}**`,
    `- Verdict: ${verdictLabel}`,
    `- Checks: ${r.passed} pass · ${r.failed} fail · ${r.unsure} unverified (${r.criticalGaps} critical, ${r.highGaps} high, ${r.mediumGaps} medium open)`,
    '',
  ];
  if (r.gaps.length > 0) {
    lines.push('## Open Findings (Prioritized)');
    for (const g of r.gaps) {
      lines.push(`- [${g.sev.toUpperCase()} · ${g.state.toUpperCase()}] **${g.title}** (${g.cat}) — ${g.fix}`);
    }
  } else {
    lines.push('All 20 launch-readiness checks marked Pass.');
  }
  lines.push('', '_Generated via https://www.alexpruteanu.cloud/tools/ai-app-readiness-check/_');
  return lines.join('\n');
}
