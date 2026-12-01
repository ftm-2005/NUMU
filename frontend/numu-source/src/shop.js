/** NUMU Rewards Shop — cosmetic unlocks only. No investment advantages. */
export const SHOP_ITEMS = Object.freeze([
  { id: 'sprout-frame', name: 'Sprout Frame', category: 'frame', price: 75, icon: '🌱', tagline: 'A fresh start for your profile', detail: 'A growing sprout, trailing leaves and blossoms.', accent: 'mint' },
  { id: 'gold-frame', name: 'Golden Frame', category: 'frame', price: 200, icon: '🏅', tagline: 'Make your progress shine', detail: 'Golden laurel leaves and a medal for your avatar.', accent: 'gold' },
  { id: 'royal-frame', name: 'Amethyst Frame', category: 'frame', price: 300, icon: '💎', tagline: 'A little extra sparkle', detail: 'Amethyst crystal ornaments and sparkles.', accent: 'royal' },
  { id: 'mint-theme', name: 'Fresh Mint', category: 'theme', price: 120, icon: '🍃', tagline: 'A lighter green NUMU', detail: 'Changes the background and accents to mint.', accent: 'mint' },
  { id: 'night-theme', name: 'Lavender Mist', category: 'theme', price: 250, icon: '🌙', tagline: 'A softer, more colorful NUMU', detail: 'Lavender backgrounds, white cards and elegant violet accents.', accent: 'lavender' },
  { id: 'explorer-title', name: 'Market Explorer', category: 'title', price: 100, icon: '🧭', tagline: 'Wear your curiosity proudly', detail: 'Displays “Market Explorer” beside your profile.', accent: 'gold' },
  { id: 'doha-frame', name: 'Doha Skyline', category: 'frame', price: 350, icon: '🌆', tagline: 'City of ambition', detail: 'A mini Doha skyline and dhow along your avatar.', accent: 'doha' },
  { id: 'sunrise-theme', name: 'Golden Hour', category: 'theme', price: 180, icon: '🌅', tagline: 'A warmer way to grow', detail: 'Golden accents and a warm cream background.', accent: 'sunrise' },
  { id: 'research-title', name: 'News Detective', category: 'title', price: 220, icon: '🔎', tagline: 'Curiosity is your superpower', detail: 'An exclusive researcher title under your name.', accent: 'royal' },
  { id: 'legend-frame', name: 'NUMU Legend', category: 'frame', price: 600, icon: '✦', tagline: 'The ultimate emerald achievement', detail: 'Emerald star, golden leaves and glowing accents.', accent: 'legend' },
  { id: 'blue-theme',
    name: 'Blue Horizon',
    category: 'theme',
    price: 220,
    icon: '🌊',
    tagline: 'A refreshing blue NUMU experience',
    detail: 'Blue navigation, cool backgrounds and ocean-inspired accents.',
    accent: 'blue'
  },
]);

const VALID_CATEGORIES = new Set(['frame', 'theme', 'title']);
const ITEM_BY_ID = new Map(SHOP_ITEMS.map(item => [item.id, item]));
const OWNED_KEY = 'shopPurchases';
const EQUIPPED_KEY = 'shopEquipped';

