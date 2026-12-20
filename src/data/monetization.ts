// Centralized monetization, live Dodo Payments checkout, ad network, and affiliate/partner configuration.
// Paste approved affiliate URLs/tags into AFFILIATE_CONFIG below — every matching blog post and
// calculator page switches automatically with zero template edits.

export const ADSENSE_CLIENT = 'ca-pub-9277515697591580';

// Paste your real approved referral URLs / tags here after registering (leave empty to stay disabled):
// - Cast AI Referral ($100/demo + paid deal bonus): https://cast.ai/partners/ (referral program)
// - Amazon Associates (3-4% on YubiKey, TP-Link UB500, split-kb gear): https://affiliate-program.amazon.com/
// - Seeed Studio Affiliate (3-8% on XIAO nRF52840): https://www.seeedstudio.com/affiliate
// - 1Password via CJ Affiliate ($2/signup + 25% first payment): https://www.cj.com/ (advertiser: 1Password)
// - Hetzner Cloud Referral (EUR 20 credit/payout for self-hosters): https://console.hetzner.cloud/
export const AFFILIATE_CONFIG = {
  castAiUrl: '',
  amazonTag: '',
  seeedUrl: '',
  onePasswordUrl: '',
  hetznerUrl: '',
} as const;

// Live Dodo Payments production hosted checkout links (verified against kayber-support-production)
const KAYBER_RETURN = encodeURIComponent('https://www.alexpruteanu.cloud/kayber/#support');
export const DODO_CHECKOUT = {
  monthly: `https://checkout.dodopayments.com/buy/pdt_0Nu1Oy4gFbfoy96QmAtEI?quantity=1&redirect_url=${KAYBER_RETURN}`,
  annual: `https://checkout.dodopayments.com/buy/pdt_0Nu1OyDA2dxcAhVskIJR2?quantity=1&redirect_url=${KAYBER_RETURN}`,
  founder: `https://checkout.dodopayments.com/buy/pdt_0Nu1OyL6bjm1GtLTAkFFQ?quantity=1&redirect_url=${KAYBER_RETURN}`,
  colors: `https://checkout.dodopayments.com/buy/pdt_0Nu1OyTGlTw6WobqWzMDG?quantity=1&redirect_url=${KAYBER_RETURN}`,
} as const;

// Live manual AdSense responsive display ad unit slot IDs
export const ADSENSE_SLOTS = {
  blogBottom: '6640901593',
  benchmarksBottom: '8003928038',
  kayberBottom: '7225781992', // wired in keybr-rs/web/ads.js (free tier only; hidden for Pro/Lifetime)
} as const;

export interface PartnerOffer {
  id: string;
  name: string;
  tagline: string;
  cta: string;
  href: string;
  sponsored: boolean;
  /** Topic tags that trigger this contextual offer on blog posts */
  matchTags: string[];
}

