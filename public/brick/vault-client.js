// Shared Points, Chests, Live Mega Skin Sync, and Post-Quantum FIPS 204 ML-DSA-65 + Ed25519
// NFT Verifier for Tetris 3D, Racing 3D, Snake 3D, Bowling 3D, Kayber 3D, and /vault.

const GUEST_STORAGE_KEY = 'kayber_vault_guest_v1';
const EQUIP_CACHE_KEY = 'kayber_equipped_skin_v1';
const VAULT_DOMAIN_PREFIX = 'kayber-vault-nft-v1\n';

export const MEGA_SKINS = [
  {
    id: 1,
    slug: 'cryo-glacier',
    name: 'Glacier Titanium',
    rarity: 'Rare',
    price: 150,
    maxSupply: 0,
    finish: 'Brushed Arctic Titanium',
    tagline: 'Anisotropic brushed arctic titanium with frosted ice-crystal chamfers.',
    palette: ['#09131c', '#142738', '#38bdf8', '#a5f3fc', '#ecfeff'],
    accent: '#38bdf8',
    secondary: '#a5f3fc',
  },
  {
    id: 2,
    slug: 'emerald-matrix',
    name: 'Forged Carbon',
    rarity: 'Rare',
    price: 200,
    maxSupply: 0,
    finish: '2x2 Woven Twill Carbon & Emerald',
    tagline: '2x2 diagonal twill carbon fiber paired with CNC emerald-anodized bevels.',
    palette: ['#07120d', '#0e2219', '#10b981', '#6ee7b7', '#ecfdf5'],
    accent: '#10b981',
    secondary: '#6ee7b7',
  },
  {
    id: 3,
    slug: 'synth-chrome',
    name: 'Liquid Chrome',
    rarity: 'Epic',
    price: 400,
    maxSupply: 2500,
    finish: 'Mirror PVD Mercury Titanium',
    tagline: 'Mirror-lapped PVD mercury titanium reflecting a rose-cyan studio horizon.',
    palette: ['#12091c', '#241136', '#f43f8e', '#22d3ee', '#fdf4ff'],
    accent: '#f43f8e',
    secondary: '#22d3ee',
  },
  {
    id: 4,
    slug: 'damascus-titanium',
    name: 'Blued Damasteel',
    rarity: 'Epic',
    price: 450,
    maxSupply: 2500,
    finish: 'Acid-Etched Swedish Damasteel',
    tagline: 'Acid-etched Swedish Damasteel billet framed with 18K champagne-gold chamfers.',
    palette: ['#0f101d', '#1c1f36', '#d4a24c', '#818cf8', '#eef2ff'],
    accent: '#d4a24c',
    secondary: '#818cf8',
  },
  {
    id: 5,
    slug: 'obsidian-magma',
    name: 'Volcanic Basalt',
    rarity: 'Legendary',
    price: 800,
    maxSupply: 500,
    finish: 'Carved Basalt & Molten Fissures',
    tagline: 'Porous matte volcanic basalt carved with recessed incandescent magma fissures.',
    palette: ['#120908', '#24120e', '#ff4d1c', '#ffb020', '#fff5eb'],
    accent: '#ff4d1c',
    secondary: '#ffb020',
  },
  {
    id: 6,
    slug: 'solar-gold',
    name: '24K Bullion',
    rarity: 'Legendary',
    price: 900,
    maxSupply: 500,
    finish: 'Watch-Grade Brushed 24K Gold',
    tagline: 'Satin-brushed 24K solid gold chassis set against deep matte obsidian.',
    palette: ['#141006', '#29200c', '#fbbf24', '#fef08a', '#fffbeb'],
    accent: '#fbbf24',
    secondary: '#fef08a',
  },
  {
    id: 7,
    slug: 'prismatic-holo',
    name: 'Prismatic Titanium',
    rarity: 'Mythic',
    price: 1400,
    maxSupply: 100,
    finish: 'Thin-Film Optical PVD Titanium',
    tagline: 'Mirror optical titanium with physically-modeled thin-film spectral dispersion.',
    palette: ['#0d0d17', '#1a182e', '#e879f9', '#38bdf8', '#ffffff'],
    accent: '#e879f9',
    secondary: '#38bdf8',
  },
  {
    id: 8,
    slug: 'event-horizon',
    name: 'Event Horizon',
    rarity: 'Mythic',
    price: 1600,
    maxSupply: 100,
    source: 'chest',
    finish: 'Vantablack & Doppler Photon Rim',
    tagline: 'Ultra-absorptive Vantablack titanium edged by amber-to-teal Doppler fire.',
    palette: ['#06070a', '#10131a', '#ffaa5c', '#72bec0', '#fff4de'],
    accent: '#ffaa5c',
    secondary: '#72bec0',
  },
  {
    id: 9,
    slug: 'crystal-glass',
    name: 'Optical Crystal',
    rarity: 'Mastery',
    price: 0,
    maxSupply: 0,
    source: 'achievements',
    finish: 'Refractive Optical Borosilicate',
    unlockHint: 'Complete any 3 arcade milestones to unlock free across all games.',
    tagline: 'Refractive borosilicate optical glass with RGB dispersion and twin softbox reflections.',
    palette: ['#0b131b', '#182838', '#bae6fd', '#f0f9ff', '#ffffff'],
    accent: '#bae6fd',
    secondary: '#f0f9ff',
  },
  {
    id: 10,
    slug: 'genesis-patron',
    name: 'Imperial Platinum',
    rarity: 'Edition 1/1',
    price: 0,
    maxSupply: 1,
    source: 'first_subscription',
    finish: '950 Imperial Platinum & 24K Gold',
    unlockHint: 'Minted once in history to the first Kayber Pro subscriber.',
    tagline: 'One-of-one mirror-lapped 950 imperial platinum framed with 24K crown-gold bevels.',
    palette: ['#101116', '#232530', '#fde047', '#f8fafc', '#ffffff'],
    accent: '#fde047',
    secondary: '#f8fafc',
  },
  {
    id: 11,
    slug: 'eternal-founder',
    name: 'Astral Sapphire',
    rarity: 'Founder',
    price: 0,
    maxSupply: 0,
    source: 'lifetime_license',
    finish: 'Midnight Sapphire & Aventurine Gold',
    unlockHint: 'Included automatically with the $39 Lifetime Supporter license.',
    tagline: 'Forged midnight-sapphire titanium inlaid with 24K aventurine gold starlight glints.',
    palette: ['#090b16', '#151a33', '#60a5fa', '#fbbf24', '#f8fafc'],
    accent: '#60a5fa',
    secondary: '#fbbf24',
  },
];

