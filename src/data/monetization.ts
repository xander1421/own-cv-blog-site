// Centralized monetization, ad network, and verified partner configuration.
// Add approved affiliate referral URLs or AdSense/EthicalAds/Carbon IDs here once approved —
// zero template edits needed across blog posts, benchmarks, or arcade pages.

export const ADSENSE_CLIENT = 'ca-pub-9277515697591580';

// Optional manual AdSense slot IDs (leave empty to rely on Google Auto Ads without empty boxes)
export const ADSENSE_SLOTS = {
  blogBottom: '',
  benchmarksBottom: '',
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

// Active verified partner / direct offers (ONLY real active links — never fake placeholder refs)
export const ACTIVE_PARTNERS: PartnerOffer[] = [
  {
    id: 'keychron',
    name: 'Keychron Mechanical Keyboards',
    tagline: 'Low-latency QMK/VIA keyboards built for Rust, Vim, and 100k typing races on Kayber.',
    cta: 'Shop Keychron',
    href: 'https://www.keychron.com/?ref=kayber',
    sponsored: true,
    matchTags: ['rust', 'kayber', 'typing', 'keyboard', 'linux', 'wayland', 'gaming', 'webgl', 'performance'],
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
];

export function pickBlogPartners(tags: string[]): [PartnerOffer, PartnerOffer] {
  const lower = tags.map((t) => t.toLowerCase());
  const matches = (p: PartnerOffer) => p.matchTags.some((mt) => lower.some((t) => t.includes(mt)));

  const keychron = ACTIVE_PARTNERS[0];
  const audit = ACTIVE_PARTNERS[1];
  const sponsor = ACTIVE_PARTNERS[2];

  if (matches(keychron) && !matches(audit)) {
    return [keychron, sponsor];
  }
  if (matches(audit)) {
    return [audit, sponsor];
  }
  return [keychron, sponsor];
}
