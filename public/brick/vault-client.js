// Shared Points, Chests, Live Mega Skin Sync, and Post-Quantum FIPS 204 ML-DSA-65 + Ed25519
// NFT Verifier for Tetris 3D, Racing 3D, Snake 3D, Bowling 3D, Kayber 3D, and /vault.

const GUEST_STORAGE_KEY = 'kayber_vault_guest_v1';
const EQUIP_CACHE_KEY = 'kayber_equipped_skin_v1';
const VAULT_DOMAIN_PREFIX = 'kayber-vault-nft-v1\n';

export const MEGA_SKINS = [
  {
    id: 1,
    slug: 'cryo-glacier',
    name: 'Cryo Glacier',
    rarity: 'Rare',
    maxSupply: 0,
    tagline: 'Sub-zero crystalline facet shader with glacial cyan Fresnel rim.',
    palette: ['#09131c', '#142738', '#38bdf8', '#a5f3fc', '#ecfeff'],
    accent: '#38bdf8',
    secondary: '#a5f3fc',
  },
  {
    id: 2,
    slug: 'emerald-matrix',
    name: 'Emerald Circuit',
    rarity: 'Rare',
    maxSupply: 0,
    tagline: 'Matte obsidian PCB traces pulsing with live emerald signal buses.',
    palette: ['#07120d', '#0e2219', '#10b981', '#6ee7b7', '#ecfdf5'],
    accent: '#10b981',
    secondary: '#6ee7b7',
  },
  {
    id: 3,
    slug: 'synth-chrome',
    name: 'Synthwave Chrome',
    rarity: 'Epic',
    maxSupply: 2500,
    tagline: 'Mirror-polished vapor chrome reflecting neon magenta-cyan horizons.',
    palette: ['#12091c', '#241136', '#f43f8e', '#22d3ee', '#fdf4ff'],
    accent: '#f43f8e',
    secondary: '#22d3ee',
  },
  {
    id: 4,
    slug: 'damascus-titanium',
    name: 'Royal Damascus',
    rarity: 'Epic',
    maxSupply: 2500,
    tagline: 'Folded Damascus steel ripple grain anodized in royal indigo & bronze.',
    palette: ['#0f101d', '#1c1f36', '#818cf8', '#f59e0b', '#eef2ff'],
    accent: '#818cf8',
    secondary: '#f59e0b',
  },
  {
    id: 5,
    slug: 'obsidian-magma',
    name: 'Obsidian Magma',
    rarity: 'Legendary',
    maxSupply: 500,
    tagline: 'Fractured volcanic basalt cracked by glowing molten core fissures.',
    palette: ['#120908', '#24120e', '#ff4d1c', '#ffb020', '#fff5eb'],
    accent: '#ff4d1c',
    secondary: '#ffb020',
  },
  {
    id: 6,
    slug: 'solar-gold',
    name: '24K Sovereign Gold',
    rarity: 'Legendary',
    maxSupply: 500,
    tagline: 'CNC-brushed 24-karat bullion finish with incandescent solar specular.',
    palette: ['#141006', '#29200c', '#fbbf24', '#fef08a', '#fffbeb'],
    accent: '#fbbf24',
    secondary: '#fef08a',
  },
  {
    id: 7,
    slug: 'prismatic-holo',
    name: 'Prismatic Holo Diamond',
    rarity: 'Mythic',
    maxSupply: 100,
    tagline: 'Thin-film iridescent rainbow diffraction across diamond-cut facets.',
    palette: ['#0d0d17', '#1a182e', '#e879f9', '#38bdf8', '#ffffff'],
    accent: '#e879f9',
    secondary: '#38bdf8',
  },
  {
    id: 8,
    slug: 'event-horizon',
    name: 'Event Horizon Singularity',
    rarity: 'Mythic',
    maxSupply: 100,
    tagline: 'Absorptive void core haloed by gold-to-teal relativistic photon fire.',
    palette: ['#06070a', '#10131a', '#ffaa5c', '#72bec0', '#fff4de'],
    accent: '#ffaa5c',
    secondary: '#72bec0',
  },
];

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