// Keep indices [0..3] stable for existing destructured imports across pages.
export const ACTIVE_PARTNERS: PartnerOffer[] = [
  {
    id: 'keychron',
    name: 'Keychron Mechanical Keyboards',
    tagline: 'Low-latency QMK/VIA keyboards built for Rust, Vim, and 100k typing races on Kayber.',
    cta: 'Shop Keychron',
    href: 'https://www.keychron.com/?ref=kayber',
    sponsored: true,
    matchTags: ['keyboard', 'zmk', 'ble', 'bluetooth', 'split', 'embedded', 'hardware', 'typing', 'kayber', 'wayland'],
  },
  {
    id: 'consulting-audit',
    name: 'AWS / EKS Cost & AI Security Audit',
    tagline: 'Cut cloud waste 20–40% or harden AI-built production systems in 1–2 weeks with full team handover.',
    cta: 'Book free 30-min call',
    href: 'https://cal.eu/alexpruteanu',
    sponsored: false,
    matchTags: ['aws', 'eks', 'kubernetes', 'karpenter', 'terraform', 'devops', 'cloud', 'security', 'ci/cd', 'ai', 'cost', 'finops'],
  },
  {
    id: 'direct-sponsor',
    name: 'Sponsor This Site or AI Benchmark',
    tagline: 'Reach DevOps engineers, Rust/Go builders, and AI agent teams directly — zero trackers, native placement.',
    cta: 'View sponsor slots',
    href: '/sponsor',
    sponsored: false,
    matchTags: [],
  },
  {
    id: 'kayber-pro',
    name: 'Kayber Pro ($2.99/mo) & Lifetime ($39)',
    tagline: 'Ad-free typing + encrypted backups + exclusive 3D hardware finishes across all 6 Rust WebGL2 games.',
    cta: 'Unlock Pro / Lifetime',
    href: '/pro',
    sponsored: false,
    matchTags: ['rust', 'kayber', 'webgl', 'quic', 'benchmark', 'arcade', 'tetris', 'gaming', 'crypto'],
  },
  {
    id: 'chatter-teams',
    name: 'Chatter for Teams — Self-Hosted Pilot',
    tagline: 'Deploy Signal-encrypted team messaging on your own infrastructure with native Linux, desktop, and mobile clients.',
    cta: 'Explore team pilot',
    href: '/chatter-teams/',
    sponsored: false,
    matchTags: ['chatter', 'signal', 'messaging', 'privacy', 'e2ee', 'slint'],
  },
  {
    id: 'eks-calculator',
    name: 'Free AWS EKS Cost & Savings Calculator',
    tagline: 'Model Karpenter vs EKS Auto Mode (12% fee), extended-support penalties, Graviton, and Spot savings in 30 seconds.',
    cta: 'Run EKS calculator',
    href: '/tools/eks-cost-calculator/',
    sponsored: false,
    matchTags: ['aws', 'eks', 'kubernetes', 'karpenter', 'finops', 'cost'],
  },
  {
    id: 'ai-security-checklist',
    name: 'Free AI-Built App Security Checklist',
    tagline: '20-point pre-launch security & production readiness audit with a copyable Markdown report.',
    cta: 'Run security check',
    href: '/tools/ai-app-readiness-check/',
    sponsored: false,
    matchTags: ['security', 'forensics', 'social engineering', 'scam', 'audit'],
  },
];

function buildAffiliateOffer(
  kind: 'cast-ai' | 'seeed-xiao' | 'amazon-yubikey' | 'amazon-ble' | 'onepassword' | 'hetzner',
  cfg: typeof AFFILIATE_CONFIG = AFFILIATE_CONFIG,
): PartnerOffer | null {
  if (kind === 'cast-ai' && cfg.castAiUrl) {
    return {
      id: 'cast-ai',
      name: 'CAST AI Automated EKS Optimization',
      tagline: 'Automated Kubernetes rightsizing, Spot orchestration, and real-time AWS/EKS cost telemetry.',
      cta: 'Check cluster savings',
      href: cfg.castAiUrl,
      sponsored: true,
      matchTags: ['aws', 'eks', 'kubernetes', 'karpenter', 'cost', 'finops'],
    };
  }
  if (kind === 'seeed-xiao' && cfg.seeedUrl) {
    return {
      id: 'seeed-xiao',
      name: 'Seeed Studio XIAO nRF52840',
      tagline: 'Ultra-compact nRF52840 BLE 5 controller used in ZMK wireless split keyboards with ultra-low deep sleep.',
      cta: 'Shop Seeed Studio',
      href: cfg.seeedUrl,
      sponsored: true,
      matchTags: ['zmk', 'ble', 'bluetooth', 'embedded', 'split', 'hardware'],
    };
  }
  if (kind === 'amazon-yubikey' && cfg.amazonTag) {
    return {
      id: 'amazon-yubikey',
      name: 'YubiKey 5C NFC Hardware Security Key',
      tagline: 'Phishing-resistant FIDO2/WebAuthn hardware MFA to protect GitHub, AWS root, and SSH signing keys.',
      cta: 'View on Amazon',
      href: `https://www.amazon.com/s?k=YubiKey+5C+NFC&tag=${encodeURIComponent(cfg.amazonTag)}`,
      sponsored: true,
      matchTags: ['security', 'forensics', 'social engineering', 'scam'],
    };
  }
  if (kind === 'amazon-ble' && cfg.amazonTag) {
    return {
      id: 'amazon-ble',
      name: 'TP-Link UB500 & Split-KB Hardware Kit',
      tagline: 'Linux-compatible Realtek RTL8761BU Bluetooth 5 dongle and desk hardware tested in the ZMK BLE guide.',
      cta: 'View on Amazon',
      href: `https://www.amazon.com/s?k=TP-Link+UB500+Bluetooth+5+USB&tag=${encodeURIComponent(cfg.amazonTag)}`,
      sponsored: true,
      matchTags: ['zmk', 'ble', 'bluetooth', 'keyboard', 'split', 'hardware'],
    };
  }
  if (kind === 'onepassword' && cfg.onePasswordUrl) {
    return {
      id: 'onepassword',
      name: '1Password for Developers & Teams',
      tagline: 'Hardware-backed SSH agent, CLI secrets injection, and phishing-resistant passkeys for engineering teams.',
      cta: 'Try 1Password',
      href: cfg.onePasswordUrl,
      sponsored: true,
      matchTags: ['security', 'forensics', 'social engineering', 'devops', 'ai'],
    };
  }
  if (kind === 'hetzner' && cfg.hetznerUrl) {
    return {
      id: 'hetzner',
      name: 'Hetzner Cloud — High-Value Bare Metal & VPS',
      tagline: 'Low-cost EU/US NVMe servers for self-hosting Chatter, Rust QUIC services, and side projects.',
      cta: 'Claim cloud credit',
      href: cfg.hetznerUrl,
      sponsored: true,
      matchTags: ['chatter', 'rust', 'quic', 'self-host', 'linux'],
    };
  }
  return null;
}