export const ACHIEVEMENTS = [
  {
    id: 'first_run',
    name: 'First Run',
    description: 'Complete your first game in Tetris 3D, Racing 3D, Snake 3D, Bowling 3D, or Kayber 3D.',
    rewardPoints: 50,
    icon: 'bolt',
  },
  {
    id: 'arcade_10k',
    name: '10K High Roller',
    description: 'Score 10,000+ in a single Tetris 3D, Racing 3D, or Snake 3D run.',
    rewardPoints: 100,
    icon: 'trophy',
  },
  {
    id: 'bowling_pro',
    name: 'Alley Striker',
    description: 'Score 150+ or bowl 3+ strikes in a full 10-frame Bowling 3D game.',
    rewardPoints: 100,
    icon: 'bowling',
  },
  {
    id: 'kayber_60',
    name: 'Velocity Typist',
    description: 'Finish a Kayber 3D typing lesson at 60+ WPM with 92%+ accuracy.',
    rewardPoints: 100,
    icon: 'keyboard',
  },
  {
    id: 'multi_3',
    name: 'Triple Threat',
    description: 'Finish runs across 3 different games on the site.',
    rewardPoints: 120,
    icon: 'layers',
  },
  {
    id: 'chest_3',
    name: 'Finish Collector',
    description: 'Unlock 3 hardware finishes with arcade points.',
    rewardPoints: 150,
    icon: 'crate',
  },
];

export const GLASS_UNLOCK_THRESHOLD = 3;
const ACHIEVEMENT_BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

export const SKIN_BY_SLUG = new Map(MEGA_SKINS.map((s) => [s.slug, s]));
export const SKIN_BY_ID = new Map(MEGA_SKINS.map((s) => [s.id, s]));

export const CHEST_TIERS = [
  {
    id: 'bronze',
    name: 'Bronze Crate',
    cost: 150,
    tagline: 'Fast starter drop — 1 to 2 games to unlock.',
    weights: { Rare: 700, Epic: 250, Legendary: 45, Mythic: 5 },
  },
  {
    id: 'quantum',
    name: 'Quantum Vault',
    cost: 500,
    tagline: 'High Epic & Legendary odds with 4% Mythic pull.',
    weights: { Rare: 250, Epic: 500, Legendary: 210, Mythic: 40 },
  },
  {
    id: 'singularity',
    name: 'Singularity Chest',
    cost: 1500,
    tagline: 'Zero Rares — guaranteed Epic+ and massive 20% Mythic pull.',
    weights: { Rare: 0, Epic: 250, Legendary: 550, Mythic: 200 },
  },
];

const CHEST_BY_ID = new Map(CHEST_TIERS.map((c) => [c.id, c]));

export function computePointsForRun(game, score, metric) {
  const s = Math.max(0, Math.floor(Number(score) || 0));
  const m = Math.max(0, Math.floor(Number(metric) || 0));
  switch (game) {
    case 'tetris':
      return s <= 0 && m <= 0 ? 0 : Math.min(400, Math.max(15, Math.floor(s / 80) + m * 8));
    case 'racing':
      return s <= 0 && m <= 0 ? 0 : Math.min(400, Math.max(15, Math.floor(s / 90) + m * 6));
    case 'snake':
      return s <= 0 && m <= 0 ? 0 : Math.min(400, Math.max(15, Math.floor(s / 60) + m * 7));
    case 'bowling':
      return s <= 0 ? 0 : Math.min(450, Math.max(25, Math.min(300, s) + Math.min(12, m) * 18));
    case 'kayber': {
      const wpm = Math.min(300, s);
      const acc = Math.min(100, m) / 100;
      return wpm < 5 || acc < 0.3 ? 0 : Math.min(250, Math.max(15, Math.round(wpm * acc * 1.4)));
    }
    default:
      return 0;
  }
}

const isOfficialOrigin =
  typeof location !== 'undefined' &&
  location.origin === 'https://www.alexpruteanu.cloud';

function loadGuestStore() {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        points: Math.max(0, Math.floor(Number(parsed.points) || 0)),
        lifetimePoints: Math.max(0, Math.floor(Number(parsed.lifetimePoints) || 0)),
        equippedSkin: typeof parsed.equippedSkin === 'string' ? parsed.equippedSkin : 'default',
        chestsOpened: Math.max(0, Math.floor(Number(parsed.chestsOpened) || 0)),
        awardedIds: Array.isArray(parsed.awardedIds) ? parsed.awardedIds.slice(-120) : [],
        gamesPlayed: Array.isArray(parsed.gamesPlayed) ? parsed.gamesPlayed : [],
        unlockedAchievements:
          parsed.unlockedAchievements && typeof parsed.unlockedAchievements === 'object'
            ? parsed.unlockedAchievements
            : {},
        nfts: Array.isArray(parsed.nfts) ? parsed.nfts : [],
      };
    }
  } catch {}
  return {
    points: 0,
    lifetimePoints: 0,
    equippedSkin: 'default',
    chestsOpened: 0,
    awardedIds: [],
    gamesPlayed: [],
    unlockedAchievements: {},
    nfts: [],
  };
}

function saveGuestStore(g) {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(g));
    localStorage.setItem(
      EQUIP_CACHE_KEY,
      JSON.stringify({
        slug: g.equippedSkin || 'default',
        id: SKIN_BY_SLUG.get(g.equippedSkin)?.id || 0,
        ts: Date.now(),
      }),
    );
  } catch {}
}

export function getCachedEquippedSkin() {
  try {
    const raw = localStorage.getItem(EQUIP_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { slug: parsed.slug || 'default', id: Number(parsed.id) || 0 };
    }
  } catch {}
  const g = loadGuestStore();
  return { slug: g.equippedSkin || 'default', id: SKIN_BY_SLUG.get(g.equippedSkin)?.id || 0 };
}

function setCachedEquippedSkin(slug) {
  try {
    localStorage.setItem(
      EQUIP_CACHE_KEY,
      JSON.stringify({
        slug: slug || 'default',
        id: SKIN_BY_SLUG.get(slug)?.id || 0,
        ts: Date.now(),
      }),
    );
  } catch {}
}

let currentState = null;
const listeners = new Set();

function emit() {
  for (const fn of listeners) {
    try {
      fn(currentState);
    } catch {}
  }
}

export function onVaultChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getVaultState() {
  return currentState;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === EQUIP_CACHE_KEY || e.key === GUEST_STORAGE_KEY) {
      if (currentState && !currentState.account) {
        currentState = buildGuestState(currentState.skins);
        emit();
      } else if (currentState && e.key === EQUIP_CACHE_KEY) {
        const cached = getCachedEquippedSkin();
        currentState = {
          ...currentState,
          equippedSkin: cached.slug,
          equippedSkinId: cached.id,
        };
        emit();
      }
    }
  });
}

function mergeCatalogSkins(serverSkins) {
  const bySlug = new Map(Array.isArray(serverSkins) ? serverSkins.map((s) => [s.slug, s]) : []);
  return MEGA_SKINS.map((local) => {
    const srv = bySlug.get(local.slug);
    return {
      ...local,
      minted: srv?.minted || 0,
      maxSupply: local.maxSupply,
    };
  });
}

function buildGuestState(serverSkins, extra = {}) {
  const g = loadGuestStore();
  const skins = mergeCatalogSkins(serverSkins);
  return {
    account: null,
    mode: 'guest',
    points: g.points,
    lifetimePoints: g.lifetimePoints,
    equippedSkin: g.equippedSkin || 'default',
    equippedSkinId: SKIN_BY_SLUG.get(g.equippedSkin)?.id || 0,
    chestsOpened: g.chestsOpened,
    unlockedAchievements: g.unlockedAchievements || {},
    achievementsCatalog: ACHIEVEMENTS,
    glassThreshold: GLASS_UNLOCK_THRESHOLD,
    genesisPatronHolder: extra.genesisPatronHolder ?? currentState?.genesisPatronHolder ?? null,
    nfts: g.nfts,
    skins,
    chests: CHEST_TIERS,
  };
}

