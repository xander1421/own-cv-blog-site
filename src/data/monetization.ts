// Centralized monetization, live Dodo Payments checkout, ad network, and verified partner configuration.
// Add approved affiliate referral URLs or AdSense/EthicalAds/Carbon IDs here once approved —
// zero template edits needed across blog posts, benchmarks, or arcade pages.

export const ADSENSE_CLIENT = 'ca-pub-9277515697591580';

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

// Active verified partner / live checkout / high-ticket consulting offers (zero fake placeholder refs)
export const ACTIVE_PARTNERS: PartnerOffer[] = [
  {
    id: 'keychron',
    name: 'Keychron Mechanical Keyboards',
    tagline: 'Low-latency QMK/VIA keyboards built for Rust, Vim, and 100k typing races on Kayber.',
    cta: 'Shop Keychron',
    href: 'https://www.keychron.com/?ref=kayber',
    sponsored: true,
    matchTags: ['rust', 'kayber', 'typing', 'keyboard', 'zmk', 'ble', 'split', 'embedded', 'hardware', 'linux', 'wayland', 'gaming', 'webgl', 'performance'],
  },
  {
    id: 'consulting-audit',
    name: 'AWS / EKS Cost & AI Security Audit',
    tagline: 'Cut cloud waste 20–40% or harden AI-built production systems in 1–2 weeks with full team handover.',
    cta: 'Book free 30-min call',
    href: 'https://cal.eu/alexpruteanu',
    sponsored: false,
    matchTags: ['aws', 'eks', 'kubernetes', 'terraform', 'devops', 'cloud', 'security', 'ci/cd', 'ai', 'cost'],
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
];

export function pickBlogPartners(tags: string[]): [PartnerOffer, PartnerOffer] {
  const lower = tags.map((t) => t.toLowerCase());
  const matches = (p: PartnerOffer) => p.matchTags.some((mt) => lower.some((t) => t.includes(mt)));

  const keychron = ACTIVE_PARTNERS[0];
  const audit = ACTIVE_PARTNERS[1];
  const sponsor = ACTIVE_PARTNERS[2];
  const kayberPro = ACTIVE_PARTNERS[3];

  if (matches(audit)) {
    return [audit, sponsor];
  }
  if (matches(kayberPro)) {
    return [kayberPro, keychron];
  }
  return [keychron, sponsor];
}