function buildGuestState(serverSkins) {
  const g = loadGuestStore();
  const skins = Array.isArray(serverSkins) && serverSkins.length
    ? serverSkins
    : MEGA_SKINS.map((s) => ({ ...s, minted: 0 }));
  return {
    account: null,
    mode: 'guest',
    points: g.points,
    lifetimePoints: g.lifetimePoints,
    equippedSkin: g.equippedSkin || 'default',
    equippedSkinId: SKIN_BY_SLUG.get(g.equippedSkin)?.id || 0,
    chestsOpened: g.chestsOpened,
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
        // Merge any saved guest points seamlessly on first sign-in!
        const g = loadGuestStore();
        if (g.points > 0 && !data.guestMerged) {
          const merged = await apiPost('vault/merge-guest', { guestPoints: g.points });
          if (merged.ok && merged.data?.merged > 0) {
            data.points = merged.data.points;
            data.lifetimePoints = merged.data.lifetimePoints;
            data.guestMerged = true;
            g.points = 0;
            saveGuestStore(g);
            showVaultToast({
              title: `+${merged.data.merged.toLocaleString()} guest pts synced to account!`,
              sub: 'Ready to mint Post-Quantum ML-DSA-65 NFTs',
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
          nfts: Array.isArray(data.nfts) ? data.nfts : [],
          skins: Array.isArray(data.skins) ? data.skins : MEGA_SKINS.map((s) => ({ ...s, minted: 0 })),
          chests: Array.isArray(data.chests) ? data.chests : CHEST_TIERS,
        };
        setCachedEquippedSkin(currentState.equippedSkin);
        emit();
        return currentState;
      }
      // Signed out on official origin — use live global minted counts + guest local vault
      currentState = buildGuestState(data?.skins);
      emit();
      return currentState;
    } catch {}
  }

  // Local dev / preview fallback
  currentState = buildGuestState(null);
  emit();
  return currentState;
}

export async function awardPoints({ game, runId, score, metric, label = '' }) {
  if (!currentState) await initVault();
  const est = computePointsForRun(game, score, metric);
  if (est <= 0) return { awarded: 0, points: currentState?.points || 0 };

  if (currentState?.mode === 'account' && isOfficialOrigin) {
    try {
      const { ok, data } = await apiPost('vault/award', { game, runId, score, metric });
      if (ok && data?.ok) {
        currentState = {
          ...currentState,
          points: data.points ?? currentState.points,
          lifetimePoints: data.lifetimePoints ?? currentState.lifetimePoints,
        };
        emit();
        if (data.awarded > 0) {
          showVaultToast({
            title: `+${data.awarded} pts saved`,
            sub: label ? `${label} · ${currentState.points.toLocaleString()} pts in Vault` : `${currentState.points.toLocaleString()} pts in Vault`,
            points: currentState.points,
          });
        }
        return data;
      }
    } catch {}
  }

  // Guest vault save in localStorage
  const g = loadGuestStore();
  const key = `${game}:${runId}`;
  if (g.awardedIds.includes(key)) {
    return { ok: true, awarded: 0, duplicate: true, points: g.points };
  }
  g.awardedIds.push(key);
  if (g.awardedIds.length > 120) g.awardedIds = g.awardedIds.slice(-120);
  g.points += est;
  g.lifetimePoints += est;
  saveGuestStore(g);
  currentState = buildGuestState(currentState?.skins);
  emit();
  showVaultToast({
    title: `+${est} pts saved`,
    sub: label ? `${label} · ${g.points.toLocaleString()} pts total` : `${g.points.toLocaleString()} pts total`,
    points: g.points,
  });
  return { ok: true, awarded: est, points: g.points, lifetimePoints: g.lifetimePoints };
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
  const pool = MEGA_SKINS.filter((s) => s.rarity === rarity);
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
    currentState = {
      ...currentState,
      points: data.points,
      lifetimePoints: data.lifetimePoints,
      chestsOpened: data.chestsOpened,
      equippedSkin: data.equippedSkin,
      equippedSkinId: SKIN_BY_SLUG.get(data.equippedSkin)?.id || 0,
      nfts: [data.nft, ...(currentState.nfts || [])],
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
  saveGuestStore(g);
  currentState = buildGuestState(currentState?.skins);
  emit();
  return {
    ok: true,
    localGuest: true,
    duplicate: ownedBefore,
    bonusPoints,
    points: g.points,
    lifetimePoints: g.lifetimePoints,
    chestsOpened: g.chestsOpened,
    equippedSkin: g.equippedSkin,
    nft: localNft,
  };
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
    return { ok: false, error: 'Unlock this skin from a chest first' };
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

// --- Shared Top-Bar Vault Pill + Floating Points Toast UI ---
export function updateVaultPill(el, state) {
  if (!el || !state) return;
  const pts = Number(state.points || 0).toLocaleString('en-US');
  const skin = SKIN_BY_SLUG.get(state.equippedSkin);
  const ready = state.points >= 150 ? ' · Chest Ready!' : '';
  el.textContent = skin
    ? `⬡ ${pts} pts · ${skin.name}`
    : `⬡ ${pts} pts${ready}`;
  if (skin) {
    el.style.borderColor = skin.accent;
    el.style.color = skin.secondary;
  } else {
    el.style.borderColor = '';
    el.style.color = '';
  }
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
      background: 'rgba(15, 18, 24, 0.94)',
      border: '1px solid rgba(251, 191, 36, 0.55)',
      boxShadow: '0 14px 36px rgba(0, 0, 0, 0.55)',
      backdropFilter: 'blur(10px)',
      color: '#f4f6fa',
      fontFamily: '"JetBrains Mono", ui-monospace, Menlo, monospace',
      fontSize: '12px',
      transition: 'opacity 0.22s ease, transform 0.22s ease',
    });
    document.body.appendChild(host);
  }
  const canOpen = points >= 150;
  host.innerHTML = `
    <span style="font-size:18px;line-height:1;color:#fbbf24">⬡</span>
    <span style="display:flex;flex-direction:column;gap:2px">
      <strong style="color:#fef08a;font-size:12.5px">${String(title).replaceAll('<', '&lt;')}</strong>
      <span style="color:#a4acb9;font-size:11px">${String(sub).replaceAll('<', '&lt;')}</span>
    </span>
    <a href="/vault" style="margin-left:4px;padding:6px 10px;border-radius:8px;background:${canOpen ? '#f97316' : 'rgba(255,255,255,0.08)'};color:${canOpen ? '#0c0d10' : '#f4f6fa'};font-weight:700;text-decoration:none;white-space:nowrap">${canOpen ? 'Open Chest →' : 'Vault →'}</a>
  `;
  host.style.opacity = '1';
  host.style.transform = 'translateY(0)';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (host) {
      host.style.opacity = '0';
      host.style.transform = 'translateY(10px)';
    }
  }, 5200);
}