async function apiPost(path, body = {}) {
  const res = await fetch('/kayber/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export async function initVault() {
  if (isOfficialOrigin) {
    try {
      const { ok, data } = await apiPost('vault/state', {});
      if (ok && data?.account?.uid) {
        // Merge any saved guest points & achievements seamlessly on first sign-in!
        const g = loadGuestStore();
        const guestAchIds = Object.keys(g.unlockedAchievements || {});
        if ((g.points > 0 || guestAchIds.length > 0) && !data.guestMerged) {
          const merged = await apiPost('vault/merge-guest', {
            guestPoints: g.points,
            guestAchievements: guestAchIds,
          });
          if (merged.ok && (merged.data?.merged > 0 || merged.data?.rewardNft)) {
            data.points = merged.data.points;
            data.lifetimePoints = merged.data.lifetimePoints;
            data.guestMerged = true;
            if (merged.data.rewardNft) {
              data.nfts = [merged.data.rewardNft, ...(data.nfts || [])];
            }
            for (const a of merged.data.unlockedNow || []) {
              data.unlockedAchievements = { ...(data.unlockedAchievements || {}), [a.id]: a.unlocked_at };
            }
            g.points = 0;
            saveGuestStore(g);
            showVaultToast({
              title: merged.data.rewardNft
                ? 'Crystal Glass PQ NFT Minted'
                : `+${merged.data.merged.toLocaleString()} guest pts synced to account`,
              sub: 'Synced to your Kayber account',
              points: data.points,
            });
          }
        }
        currentState = {
          account: data.account,
          mode: 'account',
          points: data.points || 0,
          lifetimePoints: data.lifetimePoints || 0,
          equippedSkin: data.equippedSkin || 'default',
          equippedSkinId: data.equippedSkinId || 0,
          chestsOpened: data.chestsOpened || 0,
          guestMerged: Boolean(data.guestMerged),
          unlockedAchievements: data.unlockedAchievements || {},
          achievementsCatalog: Array.isArray(data.achievementsCatalog) ? data.achievementsCatalog : ACHIEVEMENTS,
          glassThreshold: data.glassThreshold || GLASS_UNLOCK_THRESHOLD,
          genesisPatronHolder: data.genesisPatronHolder || null,
          nfts: Array.isArray(data.nfts) ? data.nfts : [],
          skins: mergeCatalogSkins(data.skins),
          chests: Array.isArray(data.chests) ? data.chests : CHEST_TIERS,
        };
        setCachedEquippedSkin(currentState.equippedSkin);
        emit();
        return currentState;
      }
      // Signed out on official origin — use live global minted counts + guest local vault
      currentState = buildGuestState(data?.skins, { genesisPatronHolder: data?.genesisPatronHolder });
      emit();
      return currentState;
    } catch {}
  }

  // Local dev / preview fallback — still try fetching live public catalog for genesis holder status
  try {
    const cat = await fetch('https://www.alexpruteanu.cloud/kayber/api/vault/catalog').then((r) =>
      r.ok ? r.json() : null,
    );
    currentState = buildGuestState(cat?.skins, { genesisPatronHolder: cat?.genesisPatronHolder });
  } catch {
    currentState = buildGuestState(null);
  }
  emit();
  return currentState;
}

function grantGuestAchievements(g, candidates) {
  const unlockedNow = [];
  let bonus = 0;
  for (const id of candidates) {
    const spec = ACHIEVEMENT_BY_ID.get(id);
    if (!spec || g.unlockedAchievements[id]) continue;
    g.unlockedAchievements[id] = Date.now();
    g.points += spec.rewardPoints;
    g.lifetimePoints += spec.rewardPoints;
    bonus += spec.rewardPoints;
    unlockedNow.push(spec);
  }
  let rewardNft = null;
  if (
    Object.keys(g.unlockedAchievements).length >= GLASS_UNLOCK_THRESHOLD &&
    !g.nfts.some((n) => n.skin_slug === 'crystal-glass')
  ) {
    const skin = SKIN_BY_SLUG.get('crystal-glass');
    rewardNft = {
      token_id: `LOCAL-GLASS-${Date.now().toString(16).slice(-4)}`,
      skin_slug: 'crystal-glass',
      skin_id: skin.id,
      edition: 1,
      max_supply: 0,
      rarity: skin.rarity,
      chest_tier: 'First 3 Achievements Reward',
      owner_handle: 'Guest (Local Browser)',
      minted_at: Date.now(),
      localGuest: true,
      payload_sha256: '',
      signature_b64: '',
      pq_sig_b64: '',
      claimed_wallet: '',
      metadata: { name: 'Crystal Glass (First 3 Achievements)', description: skin.tagline },
    };
    g.nfts.unshift(rewardNft);
  }
  return { unlockedNow, bonus, rewardNft };
}

export async function awardPoints({ game, runId, score, metric, label = '' }) {
  if (!currentState) await initVault();
  const est = computePointsForRun(game, score, metric);
  if (est <= 0) return { awarded: 0, points: currentState?.points || 0 };

  if (currentState?.mode === 'account' && isOfficialOrigin) {
    try {
      const { ok, data } = await apiPost('vault/award', { game, runId, score, metric });
      if (ok && data?.ok) {
        const nextAch = { ...(currentState.unlockedAchievements || {}) };
        for (const a of data.unlockedNow || []) nextAch[a.id] = a.unlocked_at;
        const nextNfts = data.rewardNft ? [data.rewardNft, ...(currentState.nfts || [])] : currentState.nfts;
        currentState = {
          ...currentState,
          points: data.points ?? currentState.points,
          lifetimePoints: data.lifetimePoints ?? currentState.lifetimePoints,
          unlockedAchievements: nextAch,
          nfts: nextNfts,
        };
        emit();
        if (data.rewardNft) {
          showVaultToast({
            title: 'Crystal Glass Mega Skin Unlocked',
            sub: `3 achievements complete · PQ NFT minted · ${currentState.points.toLocaleString()} pts`,
            points: currentState.points,
          });
        } else if (data.awarded > 0 || (data.achievementBonus || 0) > 0) {
          const totalGain = (data.awarded || 0) + (data.achievementBonus || 0);
          const achNote = data.unlockedNow?.length ? ` · ${data.unlockedNow[0].name}` : '';
          showVaultToast({
            title: `+${totalGain} pts saved${achNote}`,
            sub: label ? `${label} · ${currentState.points.toLocaleString()} pts in Vault` : `${currentState.points.toLocaleString()} pts in Vault`,
            points: currentState.points,
          });
        }
        return data;
      }
    } catch {}
  }

  // Guest vault save in localStorage + local achievement evaluation
  const g = loadGuestStore();
  const key = `${game}:${runId}`;
  if (g.awardedIds.includes(key)) {
    return { ok: true, awarded: 0, duplicate: true, points: g.points };
  }
  g.awardedIds.push(key);
  if (g.awardedIds.length > 120) g.awardedIds = g.awardedIds.slice(-120);
  if (!g.gamesPlayed.includes(game)) g.gamesPlayed.push(game);
  g.points += est;
  g.lifetimePoints += est;

  const candidates = ['first_run'];
  const s = Math.floor(Number(score) || 0);
  const m = Math.floor(Number(metric) || 0);
  if ((game === 'tetris' || game === 'racing' || game === 'snake') && s >= 10000) candidates.push('arcade_10k');
  if (game === 'bowling' && (s >= 150 || m >= 3)) candidates.push('bowling_pro');
  if (game === 'kayber' && s >= 60 && m >= 92) candidates.push('kayber_60');
  if (g.gamesPlayed.length >= 3) candidates.push('multi_3');

  const { unlockedNow, bonus, rewardNft } = grantGuestAchievements(g, candidates);
  saveGuestStore(g);
  currentState = buildGuestState(currentState?.skins);
  emit();
  if (rewardNft) {
    showVaultToast({
      title: 'Crystal Glass Mega Skin Unlocked',
      sub: `First 3 achievements complete · Equip live across all 5 games`,
      points: g.points,
    });
  } else {
    const achNote = unlockedNow.length ? ` · ${unlockedNow[0].name}` : '';
    showVaultToast({
      title: `+${est + bonus} pts saved${achNote}`,
      sub: label ? `${label} · ${g.points.toLocaleString()} pts total` : `${g.points.toLocaleString()} pts total`,
      points: g.points,
    });
  }
  return { ok: true, awarded: est, achievementBonus: bonus, unlockedNow, rewardNft, points: g.points, lifetimePoints: g.lifetimePoints };
}

function rollGuestSkin(chestId) {
  const chest = CHEST_BY_ID.get(chestId);
  if (!chest) throw new Error('Unknown chest');
  const buf = new Uint32Array(2);
  crypto.getRandomValues(buf);
  let pick = buf[0] % 1000;
  let rarity = 'Rare';
  for (const [r, w] of Object.entries(chest.weights)) {
    if (pick < w) {
      rarity = r;
      break;
    }
    pick -= w;
  }
  // Only chest-pool skins (ids 1..8) roll from chests
  const pool = MEGA_SKINS.filter((s) => (!s.source || s.source === 'chest') && s.rarity === rarity);
  return pool[buf[1] % pool.length];
}

export async function openChest(chestId) {
  if (!currentState) await initVault();
  const chest = CHEST_BY_ID.get(chestId);
  if (!chest) return { ok: false, error: 'Unknown chest tier' };

  if (currentState.mode === 'account' && isOfficialOrigin) {
    const { ok, data } = await apiPost('vault/open-chest', { chest: chestId });
    if (!ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Could not open chest' };
    }
    const nextSkins = (currentState.skins || []).map((s) =>
      s.slug === data.nft.skin_slug ? { ...s, minted: Math.max(s.minted || 0, data.nft.edition) } : s,
    );
    const nextNfts = [data.nft, ...(currentState.nfts || [])];
    if (data.rewardNft) nextNfts.unshift(data.rewardNft);
    const nextAch = { ...(currentState.unlockedAchievements || {}) };
    for (const a of data.unlockedNow || []) nextAch[a.id] = a.unlocked_at;
    currentState = {
      ...currentState,
      points: data.points,
      lifetimePoints: data.lifetimePoints,
      chestsOpened: data.chestsOpened,
      equippedSkin: data.equippedSkin,
      equippedSkinId: SKIN_BY_SLUG.get(data.equippedSkin)?.id || 0,
      unlockedAchievements: nextAch,
      nfts: nextNfts,
      skins: nextSkins,
    };
    emit();
    return data;
  }

  // Guest chest open (honest local preview NFT — sign in to mint PQ-signed global serial!)
  const g = loadGuestStore();
  if (g.points < chest.cost) {
    return { ok: false, error: `Need ${chest.cost} pts (you have ${g.points})` };
  }
  const skin = rollGuestSkin(chestId);
  const ownedBefore = g.nfts.some((n) => n.skin_slug === skin.slug);
  const bonusPoints = ownedBefore ? Math.round(chest.cost * 0.25) : 0;
  g.points = g.points - chest.cost + bonusPoints;
  g.chestsOpened += 1;
  const rnd = new Uint8Array(3);
  crypto.getRandomValues(rnd);
  const suffix = Array.from(rnd, (b) => b.toString(16).padStart(2, '0')).join('');
  const localNft = {
    token_id: `LOCAL-${String(g.chestsOpened).padStart(4, '0')}-${suffix}`,
    skin_slug: skin.slug,
    skin_id: skin.id,
    edition: g.chestsOpened,
    max_supply: skin.maxSupply,
    rarity: skin.rarity,
    chest_tier: chestId,
    owner_handle: 'Guest (Local Browser)',
    minted_at: Date.now(),
    localGuest: true,
    payload_sha256: '',
    signature_b64: '',
    pq_sig_b64: '',
    claimed_wallet: '',
    metadata: {
      name: `${skin.name} (Local Guest Preview)`,
      description: skin.tagline,
    },
  };
  g.nfts.unshift(localNft);
  const achRes = g.chestsOpened >= 3 ? grantGuestAchievements(g, ['chest_3']) : { unlockedNow: [], bonus: 0, rewardNft: null };
  saveGuestStore(g);
  currentState = buildGuestState(currentState?.skins);
  emit();
  return {
    ok: true,
    localGuest: true,
    duplicate: ownedBefore,
    bonusPoints,
    achievementBonus: achRes.bonus,
    unlockedNow: achRes.unlockedNow,
    rewardNft: achRes.rewardNft,
    points: g.points,
    lifetimePoints: g.lifetimePoints,
    chestsOpened: g.chestsOpened,
    equippedSkin: g.equippedSkin,
    nft: localNft,
  };
}

export async function unlockSkin(skinSlug) {
  if (!currentState) await initVault();
  const skin = SKIN_BY_SLUG.get(skinSlug);
  if (!skin || (skin.source && skin.source !== 'chest') || !(skin.price > 0)) {
    return { ok: false, error: 'This finish cannot be unlocked directly with points.' };
  }

  if (currentState.mode === 'account' && isOfficialOrigin) {
    const { ok, data } = await apiPost('vault/unlock', { skin: skin.slug });
    if (!ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Could not unlock finish' };
    }
    const nextSkins = (currentState.skins || []).map((s) =>
      s.slug === data.nft.skin_slug ? { ...s, minted: Math.max(s.minted || 0, data.nft.edition) } : s,
    );
    const nextNfts = [data.nft, ...(currentState.nfts || [])];
    if (data.rewardNft) nextNfts.unshift(data.rewardNft);
    const nextAch = { ...(currentState.unlockedAchievements || {}) };
    for (const a of data.unlockedNow || []) nextAch[a.id] = a.unlocked_at;
    currentState = {
      ...currentState,
      points: data.points,
      lifetimePoints: data.lifetimePoints,
      chestsOpened: data.chestsOpened,
      equippedSkin: data.equippedSkin || skin.slug,
      equippedSkinId: data.equippedSkinId || skin.id,
      unlockedAchievements: nextAch,
      nfts: nextNfts,
      skins: nextSkins,
    };
    setCachedEquippedSkin(currentState.equippedSkin);
    emit();
    return data;
  }

  const g = loadGuestStore();
  if (g.nfts.some((n) => n.skin_slug === skin.slug)) {
    return { ok: false, error: 'You already own this finish' };
  }
  if (g.points < skin.price) {
    return { ok: false, error: `Need ${skin.price} pts (you have ${g.points})` };
  }
  g.points -= skin.price;
  g.chestsOpened += 1;
  g.equippedSkin = skin.slug;
  const rnd = new Uint8Array(3);
  crypto.getRandomValues(rnd);
  const suffix = Array.from(rnd, (b) => b.toString(16).padStart(2, '0')).join('');
  const localNft = {
    token_id: `LOCAL-${String(g.chestsOpened).padStart(4, '0')}-${suffix}`,
    skin_slug: skin.slug,
    skin_id: skin.id,
    edition: g.chestsOpened,
    max_supply: skin.maxSupply,
    rarity: skin.rarity,
    chest_tier: 'direct',
    owner_handle: 'Guest (Local Browser)',
    minted_at: Date.now(),
    localGuest: true,
    payload_sha256: '',
    signature_b64: '',
    pq_sig_b64: '',
    claimed_wallet: '',
    metadata: {
      name: `${skin.name} (Local Browser)`,
      description: skin.tagline,
    },
  };
  g.nfts.unshift(localNft);
  const achRes = g.chestsOpened >= 3 ? grantGuestAchievements(g, ['chest_3']) : { unlockedNow: [], bonus: 0, rewardNft: null };
  saveGuestStore(g);
  currentState = buildGuestState(currentState?.skins);
  emit();
  return {
    ok: true,
    localGuest: true,
    achievementBonus: achRes.bonus,
    unlockedNow: achRes.unlockedNow,
    rewardNft: achRes.rewardNft,
    points: g.points,
    lifetimePoints: g.lifetimePoints,
    chestsOpened: g.chestsOpened,
    equippedSkin: g.equippedSkin,
    equippedSkinId: skin.id,
    nft: localNft,
  };
}

export async function syncPlanPerks() {
  if (!currentState) await initVault();
  if (currentState.mode !== 'account' || !isOfficialOrigin) {
    return { ok: false, error: 'Sign in with your Kayber account first to verify Pro / Lifetime perks.' };
  }
  const { ok, data } = await apiPost('vault/sync-perks', {});
  if (!ok || !data?.ok) return { ok: false, error: data?.error || 'Could not sync perks' };
  if (data.minted?.length) {
    await initVault();
  }
  return data;
}

export async function equipSkin(skinSlug) {
  if (!currentState) await initVault();
  const slug = skinSlug || 'default';

  if (currentState.mode === 'account' && isOfficialOrigin) {
    const { ok, data } = await apiPost('vault/equip', { skin: slug });
    if (!ok || !data?.ok) return { ok: false, error: data?.error || 'Equip failed' };
    currentState = {
      ...currentState,
      equippedSkin: data.equippedSkin,
      equippedSkinId: data.equippedSkinId,
    };
    setCachedEquippedSkin(data.equippedSkin);
    emit();
    return data;
  }

  const g = loadGuestStore();
  if (slug !== 'default' && !g.nfts.some((n) => n.skin_slug === slug)) {
    return { ok: false, error: 'Unlock this finish first' };
  }
  g.equippedSkin = slug;
  saveGuestStore(g);
  currentState = buildGuestState(currentState?.skins);
  emit();
  return { ok: true, equippedSkin: slug, equippedSkinId: SKIN_BY_SLUG.get(slug)?.id || 0 };
}

export async function claimWallet(tokenId, wallet) {
  if (!currentState || currentState.mode !== 'account') {
    return { ok: false, error: 'Sign in to bind a wallet to a signed NFT' };
  }
  const { ok, data } = await apiPost('vault/claim-wallet', { tokenId, wallet });
  if (!ok || !data?.ok) return { ok: false, error: data?.error || 'Could not save wallet' };
  currentState = {
    ...currentState,
    nfts: (currentState.nfts || []).map((n) =>
      n.token_id === tokenId ? { ...n, claimed_wallet: data.claimed_wallet } : n,
    ),
  };
  emit();
  return data;
}

// --- Real Client-Side Post-Quantum FIPS 204 ML-DSA-65 + RFC 8032 Ed25519 Verifier ---
let cachedPubKey = null;
let cachedPqMod = null;

function b64urlDecode(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function hexBytes(bytes) {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function fetchIssuerPublicKey() {
  if (cachedPubKey) return cachedPubKey;
  const url = isOfficialOrigin
    ? '/kayber/api/nft/public-key'
    : 'https://www.alexpruteanu.cloud/kayber/api/nft/public-key';
  const res = await fetch(url);
  if (!res.ok) throw new Error('Issuer public key unavailable');
  cachedPubKey = await res.json();
  return cachedPubKey;
}

export async function verifyNftCertificate(nftOrTokenId) {
  const t0 = performance.now();
  let payloadObj = nftOrTokenId;
  if (typeof nftOrTokenId === 'string') {
    const nftUrl = isOfficialOrigin
      ? `/kayber/api/nft/${encodeURIComponent(nftOrTokenId)}`
      : `https://www.alexpruteanu.cloud/kayber/api/nft/${encodeURIComponent(nftOrTokenId)}`;
    const res = await fetch(nftUrl);
    if (!res.ok) throw new Error('NFT token not found');
    payloadObj = await res.json();
  }
  if (payloadObj?.localGuest) {
    return {
      localGuest: true,
      valid: false,
      shaOk: false,
      edOk: false,
      pqOk: false,
      ms: +(performance.now() - t0).toFixed(2),
    };
  }

  const pub = await fetchIssuerPublicKey();
  if (!cachedPqMod) {
    cachedPqMod = await import('/brick/ml-dsa65.js');
  }

  const canonicalJson = payloadObj.canonical_json || JSON.stringify(payloadObj.metadata);
  const prefix = pub.domain_prefix || VAULT_DOMAIN_PREFIX;
  const msgBytes = new TextEncoder().encode(prefix + canonicalJson);

  const expectedSha = payloadObj.vault?.payload_sha256 || payloadObj.payload_sha256 || '';
  const edSigB64 = payloadObj.vault?.signature_ed25519 || payloadObj.signature_b64 || '';
  const pqSigB64 = payloadObj.vault?.signature_ml_dsa65 || payloadObj.pq_sig_b64 || '';

  const digestHex = hexBytes(await crypto.subtle.digest('SHA-256', msgBytes));
  const shaOk = Boolean(expectedSha) && digestHex === expectedSha;

  const edPubKey = await crypto.subtle.importKey(
    'jwk',
    pub.ed25519.jwk,
    { name: 'Ed25519' },
    false,
    ['verify'],
  );
  const edOk = Boolean(edSigB64)
    ? await crypto.subtle.verify('Ed25519', edPubKey, b64urlDecode(edSigB64), msgBytes)
    : false;

  const pqPubBytes = b64urlDecode(pub.ml_dsa65.raw_b64url);
  const pqOk = Boolean(pqSigB64)
    ? cachedPqMod.ml_dsa65.verify(b64urlDecode(pqSigB64), msgBytes, pqPubBytes)
    : false;

  return {
    localGuest: false,
    valid: shaOk && edOk && pqOk,
    shaOk,
    edOk,
    pqOk,
    pubkeyBytes: pqPubBytes.length,
    pqSigBytes: pqSigB64 ? b64urlDecode(pqSigB64).length : 0,
    ms: +(performance.now() - t0).toFixed(2),
    certificate: payloadObj,
    issuerKey: pub,
  };
}

// --- Shared Top-Bar Finish Pill + Live In-Game Finish Switcher Drawer + Points Toast ---
let activeDrawerOpener = null;

function escHtml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function nextUnlockableSkin(state) {
  const owned = new Set((state?.nfts || []).map((n) => n.skin_slug));
  return MEGA_SKINS.find((s) => s.price > 0 && !owned.has(s.slug)) || null;
}

export function updateVaultPill(el, state) {
  if (!el || !state) return;
  const pts = Number(state.points || 0).toLocaleString('en-US');
  const skin = SKIN_BY_SLUG.get(state.equippedSkin);
  const next = nextUnlockableSkin(state);
  const ready = next && state.points >= next.price ? ' · Ready' : '';
  const suffix = activeDrawerOpener ? ' ▾' : '';
  el.textContent = skin
    ? `${skin.name} · ${pts} pts${suffix}`
    : `Finishes · ${pts} pts${ready}${suffix}`;
  if (skin) {
    el.style.borderColor = skin.accent;
    el.style.color = skin.secondary;
  } else if (ready) {
    el.style.borderColor = 'rgba(114, 190, 192, 0.55)';
    el.style.color = '#d8f3f4';
  } else {
    el.style.borderColor = '';
    el.style.color = '';
  }
}

const DRAWER_CSS = `
  .afs-backdrop {
    position: fixed; inset: 0; z-index: 9990;
    background: rgba(5, 6, 10, 0.64); backdrop-filter: blur(6px);
    opacity: 0; pointer-events: none; transition: opacity 0.18s ease;
  }
  .afs-backdrop.open { opacity: 1; pointer-events: auto; }
  .afs-drawer {
    position: fixed; top: 58px; right: 16px; z-index: 9995;
    width: min(740px, calc(100vw - 24px)); max-height: calc(100vh - 78px);
    display: flex; flex-direction: column;
    border-radius: 16px;
    background: rgba(11, 13, 19, 0.97);
    border: 1px solid rgba(255, 255, 255, 0.14);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.74);
    backdrop-filter: blur(18px);
    color: #eef1f5;
    font-family: "Space Grotesk", system-ui, -apple-system, sans-serif;
    overflow: hidden;
    opacity: 0; transform: translateY(-8px) scale(0.985); pointer-events: none;
    transition: opacity 0.18s ease, transform 0.18s ease;
  }
  .afs-drawer.open { opacity: 1; transform: translateY(0) scale(1); pointer-events: auto; }
  .afs-head {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 14px 18px; border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  .afs-title-wrap { display: flex; flex-direction: column; gap: 2px; }
  .afs-title { font-size: 15px; font-weight: 700; letter-spacing: -0.015em; margin: 0; color: #f6f8fc; }
  .afs-sub { font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 11px; color: #95a0b4; }
  .afs-sub strong { color: #fbbf24; }
  .afs-head-actions { display: flex; align-items: center; gap: 8px; }
  .afs-link {
    font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 11px;
    color: #72bec0; text-decoration: none; padding: 6px 10px; border-radius: 8px;
    border: 1px solid rgba(114, 190, 192, 0.34); background: rgba(114, 190, 192, 0.08);
  }
  .afs-link:hover { background: rgba(114, 190, 192, 0.18); color: #d8ffff; }
  .afs-close {
    width: 30px; height: 30px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.14);
    background: rgba(255,255,255,0.04); color: #cfd6e2; cursor: pointer; font-size: 16px; line-height: 1;
  }
  .afs-close:hover { background: rgba(255,255,255,0.12); color: #fff; }
  .afs-body { padding: 14px 16px 16px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
  .afs-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  @media (max-width: 620px) { .afs-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .afs-card {
    display: flex; flex-direction: column; border-radius: 12px; overflow: hidden;
    background: rgba(18, 21, 30, 0.94); border: 1px solid rgba(255, 255, 255, 0.09);
    transition: border-color 0.15s, transform 0.15s;
  }
  .afs-card:hover { border-color: rgba(255, 255, 255, 0.24); transform: translateY(-1px); }
  .afs-card.is-equipped { border-color: #72bec0; box-shadow: 0 0 0 1px rgba(114, 190, 192, 0.35); }
  .afs-card.is-preview { border-color: #fbbf24; box-shadow: 0 0 0 1px rgba(251, 191, 36, 0.4); }
  .afs-thumb {
    position: relative; aspect-ratio: 16 / 9; background: #07090e; overflow: hidden; cursor: pointer;
  }
  .afs-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .afs-badge {
    position: absolute; top: 7px; right: 7px; padding: 3px 7px; border-radius: 999px;
    font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 9.5px; font-weight: 700;
    letter-spacing: 0.04em; text-transform: uppercase;
    background: rgba(9, 10, 14, 0.86); border: 1px solid rgba(255, 255, 255, 0.18); color: #e2e8f0;
  }
  .afs-badge.eq { border-color: rgba(114, 190, 192, 0.7); color: #9ce4e6; }
  .afs-badge.owned { border-color: rgba(52, 211, 153, 0.5); color: #6ee7b7; }
  .afs-badge.pro { border-color: rgba(251, 191, 36, 0.55); color: #fde68a; }
  .afs-info { padding: 9px 10px 10px; display: flex; flex-direction: column; gap: 5px; }
  .afs-name { font-size: 13px; font-weight: 700; color: #f4f6fa; line-height: 1.2; }
  .afs-meta { font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 10px; color: #8c96a8; }
  .afs-actions { display: flex; gap: 6px; margin-top: 2px; }
  .afs-btn {
    flex: 1; padding: 6px 8px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.14);
    background: rgba(255,255,255,0.05); color: #eef1f5; cursor: pointer; text-decoration: none;
    text-align: center; font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 10.5px; font-weight: 600;
  }
  .afs-btn:hover { background: rgba(255,255,255,0.12); }
  .afs-btn.primary { background: #fff; color: #090a0e; border-color: #fff; font-weight: 700; }
  .afs-btn.primary:hover { background: #e6ecf5; }
  .afs-btn:disabled { opacity: 0.48; cursor: default; }
  .afs-status { font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 11px; color: #9ce4e6; min-height: 14px; }
  .afs-preview-bar {
    position: fixed; left: 50%; bottom: 34px; transform: translateX(-50%); z-index: 9996;
    display: none; align-items: center; gap: 10px; padding: 9px 14px; border-radius: 999px;
    background: rgba(11, 13, 19, 0.96); border: 1px solid rgba(251, 191, 36, 0.55);
    box-shadow: 0 14px 40px rgba(0, 0, 0, 0.65); backdrop-filter: blur(14px);
    color: #f4f6fa; font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 11.5px;
    max-width: calc(100vw - 24px);
  }
  .afs-preview-bar.open { display: flex; flex-wrap: wrap; justify-content: center; }
  .afs-preview-bar button, .afs-preview-bar a {
    padding: 5px 11px; border-radius: 999px; font-family: inherit; font-size: 11px; font-weight: 700;
    cursor: pointer; text-decoration: none; border: 1px solid rgba(255,255,255,0.2);
    background: rgba(255,255,255,0.08); color: #eef1f5;
  }
  .afs-preview-bar .afs-pv-cta { background: #fff; color: #090a0e; border-color: #fff; }
`;

export function mountFinishDrawer({ triggerEl, game = 'tetris', applySkin, onClose } = {}) {
  if (typeof document === 'undefined' || !triggerEl || typeof applySkin !== 'function') return null;

  if (!document.getElementById('afs-drawer-css')) {
    const style = document.createElement('style');
    style.id = 'afs-drawer-css';
    style.textContent = DRAWER_CSS;
    document.head.appendChild(style);
  }

  const backdrop = document.createElement('div');
  backdrop.className = 'afs-backdrop';
  const drawer = document.createElement('aside');
  drawer.className = 'afs-drawer';
  drawer.setAttribute('role', 'dialog');
  drawer.setAttribute('aria-label', 'Arcade Hardware Finishes');
  drawer.innerHTML = `
    <div class="afs-head">
      <div class="afs-title-wrap">
        <h2 class="afs-title">Arcade Finishes · Live Switcher</h2>
        <div class="afs-sub" id="afs-sub">Loading points…</div>
      </div>
      <div class="afs-head-actions">
        <a class="afs-link" href="/vault">Full 3D Studio →</a>
        <button type="button" class="afs-close" id="afs-close-btn" aria-label="Close">×</button>
      </div>
    </div>
    <div class="afs-body">
      <div class="afs-status" id="afs-status"></div>
      <div class="afs-grid" id="afs-grid"></div>
    </div>
  `;

  const previewBar = document.createElement('div');
  previewBar.className = 'afs-preview-bar';
  previewBar.setAttribute('role', 'status');

  document.body.appendChild(backdrop);
  document.body.appendChild(drawer);
  document.body.appendChild(previewBar);

  const elSub = drawer.querySelector('#afs-sub');
  const elStatus = drawer.querySelector('#afs-status');
  const elGrid = drawer.querySelector('#afs-grid');
  const elClose = drawer.querySelector('#afs-close-btn');

  let open = false;
  let thumbs = null;
  let previewSkin = null;
  let previewEndsAt = 0;
  let previewTick = 0;

  const modelId = game === 'bowling' ? 2 : game === 'kayber' ? 1 : 0;

  async function ensureThumbs() {
    if (thumbs) return thumbs;
    try {
      const mod = await import('/brick/skin-studio-gl.js');
      thumbs = mod.renderFinishThumbnails({ width: 256, height: 144, model: modelId });
    } catch {
      thumbs = new Map();
    }
    return thumbs;
  }

  function stopPreview(restore = true) {
    if (previewTick) {
      clearInterval(previewTick);
      previewTick = 0;
    }
    const wasPreview = Boolean(previewSkin);
    previewSkin = null;
    previewEndsAt = 0;
    previewBar.classList.remove('open');
    if (restore && wasPreview) {
      applySkin(currentState?.equippedSkinId || 0);
    }
    if (open) render();
  }

  function updatePreviewBar() {
    if (!previewSkin) return;
    const left = Math.max(0, Math.ceil((previewEndsAt - Date.now()) / 1000));
    if (left <= 0) {
      stopPreview(true);
      return;
    }
    const pts = currentState?.points || 0;
    let ctaHtml = '';
    if (previewSkin.price > 0) {
      if (pts >= previewSkin.price) {
        ctaHtml = `<button type="button" class="afs-pv-cta" data-pv-unlock="${escHtml(previewSkin.slug)}">Unlock · ${previewSkin.price} pts</button>`;
      } else {
        ctaHtml = `<a href="/vault" class="afs-pv-cta">Need ${previewSkin.price - pts} more pts</a>`;
      }
    } else if (previewSkin.source === 'achievements') {
      ctaHtml = `<a href="/vault#achievements-section" class="afs-pv-cta">Free via 3 Milestones →</a>`;
    } else if (previewSkin.source === 'lifetime_license') {
      ctaHtml = `<a href="/pro" class="afs-pv-cta">Unlock · Lifetime $39 ↗</a>`;
    } else if (previewSkin.source === 'first_subscription') {
      ctaHtml = `<a href="/pro" class="afs-pv-cta">Edition 1/1 · Pro ↗</a>`;
    }
    previewBar.innerHTML = `
      <span>Live Preview: <strong style="color:#fde68a">${escHtml(previewSkin.name)}</strong> (${left}s)</span>
      ${ctaHtml}
      <button type="button" data-pv-revert>Revert</button>
    `;
    previewBar.querySelector('[data-pv-revert]')?.addEventListener('click', () => stopPreview(true));
    previewBar.querySelector('[data-pv-unlock]')?.addEventListener('click', async (e) => {
      const slug = e.currentTarget.dataset.pvUnlock;
      const res = await unlockSkin(slug);
      if (res.ok) stopPreview(false);
      else elStatus.textContent = res.error || 'Unlock failed';
    });
  }

  function startPreview(skin) {
    stopPreview(false);
    previewSkin = skin;
    previewEndsAt = Date.now() + 20000;
    applySkin(skin.id);
    previewBar.classList.add('open');
    updatePreviewBar();
    previewTick = setInterval(updatePreviewBar, 500);
    closeDrawer();
  }

  async function render() {
    const st = currentState || (await initVault());
    const owned = new Set((st.nfts || []).map((n) => n.skin_slug));
    const pts = Number(st.points || 0);
    const achDone = Object.keys(st.unlockedAchievements || {}).length;
    elSub.innerHTML = `<strong>${pts.toLocaleString()} pts</strong> · ${achDone}/${(st.achievementsCatalog || ACHIEVEMENTS).length} milestones · Syncs live across all 6 games`;

    const thumbMap = await ensureThumbs();
    const allSkins = [
      { id: 0, slug: 'default', name: 'Studio Graphite', rarity: 'Baseline', finish: 'Bead-Blasted Graphite', price: 0, palette: ['#0c0d10', '#1d222c', '#df614f', '#72bec0'] },
      ...(st.skins || MEGA_SKINS),
    ];

    elGrid.innerHTML = allSkins
      .map((s) => {
        const isOwned = s.id === 0 || owned.has(s.slug);
        const isEq = (st.equippedSkin || 'default') === s.slug;
        const isPv = previewSkin?.slug === s.slug;
        const src = thumbMap.get(s.id);
        const bgFallback = `linear-gradient(135deg,${s.palette?.[0] || '#0c0d10'},${s.palette?.[2] || '#72bec0'})`;

        let badgeClass = '';
        let badgeText = s.rarity;
        if (isEq) { badgeClass = 'eq'; badgeText = 'Equipped'; }
        else if (isOwned) { badgeClass = 'owned'; badgeText = 'Owned'; }
        else if (s.source === 'lifetime_license') { badgeClass = 'pro'; badgeText = '$39 Lifetime'; }
        else if (s.source === 'first_subscription') { badgeClass = 'pro'; badgeText = '1/1 Pro'; }
        else if (s.source === 'achievements') { badgeText = '3 Milestones'; }
        else if (s.price > 0) { badgeText = `${s.price} pts`; }

        let actionHtml = '';
        if (isEq) {
          actionHtml = `<button type="button" class="afs-btn" disabled>Active</button>`;
        } else if (isOwned) {
          actionHtml = `<button type="button" class="afs-btn primary" data-afs-equip="${escHtml(s.slug)}">Equip</button>`;
        } else if (s.price > 0 && pts >= s.price) {
          actionHtml = `
            <button type="button" class="afs-btn" data-afs-preview="${escHtml(s.slug)}">Try 20s</button>
            <button type="button" class="afs-btn primary" data-afs-unlock="${escHtml(s.slug)}">Unlock</button>`;
        } else if (s.source === 'lifetime_license' || s.source === 'first_subscription') {
          actionHtml = `
            <button type="button" class="afs-btn" data-afs-preview="${escHtml(s.slug)}">Try 20s</button>
            <a href="/pro" class="afs-btn primary">Get Pro ↗</a>`;
        } else {
          actionHtml = `<button type="button" class="afs-btn" data-afs-preview="${escHtml(s.slug)}">Try Live 20s</button>`;
        }

        return `
          <div class="afs-card ${isEq ? 'is-equipped' : ''} ${isPv ? 'is-preview' : ''}">
            <div class="afs-thumb" style="background:${bgFallback}" data-afs-card-click="${escHtml(s.slug)}">
              ${src ? `<img src="${src}" alt="${escHtml(s.name)}" loading="lazy" />` : ''}
              <span class="afs-badge ${badgeClass}">${escHtml(badgeText)}</span>
            </div>
            <div class="afs-info">
              <div class="afs-name">${escHtml(s.name)}</div>
              <div class="afs-meta">${escHtml(s.finish || s.rarity)}</div>
              <div class="afs-actions">${actionHtml}</div>
            </div>
          </div>
        `;
      })
      .join('');

    elGrid.querySelectorAll('[data-afs-equip]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        stopPreview(false);
        const res = await equipSkin(btn.dataset.afsEquip);
        elStatus.textContent = res.ok ? `Equipped ${SKIN_BY_SLUG.get(btn.dataset.afsEquip)?.name || 'Studio Graphite'} across all 6 games.` : (res.error || 'Equip failed');
      });
    });

    elGrid.querySelectorAll('[data-afs-unlock]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        elStatus.textContent = 'Unlocking finish…';
        const res = await unlockSkin(btn.dataset.afsUnlock);
        if (res.ok) {
          stopPreview(false);
          elStatus.textContent = `Unlocked & equipped ${SKIN_BY_SLUG.get(btn.dataset.afsUnlock)?.name}!`;
        } else {
          elStatus.textContent = res.error || 'Could not unlock';
          btn.disabled = false;
        }
      });
    });

    elGrid.querySelectorAll('[data-afs-preview]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const skin = SKIN_BY_SLUG.get(btn.dataset.afsPreview);
        if (skin) startPreview(skin);
      });
    });

    elGrid.querySelectorAll('[data-afs-card-click]').forEach((el) => {
      el.addEventListener('click', async () => {
        const slug = el.dataset.afsCardClick;
        if (slug === 'default' || owned.has(slug)) {
          stopPreview(false);
          await equipSkin(slug);
        } else {
          const skin = SKIN_BY_SLUG.get(slug);
          if (skin) startPreview(skin);
        }
      });
    });
  }

  function openDrawer() {
    open = true;
    backdrop.classList.add('open');
    drawer.classList.add('open');
    elStatus.textContent = '';
    render();
  }

  function closeDrawer() {
    if (!open) return;
    open = false;
    backdrop.classList.remove('open');
    drawer.classList.remove('open');
    if (typeof onClose === 'function') onClose();
  }

  activeDrawerOpener = openDrawer;

  triggerEl.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (open) closeDrawer();
    else openDrawer();
  });
  backdrop.addEventListener('click', closeDrawer);
  elClose.addEventListener('click', closeDrawer);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) closeDrawer();
  });

  onVaultChange(() => {
    if (open) render();
    if (previewSkin) updatePreviewBar();
  });

  // Support deep-linked live 20s previews from /vault ("Preview Live in Tetris/Kayber/Bowling")
  try {
    const url = new URL(location.href);
    const pvSlug = url.searchParams.get('preview');
    if (pvSlug) {
      const pvSkin = SKIN_BY_SLUG.get(pvSlug);
      if (pvSkin) {
        setTimeout(() => startPreview(pvSkin), 120);
      }
      url.searchParams.delete('preview');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  } catch {}

  return {
    open: openDrawer,
    close: closeDrawer,
    isOpen: () => open,
    isPreviewing: () => Boolean(previewSkin),
    stopPreview,
  };
}