function purchases(state) {
  if (!Array.isArray(state?.[OWNED_KEY])) return [];
  const seen = new Set();
  return state[OWNED_KEY].filter(p => {
    if (!p || !ITEM_BY_ID.has(p.id) || seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
}

export function shopBalance(state, seasonPoints) {
  // Always derive the amount earned from NUMU's existing season points events.
  // Never alter lesson XP, league score or historical season points.
  const spent = purchases(state).reduce((sum, p) => sum + (p.gift ? 0 : ITEM_BY_ID.get(p.id).price), 0);
  return Math.max(0, Math.floor(Number(seasonPoints) || 0) - spent);
}

export function isOwned(state, id) {
  return purchases(state).some(p => p.id === id);
}

export function equippedShop(state) {
  const v = state?.[EQUIPPED_KEY] ?? {};
  const out = {};
  for (const category of VALID_CATEGORIES) {
    const id = v[category];
    if (typeof id === 'string' && ITEM_BY_ID.get(id)?.category === category && isOwned(state, id)) out[category] = id;
  }
  return out;
}

export function buyShopItem(state, id, seasonPoints) {
  const item = ITEM_BY_ID.get(id);
  if (!item) return { ok: false, message: 'Unknown reward.' };
  if (isOwned(state, id)) return { ok: false, message: 'You already own this reward.' };
  if (shopBalance(state, seasonPoints) < item.price) return { ok: false, message: 'Not enough Season points yet.' };
  state[OWNED_KEY] = [...purchases(state), { id, price: item.price, at: new Date().toISOString() }];
  state[EQUIPPED_KEY] = { ...equippedShop(state), [item.category]: id };
  return { ok: true, message: `${item.name} unlocked and equipped!` };
}

export function shopItem(id) {
  return ITEM_BY_ID.get(id) || null;
}

/** A free reward (level-up prize). Doesn't cost Season points. Returns false if already owned. */
export function giftShopItem(state, id) {
  if (!ITEM_BY_ID.has(id) || isOwned(state, id)) return false;
  state[OWNED_KEY] = [...purchases(state), { id, price: 0, gift: true, at: new Date().toISOString() }];
  return true;
}

export function equipShopItem(state, id) {
  const item = ITEM_BY_ID.get(id);
  if (!item || !isOwned(state, id)) return { ok: false, message: 'Unlock this reward first.' };
  state[EQUIPPED_KEY] = { ...equippedShop(state), [item.category]: id };
  return { ok: true, message: `${item.name} equipped!` };
}

export function unequipShopCategory(state, category) {
  if (!VALID_CATEGORIES.has(category)) return { ok: false, message: 'Unknown category.' };
  const equipped = equippedShop(state);
  delete equipped[category];
  state[EQUIPPED_KEY] = equipped;
  return { ok: true, message: 'Default style restored.' };
}

export function applyShopCosmetics(state) {
  const equipped = equippedShop(state);
  for (const className of [...document.body.classList]) {
    if (className.startsWith('numu-reward-')) document.body.classList.remove(className);
  }
  for (const id of Object.values(equipped)) document.body.classList.add(`numu-reward-${id}`);
}

export function shopTitle(state, defaultTitle) {
  const title = equippedShop(state).title;
  return title === 'explorer-title' ? 'Market Explorer' : title === 'research-title' ? 'News Detective' : defaultTitle;
}

const number = n => Math.max(0, Number(n) || 0).toLocaleString('en-US');
const iconFor = (item) => {
  const common = 'viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"';
  const art = {
    'sprout-frame': '<path d="M40 66V40M40 45C18 45 14 27 17 18c18 0 23 9 23 27ZM40 35c0-18 9-27 24-25 1 18-8 25-24 25Z"/>',
    'gold-frame': '<circle cx="40" cy="34" r="22"/><path d="m31 53-5 20 14-9 14 9-5-20M40 20l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1Z"/>',
    'royal-frame': '<path d="M40 9 67 31 56 65H24L13 31 40 9Z"/><path d="M13 31h54M40 9l-8 22 8 34 8-34-8-22Z"/>',
    'doha-frame': '<path d="M10 64h60M17 63V37h10v26M32 63V25l8-9 8 9v38M52 63V33h11v30M20 45h3m-3 9h3m15-22h4m-4 10h4m14 0h5"/>',
    'legend-frame': '<path d="m40 10 7 17 18 3-13 13 3 20-15-8-15 8 3-20-13-13 18-3Z"/>',
    'mint-theme': '<path d="M13 12h54v56H13zM13 27h54M24 19h.1M33 19h.1M42 19h.1M23 40h15v15H23zM46 40h12M46 49h12"/>',
    'night-theme': '<path d="M40 15 45 30 60 35 45 40 40 55 35 40 20 35 35 30Z"/><path d="M62 12v12m-6-6h12M18 52v10m-5-5h10"/>',
    'sunrise-theme': '<path d="M14 58h52M22 51a18 18 0 0 1 36 0M40 10v10m-23 4 7 7m39-7-7 7M13 42h9m36 0h9"/>',
    'explorer-title': '<circle cx="40" cy="40" r="27"/><path d="m48 30-5 14-15 6 6-15 14-5Z"/>',
    'research-title': '<path d="M51 51 68 68"/><circle cx="35" cy="35" r="21"/><path d="M28 26h14M28 34h14m-14 8h8"/>',
    'blue-theme': '<path d="M8 49c7-9 14-9 21 0s14 9 21 0 14-9 22 0M8 61c7-9 14-9 21 0s14 9 21 0 14-9 22 0"/><circle cx="40" cy="27" r="13"/>',
  }[item.id] || '';
  return `<svg ${common} aria-hidden="true">${art}</svg>`;
};


// One ornamental SVG for the Shop, the preview, and the equipped site avatar.
const FRAME_IDS = new Set(['sprout-frame','gold-frame','royal-frame','doha-frame','legend-frame']);
function frameAvatar(id, initials = 'NU', extraClass = '') {
  const safeId = FRAME_IDS.has(id) ? id : 'sprout-frame';
  const safeInitials = String(initials || 'NU').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || 'NU';
  return `<div class="numu-frame-avatar ${extraClass}" role="img" aria-label="Avatar preview with ${safeId.replaceAll('-', ' ')}">
    <span class="numu-frame-avatar-base">${safeInitials}</span>
    <img class="numu-frame-avatar-ornament" src="/src/shop-frames/${safeId}.svg" alt="" draggable="false" />
  </div>`;
}

function itemCard(item, state, balance, equipped) {
  const owned = isOwned(state, item.id);
  const active = equipped[item.category] === item.id;
  const canBuy = balance >= item.price;
  const labels = { frame: 'PROFILE FRAME', theme: 'APP THEME', title: 'PROFILE TITLE' };
  return `<article class="numu-shop-product ${active ? 'is-equipped' : ''} ${owned ? 'is-owned' : ''}">
    <div class="numu-shop-product-art numu-art-${item.accent}" aria-hidden="true">
      ${item.category === 'frame' ? frameAvatar(item.id, 'NU', 'numu-frame-avatar-card') : `<span class="numu-shop-art-orbit"></span><div class="numu-shop-art-emblem">${iconFor(item)}</div>`}
      ${active ? '<span class="numu-shop-art-status">✓ EQUIPPED</span>' : ''}
    </div>
    <div class="numu-shop-product-copy">
      <span class="numu-shop-product-type">${labels[item.category]}</span>
      <h3>${item.name}</h3>
      <p>${item.tagline}</p>
      <div class="numu-shop-product-bottom">
        <span class="numu-shop-product-price">${owned ? '✓ Unlocked' : `✦ ${number(item.price)}`}</span>
        ${active ? '<span class="numu-shop-active">In use</span>' : owned ? `<button data-action="shop-equip" data-id="${item.id}" class="numu-shop-action">Equip</button>` : `<button data-action="shop-buy" data-id="${item.id}" class="numu-shop-action" ${canBuy ? '' : 'disabled'}>${canBuy ? 'Unlock' : 'Earn points'}</button>`}
      </div>
    </div>
  </article>`;
}

export function renderShop(state, seasonPoints, userName = 'NUMU') {
  const avatarInitials = String(userName || 'NUMU').trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || 'NU';
  const balance = shopBalance(state, seasonPoints);
  const ownedCount = SHOP_ITEMS.filter(item => isOwned(state, item.id)).length;
  const equipped = equippedShop(state);
  const nextReward = SHOP_ITEMS.filter(item => !isOwned(state,item.id)).sort((a,b) => a.price-b.price)[0];
  const target = nextReward?.price ?? balance;
  const progress = nextReward ? Math.min(100, Math.round(balance / target * 100)) : 100;
  const remaining = Math.max(0, target - balance);
  const feature = SHOP_ITEMS.find(i => i.id === 'legend-frame');
  const frameId = equipped.frame || '';
  const sectionLabels = [
    ['frame','Avatar frames','Make your profile stand out wherever your name appears.'],
    ['theme','Worlds & themes','Give your NUMU dashboard a whole new atmosphere.'],
    ['title','Identity titles','Wear a title you earned with your learning.'],
  ];
  return `<main class="numu-shop-v2">
    <div class="numu-shop-header"><div><span class="numu-shop-overline">✦ THE NUMU REWARDS CLUB</span><h1>Make your progress <em>legendary.</em></h1><p>Learn, earn Season points, and collect a look that feels like you.</p></div><div class="numu-shop-wallet-v2"><span>YOUR SEASON POINTS</span><strong><span>✦</span> ${number(balance)}</strong><small>${number(seasonPoints)} earned all time</small></div></div>

    <div class="numu-shop-highlight">
      <div class="numu-shop-featured"><span class="numu-shop-feature-tag">★ FEATURED COLLECTIBLE</span><div class="numu-shop-feature-copy"><h2>Become a <em>NUMU Legend.</em></h2><p>An exclusive emerald-star frame with golden leaves for learners who go the extra mile.</p><div class="numu-shop-feature-price">✦ ${number(feature.price)} Season points</div>${isOwned(state,feature.id) ? `<button class="numu-feature-btn" data-action="shop-equip" data-id="${feature.id}">${frameId===feature.id?'✓ Equipped':'Equip now'} →</button>` : `<button class="numu-feature-btn" data-action="shop-buy" data-id="${feature.id}" ${balance<feature.price?'disabled':''}>${balance<feature.price?`${number(feature.price-balance)} more points to unlock`:'Unlock collectible'} →</button>`}</div><div class="numu-shop-feature-art" aria-hidden="true"><div class="numu-shop-feature-glow"></div>${frameAvatar(feature.id, avatarInitials, 'numu-frame-avatar-feature')}</div></div>
      <div class="numu-shop-showcase"><span class="numu-shop-showcase-label">YOUR LOOK RIGHT NOW</span>${frameAvatar(frameId || 'sprout-frame', avatarInitials, 'numu-frame-avatar-showcase')}<strong>Investor in the making</strong><span>${equipped.title==='explorer-title'?'Market Explorer':equipped.title==='research-title'?'News Detective':'Keep growing with NUMU'}</span><div class="numu-shop-equipped-count">${ownedCount} / ${SHOP_ITEMS.length} collectibles unlocked</div><div class="numu-shop-collection-track"><span style="width:${Math.round(ownedCount/SHOP_ITEMS.length*100)}%"></span></div></div>
    </div>

    <div class="numu-shop-progress-panel"><div><span class="numu-shop-progress-icon">✦</span><div><strong>${nextReward ? (remaining ? `${remaining} more points until your next reward` : 'Your next reward is ready!') : 'Collection complete!'}</strong><p>${nextReward ? `Next up: ${nextReward.name} · ${nextReward.price} points` : 'You have unlocked every collectible in this edition.'}</p></div></div><div class="numu-shop-progress-bar"><span style="width:${progress}%"></span></div><span class="numu-shop-progress-numbers">${number(Math.min(balance,target))} / ${number(target)}</span></div>

    <div class="numu-shop-collection-header"><div><span class="numu-shop-overline">BUILD YOUR COLLECTION</span><h2>Rewards worth growing for</h2></div><span class="numu-shop-count">${ownedCount} unlocked · ${SHOP_ITEMS.length-ownedCount} to discover</span></div>
    ${sectionLabels.map(([category,title,subtitle]) => `<section class="numu-shop-collection-section"><div class="numu-shop-section-heading"><div><h3>${title}</h3><p>${subtitle}</p></div>${equipped[category]?`<button class="numu-shop-reset" data-action="shop-unequip" data-id="${category}">Reset to default</button>`:''}</div><div class="numu-shop-v2-grid">${SHOP_ITEMS.filter(item=>item.category===category).map(item=>itemCard(item,state,balance,equipped)).join('')}</div></section>`).join('')}
    <div class="numu-shop-earn"><div class="numu-shop-earn-illustration" aria-hidden="true">✦</div><div><span>HOW TO EARN MORE</span><h3>Every smart move adds up.</h3><p>Complete lessons, take quizzes, play Pick 3 and review your results. Your Season points become collectible rewards, while your level progress stays untouched.</p></div><a href="#learn" class="numu-shop-earn-link">Keep learning →</a></div>
    <p class="numu-shop-disclaimer">Season points are virtual NUMU demo rewards with no cash value. Shop items are cosmetic only and do not affect simulated investing results or rankings.</p>
  </main>`;
}