export function pickBlogPartners(
  tags: string[],
  cfg: typeof AFFILIATE_CONFIG = AFFILIATE_CONFIG,
): [PartnerOffer, PartnerOffer] {
  const lower = tags.map((t) => t.toLowerCase());
  const hasAny = (keys: string[]) => keys.some((k) => lower.some((t) => t.includes(k)));

  const [keychron, audit, sponsor, kayberPro, chatterTeams, eksCalc, aiSecCheck] = ACTIVE_PARTNERS;

  // 1. Chatter / Signal / encrypted messaging posts
  if (hasAny(['chatter', 'signal', 'messaging', 'slint', 'anonymous inbox'])) {
    return [chatterTeams, buildAffiliateOffer('hetzner', cfg) ?? kayberPro];
  }

  // 2. EKS / AWS / Karpenter / FinOps posts (highest B2B consulting + Cast AI ROI)
  if (hasAny(['eks', 'karpenter', 'finops', 'cost', 'aws', 'kubernetes', 'terraform'])) {
    return [audit, buildAffiliateOffer('cast-ai', cfg) ?? eksCalc];
  }

  // 3. Security / Forensics / Recruitment Scam posts
  if (hasAny(['security', 'forensics', 'social engineering', 'scam', 'hacked'])) {
    return [
      audit,
      buildAffiliateOffer('onepassword', cfg) ?? buildAffiliateOffer('amazon-yubikey', cfg) ?? aiSecCheck,
    ];
  }

  // 4. Split Keyboards / ZMK / BLE / Hardware posts
  if (hasAny(['zmk', 'ble', 'bluetooth', 'split', 'keyboard', 'embedded', 'hardware'])) {
    return [
      keychron,
      buildAffiliateOffer('seeed-xiao', cfg) ?? buildAffiliateOffer('amazon-ble', cfg) ?? kayberPro,
    ];
  }

  // 5. Rust / QUIC / Arcade / Benchmarks posts
  if (hasAny(['rust', 'kayber', 'webgl', 'quic', 'benchmark', 'arcade', 'tetris', 'gaming'])) {
    return [kayberPro, buildAffiliateOffer('hetzner', cfg) ?? keychron];
  }

  return [audit, sponsor];
}

export function pickToolPartners(
  tool: 'eks' | 'security' | 'keyboard' | 'rust',
  cfg: typeof AFFILIATE_CONFIG = AFFILIATE_CONFIG,
): PartnerOffer[] {
  const [keychron, audit, sponsor, kayberPro] = ACTIVE_PARTNERS;
  if (tool === 'eks') {
    return [audit, buildAffiliateOffer('cast-ai', cfg) ?? sponsor];
  }
  if (tool === 'security') {
    return [
      audit,
      buildAffiliateOffer('onepassword', cfg) ?? buildAffiliateOffer('amazon-yubikey', cfg) ?? sponsor,
    ];
  }
  if (tool === 'keyboard') {
    return [keychron, buildAffiliateOffer('amazon-ble', cfg) ?? kayberPro];
  }
  return [kayberPro, buildAffiliateOffer('hetzner', cfg) ?? sponsor];
}