let toastTimer = null;
export function showVaultToast({ title, sub, points = 0 }) {
  if (typeof document === 'undefined') return;
  let host = document.getElementById('vault-pts-toast');
  if (!host) {
    host = document.createElement('div');
    host.id = 'vault-pts-toast';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    Object.assign(host.style, {
      position: 'fixed',
      right: '16px',
      bottom: '16px',
      zIndex: '9999',
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      padding: '10px 14px',
      borderRadius: '12px',
      background: 'rgba(13, 15, 22, 0.95)',
      border: '1px solid rgba(114, 190, 192, 0.48)',
      boxShadow: '0 14px 36px rgba(0, 0, 0, 0.6)',
      backdropFilter: 'blur(12px)',
      color: '#f4f6fa',
      fontFamily: '"JetBrains Mono", ui-monospace, Menlo, monospace',
      fontSize: '12px',
      transition: 'opacity 0.22s ease, transform 0.22s ease',
    });
    document.body.appendChild(host);
  }
  const next = nextUnlockableSkin(currentState);
  const canUnlock = Boolean(next && points >= next.price);
  const actionLabel = canUnlock ? `Unlock ${next.name} →` : activeDrawerOpener ? 'Finishes ▾' : 'Studio →';
  host.innerHTML = `
    <span style="width:8px;height:8px;border-radius:50%;background:${canUnlock ? '#72bec0' : '#fbbf24'};flex:0 0 auto"></span>
    <span style="display:flex;flex-direction:column;gap:2px">
      <strong style="color:#f4f6fa;font-size:12.5px">${escHtml(title)}</strong>
      <span style="color:#9ca3af;font-size:11px">${escHtml(sub)}</span>
    </span>
    ${
      activeDrawerOpener
        ? `<button type="button" id="vault-toast-btn" style="margin-left:4px;padding:6px 10px;border-radius:8px;border:0;cursor:pointer;background:${canUnlock ? '#fff' : 'rgba(255,255,255,0.1)'};color:${canUnlock ? '#090a0e' : '#f4f6fa'};font-family:inherit;font-size:11px;font-weight:700;white-space:nowrap">${escHtml(actionLabel)}</button>`
        : `<a href="/vault" style="margin-left:4px;padding:6px 10px;border-radius:8px;background:${canUnlock ? '#fff' : 'rgba(255,255,255,0.1)'};color:${canUnlock ? '#090a0e' : '#f4f6fa'};font-weight:700;text-decoration:none;white-space:nowrap">${escHtml(actionLabel)}</a>`
    }
  `;
  host.querySelector('#vault-toast-btn')?.addEventListener('click', () => {
    if (activeDrawerOpener) activeDrawerOpener();
  });
  host.style.opacity = '1';
  host.style.transform = 'translateY(0)';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (host) {
      host.style.opacity = '0';
      host.style.transform = 'translateY(10px)';
    }
  }, 5600);
}
