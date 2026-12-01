import { getCollectibleBadges } from './badge-collection.js';
import { renderShop, shopBalance, buyShopItem, equipShopItem, unequipShopCategory, applyShopCosmetics, shopTitle, giftShopItem, shopItem } from './shop.js';
import {
  renderHomeAgentSummary,
  renderPinnedAgents
} from "./pinned-agents.js";
import { stocks, lessons, units, defaultLeagues, joinableLeagues, rules, levels } from './data.js';
import { cleanCompleted, isChallengeUnlocked, playRound, validatePicks, earnedBadges, qatarDateKey, nextLockTime, formatCountdown, makeInviteCode, validateLeagueName, filterStocks, gradeQuiz } from './model.js';
import { sanitizeEngagement, getProgress, getQatarGreeting, validateAuth, nameFromEmail } from './engagement.js';
import { icon, logo } from './icons.js';
import { esc, initials, renderHome, renderLearn, renderPlayer, renderMarkets, renderStock, stockRows, renderCompete, renderReasonForm, renderLeaderboard } from './views.js';
import { renderLogin, renderNotifications, renderProfile } from './engagement-views.js';
import { renderAgents, agentReply } from './agents.js';
import {
  renderQseMarket,
  renderQseRows
} from "./qse-market.js";
import {
  getPortfolio,
  getStocks,
  buyStock,
  sellStock,
  askMusaid,
  getPinnedAgents,
  pinStock,
  unpinStock,
  chatWithStockAgent,
  researchStock,
  accountsAreEnabled,
  hasSession,
  signUp,
  logIn,
  logOut,
  getChallenge,
  saveChallengeEntry,
  sessionUser,
  requestPasswordReset,
  resetPassword,
  getMyProgress,
  saveMyProgress,
  getLeaderboard,
  createLeague as createLiveLeague,
  joinLeague as joinLiveLeague,
  leaveLeague as leaveLiveLeague,
  getPresence,
} from "./api.js";
import { startTour, isTourActive, tourDone } from './tour.js';
import { renderCommunity, attachCommunity, leaveCommunity, fetchUnread } from "./community.js";
import { renderLiveLeaderboard, homeBoardRows } from "./live-board.js";
import { renderHomeMarket } from "./home-market.js";
import { renderTutor, attachTutor, leaveTutor, setTutorTopic } from "./tutor.js";
import { renderEscape, attachEscape, leaveEscape } from "./escape.js";
import { renderGamifiedHome } from "./home-dashboard.js";

import { renderPortfolio } from "./portfolio.js";
import { renderLiveCompete, renderLiveReasonForm, challengeStocks, dayLabel } from "./compete-live.js";

const STORAGE_KEY = 'namaa-orange-v1';
/* Event mode (table laptops and iPads): open the site once with ?event=1 to turn it on,
 * ?event=0 to turn it off. Shows a "New guest" button, and guests' progress stays on the
 * device instead of being saved to the logged-in team account. */
const EVENT_KEY = 'numu-event-mode';
const eventMode = (() => {
  try {
    const q = new URLSearchParams(location.search).get('event');
    if (q === '1') localStorage.setItem(EVENT_KEY, '1');
    if (q === '0') localStorage.removeItem(EVENT_KEY);
    return localStorage.getItem(EVENT_KEY) === '1';
  } catch { return false; }
})();
const PROFILE_KEY = 'namaa-engagement-v1';
const SESSION_KEY = 'namaa-session-v2';

const routes = [
  'home',
  'learn',
  'tutor',
  'escape',
  'markets',
  'portfolio',
  'compete',
  'leaderboard',
  'community',
  'shop',
  'agents'
];

const nav = [
  ['home', 'Home', 'home'],
  ['learn', 'Learn', 'book'],
  ['tutor', 'Tutor', 'video'],
  ['escape', 'Escape room', 'unlock'],
  ['markets', 'Markets', 'chart'],
  ['portfolio', 'Portfolio', 'wallet'],
  ['compete', 'Compete', 'target'],
  ['leaderboard', 'Leaderboard', 'trophy'],
  ['community', 'Community', 'chat'],
  ['shop', 'Shop', 'gift'],
  ['agents', 'Agents', 'sparkles']
];

const freshChallenge = (round, completed) => ({ round, mode: isChallengeUnlocked(completed) ? 'ranked' : 'practice', picks: [], reasons: {}, status: 'open', result: null, reviewed: false });
const defaultState = () => ({ completedLessons: [], perfectLessons: [], activityDays: [], events: [], history: [], leagues: structuredClone(defaultLeagues), challenge: freshChallenge(1, []), levelSeen: 1 });

let state = loadState();
let wallet = null;
let walletError = "";

let pinnedAgents = [];
let pinnedAgentsLoading = false;
let pinnedAgentsError = "";

let selectedPinnedSymbol = null;

let pinnedChats = {};

// Daily challenge with real prices (when accounts are on).
let liveChallenge = null;
let liveChallengeLoading = false;
let liveChallengeError = "";
let liveDraft = [];
let liveDraftReasons = {};
let liveEditing = false;

let marketStocks = [];
let marketError = "";
let marketLoading = false;

let stockResearch = {};
let researchLoading = {};
let researchErrors = {};


async function generateStockResearch(symbol) {
  if (researchLoading[symbol]) return;

  researchLoading[symbol] = true;
  researchErrors[symbol] = "";
  render();

  try {
    const result = await researchStock(symbol);

    stockResearch[symbol] = {
      report: result.report,
      updatedAt: new Date().toISOString()
    };

  } catch (error) {
    researchErrors[symbol] = error.message;
    console.error("Research failed:", symbol, error);

  } finally {
    researchLoading[symbol] = false;
    render();
  }
}


// Agents write their own reports: every morning on the server (morning-reports.yml),
// and right away for a newly pinned stock that has no report yet. No button needed.
const autoResearched = new Set();
function autoResearch() {
  if (session !== 'app') return;
  for (const agent of pinnedAgents) {
    const s = agent.symbol;
    if (agent.latest_report || stockResearch[s] || researchLoading[s] || autoResearched.has(s)) continue;
    autoResearched.add(s);
    generateStockResearch(s);
  }
}

async function loadPinnedAgents() {
  pinnedAgentsLoading = true;
  pinnedAgentsError = "";

  try {
    const result = await getPinnedAgents();
    pinnedAgents = result.agents || [];

    if (
      !pinnedAgents.some(
        agent => agent.symbol === selectedPinnedSymbol
      )
    ) {
      selectedPinnedSymbol = pinnedAgents[0]?.symbol || null;
    }

  } catch (error) {
    pinnedAgentsError = error.message;
    console.error("Unable to load agents:", error);

  } finally {
    pinnedAgentsLoading = false;
  }
  autoResearch();

  if (
    session === "app" &&
    ["home", "portfolio", "agents"].includes(route())
  ) {
    render();
  }
}



async function loadMarketStocks() {
  marketLoading = true;
  marketError = "";

  try {
    const result = await getStocks();

    marketStocks = Array.isArray(result)
      ? result
      : Array.isArray(result?.stocks)
        ? result.stocks
        : [];

    console.log("QSE stocks loaded:", marketStocks.length);

  } catch (error) {
    marketStocks = [];
    marketError = error.message;
    console.error("Unable to load QSE stocks:", error);

  } finally {
    marketLoading = false;
  }

  if (
    ["home", "markets"].includes(route()) &&
    session === "app"
  ) {
    render();
  }
}

async function loadLiveChallenge() {
  liveChallengeLoading = true;
  liveChallengeError = "";

  try {
    liveChallenge = await getChallenge();
    syncLiveResults();
  } catch (error) {
    liveChallengeError = error.message;
  } finally {
    liveChallengeLoading = false;
  }

  if (route() === "compete" && session === "app") render();
}

// Scored rounds feed the same points, history and badges as before, once each.
function syncLiveResults() {
  if (!Array.isArray(state.liveSynced)) state.liveSynced = [];
  let changed = false;

  for (const e of [...(liveChallenge?.past || [])].reverse()) {
    if (e.status !== "scored" || state.liveSynced.includes(e.session_date)) continue;

    state.history.push({
      round: e.session_date,
      mode: e.mode,
      picks: [...e.picks],
      myReturn: e.return_pct,
      rank: e.rank ?? 1,
      fieldSize: e.field_size ?? 1,
      percentile: e.percentile ?? 1,
      placement: e.placement,
      points: e.points,
      diversified: e.diversified,
      reviewed: false,
      at: new Date().toISOString()
    });

    if (e.mode === "ranked" && e.points > 0) {
      award("challenge", `Round ${dayLabel(e.session_date, "short")}`, e.points);
    }

    state.liveSynced.push(e.session_date);
    changed = true;
  }

  if (changed) persist();
}

function loadCompete() {
  if (!marketStocks.length) loadMarketStocks();
  loadLiveChallenge();
}

async function loadWallet() {
  try {
    walletError = "";
    wallet = await getPortfolio();
  } catch (error) {
    walletError = error.message;
  }

  if (route() === "portfolio" && session === "app") {
    render();
  }
}
let engagement = load(PROFILE_KEY, sanitizeEngagement);
const REMEMBER_KEY = 'numu-remember-v1';
let session = (() => { try { return sessionStorage.getItem(SESSION_KEY) === 'app' || localStorage.getItem(REMEMBER_KEY) === 'yes' ? 'app' : 'login'; } catch { return 'login'; } })();
let auth = { mode: 'login', errors: {}, values: {}, notice: '', showPassword: false };
// Coming back from a password-reset email: Supabase puts a short-lived session
// (or an error) in the URL hash. Read it, then wipe it from the address bar.
let recovery = null;
(() => {
  const hash = new URLSearchParams(location.hash.slice(1));
  const fromReset = new URLSearchParams(location.search).has('reset');
  if (!fromReset && !hash.get('type') && !hash.get('error_description')) return;
  if (hash.get('type') === 'recovery' && hash.get('access_token')) {
    recovery = { access_token: hash.get('access_token'), refresh_token: hash.get('refresh_token') || '' };
    session = 'login';
    auth = { mode: 'reset', errors: {}, values: {}, notice: '', showPassword: false };
  } else if (fromReset || hash.get('error_description')) {
    session = 'login';
    auth = { mode: 'forgot', errors: {}, values: {}, notice: '', showPassword: false,
      error: 'That reset link has expired or was already used. Ask for a new one below.' };
  }
  history.replaceState(null, '', location.pathname);
})();
// True once the server reports real accounts (Supabase) are set up.
let liveAccounts = false;
const ui = { sector: 'all', query: '', sort: 'name', pickSector: 'all', pickQuery: '', pickSort: 'name', scope: 'everyone', period: 'week', agent: 'tutor', chats: {} };
let player = null, modalTrigger = null, toastTimer;
const root = document.querySelector('#app');
const overlay = document.querySelector('#overlay-root');

function load(key, clean) { try { return clean(JSON.parse(localStorage.getItem(key))); } catch { return clean(null); } }
function loadState() {
  try { return cleanState(JSON.parse(localStorage.getItem(STORAGE_KEY))); } catch { return defaultState(); }
}
function cleanState(saved) {
  const base = defaultState();
  try {
    if (!saved || typeof saved !== 'object') return base;
    const s = { ...base, ...saved };
    s.completedLessons = cleanCompleted(s.completedLessons);
    s.perfectLessons = cleanCompleted(s.perfectLessons);
    for (const k of ['activityDays', 'events', 'history', 'leagues']) if (!Array.isArray(s[k])) s[k] = base[k];
    if (!s.challenge || !Array.isArray(s.challenge.picks)) s.challenge = base.challenge;
    // Saved before level-up rewards existed: start counting from the current level.
    if (!Number.isInteger(s.levelSeen) || s.levelSeen < 1) s.levelSeen = getProgress(s).level.number;
    return s;
  } catch { return base; }
}
function persist() {
  checkLevelUp();
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); localStorage.setItem(PROFILE_KEY, JSON.stringify(engagement)); }
  catch { toast('Browser storage is off, so progress lasts for this visit only.'); }
  if (liveAccounts && progressSynced && hasSession() && !eventMode) {
    clearTimeout(progressTimer);
    progressTimer = setTimeout(pushProgress, 300);
  }
}

/* ---------- Progress saved to the account (follows you to any device) ---------- */
const OWNER_KEY = 'numu-progress-owner';
let progressSynced = false, progressTimer = null;
function pushProgress() {
  const p = progress();
  return saveMyProgress(state, { xp: p.xp, lessons: p.completedCount, streak: p.streak, level: p.level.name })
    .then(() => { if (route() === 'leaderboard' || route() === 'home') loadBoard(true); else homeBoard.stale = true; })
    .catch(() => {});
}
/** After logging in: load the account's saved progress, or save this browser's progress to it. */
async function syncProgress(user, attempt = 0) {
  if (!user?.id || eventMode) return;
  progressSynced = false;
  try {
    const { progress: saved } = await getMyProgress();
    let owner = null;
    try { owner = localStorage.getItem(OWNER_KEY); } catch {}
    if (saved && Array.isArray(saved.events)) {
      state = cleanState(saved);              // the account is the source of truth
    } else if (owner !== user.id) {
      // New account, and this browser's progress was made by a guest or someone else:
      // start at 0 so every point on the real leaderboard was earned on this account.
      state = defaultState();
    }
    try { localStorage.setItem(OWNER_KEY, user.id); } catch {}
    progressSynced = true;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
    await pushProgress();
    if (session === 'app') render();
  } catch {
    progressSynced = false;                    // server busy or not set up: keep playing locally, try again
    if (attempt < 4 && hasSession()) setTimeout(() => syncProgress(user, attempt + 1), 4000 * (attempt + 1));
  }
}

/* ---------- Real leaderboard + community badge ---------- */
let liveBoard = { data: null, loading: false, error: '', key: '' };
let homeBoard = { data: null, loading: false };
let communityUnread = 0;
async function loadBoard(quiet = false) {
  if (!liveAccounts || session !== 'app' || !hasSession()) return;
  const r = route();
  if (r === 'home') {
    if (homeBoard.loading) return;
    homeBoard.loading = true;
    try { homeBoard.data = await getLeaderboard('week'); homeBoard.stale = false; } catch {} finally { homeBoard.loading = false; }
    if (route() === 'home') render();
    return;
  }
  if (r !== 'leaderboard') return;
  const scope = ui.scope === 'everyone' ? null : ui.scope;
  const key = `${ui.period}|${scope}`;
  if (liveBoard.key !== key) { liveBoard.data = null; liveBoard.key = key; }
  if (!quiet && !liveBoard.data) render();
  liveBoard.loading = true;
  try {
    const data = await getLeaderboard(ui.period, scope);
    if (liveBoard.key === key) { liveBoard.data = data; liveBoard.error = ''; }
    if (scope && data.league !== scope) ui.scope = 'everyone';
  } catch (error) {
    liveBoard.error = error.message;
  } finally { liveBoard.loading = false; }
  if (route() === 'leaderboard') render();
}
/** Your own row uses the points on this device, so it moves the moment you earn them. */
function withMyPoints(data, period) {
  if (!data?.rows?.length || !progressSynced || eventMode) return data;
  const p = progress();
  const mine = period === 'season' ? p.season : p.week;
  let changed = false;
  const rows = data.rows.map(r => {
    if (!r.is_you || (r.points === mine && r.lessons === p.completedCount)) return r;
    changed = true;
    return { ...r, points: mine, lessons: p.completedCount, streak: p.streak, level: p.level.name, xp: p.xp, online: true };
  });
  if (!changed) return data;
  rows.sort((a, b) => b.points - a.points || b.xp - a.xp);
  return { ...data, rows: rows.map((r, i) => ({ ...r, rank: i + 1 })) };
}
// Other players' points: refresh every 15 seconds while the board is on screen.
setInterval(() => {
  if (liveAccounts && session === 'app' && hasSession() && !document.hidden && ['home', 'leaderboard'].includes(route())) loadBoard(true);
}, 15000);

function setUnread(n) {
  if (n == null || n === communityUnread) return;
  communityUnread = n;
  document.querySelectorAll('a.nav-link[href="#community"]').forEach(a => {
    a.querySelector('.nav-badge')?.remove();
    if (n) a.insertAdjacentHTML('beforeend', `<span class="nav-badge" aria-label="${n} unread">${n > 99 ? '99+' : n}</span>`);
  });
}
setInterval(() => {
  if (liveAccounts && session === 'app' && hasSession() && route() !== 'community' && !document.hidden) fetchUnread().then(setUnread);
}, 30000);

/* ---------- Live "online now" counter (accounts seen in the last 2 minutes) ---------- */
let presence = null;
function presencePill() {
  if (!liveAccounts || !presence) return '';
  const names = presence.names.map(n => n.you ? `${n.name} (you)` : n.name).join(', ');
  const more = presence.online > presence.names.length ? ` and ${presence.online - presence.names.length} more` : '';
  return `<a href="#community" class="online-pill" title="Online now: ${esc(names + more)}" aria-label="${presence.online} ${presence.online === 1 ? 'person' : 'people'} online now. ${presence.players} players on NUMU."><i aria-hidden="true"></i><strong>${presence.online}</strong><span>online</span></a>`;
}
async function loadPresence() {
  if (!liveAccounts || session !== 'app' || !hasSession() || document.hidden) return;
  try { presence = await getPresence(); } catch { return; }
  const slot = document.querySelector('.top-actions');
  if (!slot) return;
  slot.querySelector('.online-pill')?.remove();
  slot.insertAdjacentHTML('afterbegin', presencePill());
}
setInterval(loadPresence, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadPresence(); });
function route() { const r = location.hash.slice(1); return routes.includes(r) ? r : 'home'; }
const progress = () => getProgress(state);
const you = p => ({ name: engagement.name, xp: p.xp, lessons: p.completedCount, week: p.week, season: p.season });
function markActive() { const d = qatarDateKey(); if (!state.activityDays.includes(d)) state.activityDays.push(d); }
function award(type, label, points) { if (points > 0) state.events.push({ type, label, points, at: new Date().toISOString() }); }

/* ---------- Level up: pop-up + prize (bonus points and a free shop reward) ---------- */
const LEVEL_REWARDS = {
  2: { bonus: 25, item: 'sprout-frame' },
  3: { bonus: 50, item: 'explorer-title' },
  4: { bonus: 75, item: 'mint-theme' },
  5: { bonus: 100, item: 'gold-frame' },
};
let levelUps = [];
function checkLevelUp() {
  const level = getProgress(state).level;
  if (!Number.isInteger(state.levelSeen) || state.levelSeen < 1) state.levelSeen = level.number;
  if (level.number <= state.levelSeen) return;
  for (let n = state.levelSeen + 1; n <= level.number; n++) {
    const reward = LEVEL_REWARDS[n] || { bonus: 25 * n };
    award('level-up', `Reached level ${n}: ${levels[n - 1].name}`, reward.bonus);
    const gift = reward.item && giftShopItem(state, reward.item) ? shopItem(reward.item) : null;
    levelUps.push({ number: n, name: levels[n - 1].name, bonus: reward.bonus, gift, next: levels[n] || null });
  }
  state.levelSeen = level.number;
}
function showLevelUp() {
  if (!levelUps.length || session !== 'app' || overlay.innerHTML || isTourActive()) return;
  const up = levelUps.shift();
  const pieces = Array.from({ length: 36 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--d:${(i % 9) * 0.12}s;--h:${[152, 42, 200, 340, 28, 268][i % 6]}"></i>`).join('');
  openModal(`Level ${up.number} unlocked!`, `<div class="levelup">
    <div class="levelup-confetti" aria-hidden="true">${pieces}</div>
    <div class="levelup-badge" aria-hidden="true"><span>${up.number}</span></div>
    <p class="levelup-kicker">You're now</p>
    <h3 class="levelup-name">${esc(up.name)}</h3>
    <p class="levelup-lede">Your lessons paid off. Here's your prize:</p>
    <ul class="levelup-prizes">
      <li><span aria-hidden="true">✦</span><div><strong>+${up.bonus} bonus Season points</strong><small>Already on the leaderboard and in your Rewards shop.</small></div></li>
      ${up.gift ? `<li><span aria-hidden="true">${up.gift.icon}</span><div><strong>Free reward: ${esc(up.gift.name)}</strong><small>${esc(up.gift.detail)}</small></div></li>` : ''}
    </ul>
    ${up.next ? `<p class="levelup-next">Next level: <strong>${esc(up.next.name)}</strong> at ${up.next.min} XP.</p>` : '<p class="levelup-next">That is the top level. You are a NUMU Mentor!</p>'}
    <div class="levelup-actions">
      ${up.gift ? `<button class="btn btn-primary" data-action="levelup-equip" data-id="${up.gift.id}">Use my ${esc(up.gift.name)}</button>` : ''}
      <button class="btn ${up.gift ? 'btn-ghost' : 'btn-primary'}" data-action="close-modal">Keep going</button>
    </div></div>`, 'levelup-modal');
}

function renderLiveCompeteView(p) {
  const unitStart = p.units[0];
  const gate = !p.challengeUnlocked
    ? `<section class="gate"><div class="gate-icon">${icon('lock', 26)}</div><div><h2>Ranked rounds unlock after Start here</h2><p>${unitStart.finished} of ${unitStart.total} lessons done. Until then, play practice rounds. They don’t count on the leaderboard.</p><div class="bar light"><span style="width:${unitStart.finished / unitStart.total * 100}%"></span></div></div>${p.nextLesson ? `<button class="btn btn-primary" data-action="open-lesson" data-id="${p.nextLesson.id}">Continue Start here</button>` : ''}</section>`
    : '';
  const lock = nextLockTime();
  return renderLiveCompete({
    live: liveChallenge,
    loading: liveChallengeLoading,
    error: liveChallengeError,
    list: challengeStocks(marketStocks),
    ui,
    draft: liveDraft,
    editing: liveEditing,
    practice: !p.challengeUnlocked,
    gate,
    lock: { left: formatCountdown(lock - new Date()) },
    reviewed: date => !!state.history.find(h => h.round === date)?.reviewed,
    dayChanges: liveChallenge?.latest_changes || {}
  });
}

/* ---------- Render ---------- */
function render() {
  if (session !== 'app') { document.title = 'Welcome to NUMU'; root.innerHTML = renderLogin(engagement, { ...auth, live: liveAccounts }); return; }
  const r = route(), p = progress();
  applyShopCosmetics(state);
  document.title = `${nav.find(n => n[0] === r)[1]} · NUMU`;
  const page = r === 'home' ? renderGamifiedHome(state, p, {
        name: engagement.name,
        greeting: getQatarGreeting(),
        you: you(p),
        liveRows: liveAccounts ? homeBoardRows({ data: withMyPoints(homeBoard.data, 'week') }) : null,
        liveLoading: liveAccounts && !homeBoard.data
      }) +
      renderHomeAgentSummary(
        pinnedAgents,
        pinnedAgentsLoading,
        pinnedAgentsError,
        stockResearch,
        researchLoading,
        researchErrors
      )
    : r === 'shop' ? renderShop(state, p.season, engagement.name)
    : r === 'learn' ? renderLearn(state, p)
    : r === 'tutor' ? renderTutor()
    : r === 'escape' ? renderEscape()
    : r === 'community' ? (liveAccounts ? renderCommunity() : `<section class="panel cm-disabled">${icon('chat', 34)}<h2>Community needs real accounts</h2><p>Chat with other NUMU players once accounts are switched on for this site.</p></section>`)
    : r === 'markets' ? renderQseMarket(marketStocks, ui, marketLoading, marketError, stocks)
    : r === 'portfolio' ? renderPortfolio(wallet, walletError, pinnedAgents)
    : r === 'compete' ? (liveAccounts ? renderLiveCompeteView(p) : renderCompete(state, p, ui))
    : r === 'agents'
      ? renderAgents(state, ui) +
        renderPinnedAgents(
          pinnedAgents,
          selectedPinnedSymbol,
          pinnedChats,
          pinnedAgentsLoading,
          pinnedAgentsError,
          stockResearch,
          researchLoading,
          researchErrors
        )
    : liveAccounts ? renderLiveLeaderboard({ ...liveBoard, data: withMyPoints(liveBoard.data, ui.period) }, ui)
    : renderLeaderboard(state, p, ui, you(p));
  const links = mobile => nav.filter(([id]) => !(mobile && id === 'tutor')).map(([id, label, ic]) => `<a href="#${id}" class="nav-link ${r === id ? 'is-active' : ''}" ${r === id ? 'aria-current="page"' : ''}>${icon(ic, mobile ? 22 : 20)}<span>${mobile && id === 'escape' ? 'Escape' : label}</span>${id === 'compete' && !p.challengeUnlocked && !mobile ? icon('lock', 14) : ''}${id === 'community' && communityUnread ? `<span class="nav-badge" aria-label="${communityUnread} unread">${communityUnread > 99 ? '99+' : communityUnread}</span>` : ''}</a>`).join('');
  root.innerHTML = `<div class="shell">
    <aside class="sidebar"><a class="brand" href="#home" aria-label="NUMU home">${logo()}
      </a>
      <nav class="side-nav" aria-label="Main">${links(false)}</nav>
      <div class="side-bottom"><button class="level-card" data-action="profile"><span class="avatar">${esc(initials(engagement.name))}</span><span><strong>${esc(engagement.name)}</strong><small>Level ${p.level.number}, ${esc(shopTitle(state, p.level.name))}</small></span></button>
      <a href="#shop" class="points-card" title="Spend your Season points in the Shop"><span>Season points</span><strong>${shopBalance(state, p.season).toLocaleString('en-US')}</strong></a>
      <p class="side-note">${icon('globe', 14)} Qatar Stock Exchange</p></div></aside>
    <div class="main-col"><header class="topbar"><a class="mobile-brand" href="#home" aria-label="NUMU home">${logo()}
      </a>
      <div class="top-actions">${presencePill()}${eventMode ? `<button class="tour-btn guest-btn" data-action="new-guest" aria-label="Start fresh for a new guest">${icon('refresh', 18)}<span>New guest</span></button>` : ''}<button class="tour-btn" data-action="tour" aria-label="Start the tutorial">${icon('route', 18)}<span>Tutorial</span></button><span class="streak" title="Day streak">${icon('flame', 18)} ${p.streak}</span><button class="icon-btn" data-action="notifications" aria-label="Notifications">${icon('bell', 20)}</button><button class="avatar" data-action="profile" aria-label="Your profile">${esc(initials(engagement.name))}</button></div></header>
      <main id="main" tabindex="-1" class="page page-${r}">${page}</main>
      <footer class="foot">${liveAccounts ? 'NUMU is a learning demo. Sample prices, no real trading.' : 'NUMU is a learning demo. Sample prices, fictional players, no real trading.'}</footer></div>
    <nav class="bottom-nav" aria-label="Main">${links(true)}</nav></div>`;
  if (r === 'tutor') attachTutor(document.getElementById('tutor-slot'));
  if (r === 'escape') attachEscape(document.getElementById('escape-slot'), { onWin: escapeWon });
  if (r === 'community' && liveAccounts) {
    const u = sessionUser();
    attachCommunity(document.getElementById('community-slot'), { me: { id: u?.id, name: u?.name || engagement.name }, toast, onUnread: setUnread });
  }
  maybeAutoTour();
  if (levelUps.length) setTimeout(showLevelUp, 400);
}

/** Event mode: wipe this device's progress and start the tour for the next guest.
 *  The team account stays logged in; its saved progress is never touched. */
function newGuest() {
  if (!confirm('Start fresh for the next guest? This clears the progress on this device.')) return;
  if (overlay.innerHTML) closeModal();
  leaveTutor(); leaveEscape(); leaveCommunity();
  state = defaultState();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    ['numu-tour-done', 'numu-community-channel'].forEach(k => localStorage.removeItem(k));
  } catch {}
  location.hash = 'home';
  render();
  toast('Ready for a new guest.');
  setTimeout(() => startTour(), 300);
}

/** Start the tutorial by itself the first time someone reaches the app in this browser,
 *  or every time with ?tour=1 in the address (for guest laptops and iPads at events). */
let tourChecked = false;
function maybeAutoTour() {
  if (tourChecked || isTourActive() || (liveAccounts && !hasSession())) return;
  tourChecked = true;
  let forced = false;
  try { forced = new URLSearchParams(location.search).get('tour') === '1'; } catch {}
  if (forced || !tourDone()) setTimeout(() => { if (session === 'app' && !isTourActive()) startTour(); }, 700);
}

/** Escape room finished: points (only when beaten on the clock), best time, badge. */
function escapeWon({ room, points, seconds, hints, practice }) {
  state.escapes = state.escapes && typeof state.escapes === 'object' ? state.escapes : {};
  const prev = state.escapes[room];
  let got = 0;
  if (!practice) {
    const first = !prev || prev.practice;
    got = first ? points : Math.round(points / 4);
    award('escape', first ? 'Escaped the Karak Shop Office' : 'Escaped the Karak Shop Office again', got);
    state.escapes[room] = { best: Math.min(prev?.best ?? Infinity, seconds), hints, practice: false, at: new Date().toISOString() };
  } else if (!prev) {
    state.escapes[room] = { best: null, hints, practice: true, at: new Date().toISOString() };
  }
  markActive();
  persist();
  render();
  toast(practice ? 'Escaped in practice mode.' : `You escaped! +${got} points.`);
  return got;
}

/* ---------- Modals ---------- */
function openModal(title, html, cls = '') {
  if (!overlay.innerHTML) modalTrigger = document.activeElement;
  overlay.innerHTML = `<div class="backdrop"><section class="modal ${cls}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-head"><h2 id="modal-title">${esc(title)}</h2><button class="icon-btn" data-action="close-modal" aria-label="Close">${icon('close', 20)}</button></header><div class="modal-body">${html}</div></section></div>`;
  document.body.classList.add('modal-open'); root.inert = true;
  (overlay.querySelector('.modal-body button:not([disabled]), .modal-body input') || overlay.querySelector('button'))?.focus();
}
function closeModal() {
  overlay.innerHTML = ''; player = null; document.body.classList.remove('modal-open'); root.inert = false;
  if (modalTrigger?.isConnected) modalTrigger.focus(); else document.querySelector('#main')?.focus({ preventScroll: true });
  if (levelUps.length) setTimeout(showLevelUp, 250);
}
function openLesson(id) {
  const l = lessons.find(x => x.id === id);
  if (!l) return;
  player = { lessonId: id, step: 0, answers: [], checked: [], alreadyDone: state.completedLessons.includes(id), unlockedNow: false };
  openModal(l.title, `<div id="player">${renderPlayer(player, state, false)}</div>`, 'player-modal');
}
function drawPlayer() {
  const el = overlay.querySelector('#player');
  if (!el) return;
  el.innerHTML = renderPlayer(player, state, player.unlockedNow);
  el.querySelector('.option:not([disabled]), .player-actions .btn-primary, .player-actions button')?.focus();
}
function finishLesson() {
  const l = lessons.find(x => x.id === player.lessonId);
  const { perfect } = gradeQuiz(l.quiz, player.answers);
  const before = isChallengeUnlocked(state.completedLessons);
  if (!state.completedLessons.includes(l.id)) { state.completedLessons.push(l.id); award('lesson', l.title, rules.lessonXp); }
  if (perfect && !state.perfectLessons.includes(l.id)) { state.perfectLessons.push(l.id); award('lesson', `${l.title} (perfect)`, rules.perfectBonus); }
  markActive();
  player.unlockedNow = !before && isChallengeUnlocked(state.completedLessons);
  if (player.unlockedNow && state.challenge.status === 'open') state.challenge.mode = 'ranked';
  persist(); render();
}

/* ---------- Toast ---------- */
function toast(msg) {
  const el = document.querySelector('#toast');
  clearTimeout(toastTimer);
  el.innerHTML = `${icon('check', 16)}<span>${esc(msg)}</span>`; el.classList.add('visible');
  toastTimer = setTimeout(() => el.classList.remove('visible'), 2800);
}

/* ---------- Login ---------- */
// Reads the visible auth form. The password is only used for validation and is never stored.
function readAuthForm() {
  const f = document.querySelector('#login-form, #signup-form');
  if (!f) return {};
  const d = new FormData(f);
  return { name: String(d.get('name') ?? ''), email: String(d.get('email') ?? ''), password: String(d.get('password') ?? ''), agree: d.get('agree') === 'on', remember: d.get('remember') === 'on' };
}

/* ---------- Agents ---------- */


async function askAgent(text) {
  const msg = String(text || '').trim();
  if (!msg) return;

  const id = ui.agent;
  const chat = (ui.chats[id] ||= []);

  // Get previous conversation BEFORE adding the new question
  const history = chat
    .filter(m => !m.typing && typeof m.text === 'string')
    .slice(-10)
    .map(m => ({
      role: m.from === 'you' ? 'user' : 'assistant',
      content: m.text
    }));

  const pending = { from: 'agent', typing: true };

  chat.push(
    { from: 'you', text: msg },
    pending
  );

  drawChat();

  try {
    if (id === 'tutor') {
      // Real OpenAI-powered Musa'id
      const language = /[\u0600-\u06FF]/.test(msg)
        ? 'ar'
        : 'en';

      // Send the question AND previous conversation
      const response = await askMusaid(
        msg,
        language,
        history
      );
      Object.assign(pending, {
        typing: false,
        text: response.answer
      });

    } else {
      // Other agents still use demo responses
      const reply = agentReply(id, msg, state);

      Object.assign(pending, {
        typing: false,
        ...reply
      });
    }

  } catch (error) {
    Object.assign(pending, {
      typing: false,
      text: "Musa'id is temporarily unavailable. Please try again."
    });

    console.error('Agent request failed:', error);
  }

  drawChat();
}

function drawChat() {
  if (route() !== 'agents') return;
  render();
  const log = document.querySelector('#chat-log'); if (log) log.scrollTop = log.scrollHeight;
  document.querySelector('#agent-text')?.focus({ preventScroll: true });
}

/* ---------- Actions ---------- */
function togglePick(t) {
  const ch = state.challenge;
  if (ch.status !== 'open') return;
  if (ch.picks.includes(t)) { ch.picks = ch.picks.filter(x => x !== t); delete ch.reasons[t]; }
  else if (ch.picks.length >= 3) { toast('You have three picks. Remove one to swap.'); return; }
  else ch.picks.push(t);
  persist();
}
function refreshAfterPick(t, fromModal) {
  const focusSel = `[data-action="toggle-pick"][data-id="${t}"]`;
  render();
  if (fromModal) { const st = stocks.find(s => s.ticker === t); openModal(st.name, renderStock(st, state), 'stock-modal'); }
  else document.querySelector(focusSel)?.focus({ preventScroll: true });
}

document.addEventListener('click', async e => {
  if (e.target.classList.contains('backdrop')) { closeModal(); return; }
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const { action: a, id } = b.dataset;
  const ch = state.challenge;
  if (a === 'shop-buy') {
    const result = buyShopItem(state, id, progress().season);
    if (result.ok) persist();
    render(); toast(result.message);
    return;
  }
  else if (a === 'shop-equip') {
    const result = equipShopItem(state, id);
    if (result.ok) persist();
    render(); toast(result.message);
    return;
  }
  else if (a === 'shop-unequip') {
    const result = unequipShopCategory(state, id);
    if (result.ok) persist();
    render(); toast(result.message);
    return;
  }
  else if (a === 'close-modal') closeModal();
  else if (a === 'levelup-equip') { const r = equipShopItem(state, id); persist(); closeModal(); render(); toast(r.message); }
  else if (a === 'goto') { closeModal(); location.hash = id; }
  else if (a === 'open-lesson') openLesson(id);
  else if (a === 'tutor-topic') { setTutorTopic(id); closeModal(); location.hash = 'tutor'; }
  else if (a === 'player-next') { player.step += 1; const l = lessons.find(x => x.id === player.lessonId); if (player.step === l.cards.length + l.quiz.length) finishLesson(); drawPlayer(); }
  else if (a === 'player-back') { player.step = Math.max(0, player.step - 1); drawPlayer(); }
  else if (a === 'choose') { const l = lessons.find(x => x.id === player.lessonId); player.answers[player.step - l.cards.length] = Number(b.dataset.index); drawPlayer(); }
  else if (a === 'check-answer') { const l = lessons.find(x => x.id === player.lessonId); player.checked[player.step - l.cards.length] = true; drawPlayer(); }
  else if (a === 'pin-agent') {
    const symbol = id.trim().toUpperCase();

    // Prevent repeated clicks while the request runs.
    b.disabled = true;

    try {
      const isPinned = pinnedAgents.some(
        agent => agent.symbol === symbol
      );

      if (isPinned) {
        await unpinStock(symbol);
        toast(`${symbol} agent unpinned.`);
      } else {
        await pinStock(symbol);
        toast(`${symbol} agent pinned. It's writing its first report now.`);
      }

      const result = await getPinnedAgents();
      pinnedAgents = result.agents;

      render();
      autoResearch();

    } catch (error) {
      b.disabled = false;
      toast(error.message);
    }

    return;
  }
  else if (a === 'stock') { state.viewedCompanies = [...new Set([...(state.viewedCompanies || []), id])]; persist(); const st = stocks.find(s => s.ticker === id); openModal(st.name, renderStock(st, state), 'stock-modal'); }
  else if (a === 'qse-stock') {
    const stock = marketStocks.find(s => s.symbol === id);

    if (!stock) {
      toast('Stock not found.');
      return;
    }
    state.viewedCompanies = [...new Set([...(state.viewedCompanies || []), stock.symbol])];
    persist();

    const price = Number(stock.price).toFixed(3);

    openModal(stock.company, `
      <div class="stock-details">

        <div class="stock-detail-top">
          <span class="ticker-mark">
            ${esc(stock.symbol)}
          </span>

          <div>
            <p class="muted">${esc(stock.symbol)}</p>
            <p class="big-price">QAR ${price}</p>
          </div>
        </div>

        <p class="fine">
          Snapshot price only. No real trading.
        </p>

        <form id="portfolio-trade-form">
          <input
            type="hidden"
            name="symbol"
            value="${esc(stock.symbol)}"
          >

          <label for="trade-quantity">
            Number of shares
          </label>

          <input
            id="trade-quantity"
            type="number"
            name="quantity"
            min="1"
            step="1"
            value="1"
            required
          >

          <div class="page-actions" style="margin-top:20px">
            <button
              class="btn btn-primary"
              type="submit"
              name="side"
              value="buy"
            >
              Buy shares
            </button>

            <button
              class="btn btn-ghost"
              type="submit"
              name="side"
              value="sell"
            >
              Sell shares
            </button>
          </div>
        </form>

      </div>
    `, 'stock-modal');
  }

  else if (a === 'toggle-pick') { togglePick(id); refreshAfterPick(id, b.dataset.from === 'modal'); }
  else if (a === 'market-sector') { ui.sector = id; render(); document.querySelector(`[data-action="market-sector"][data-id="${id}"]`)?.focus(); }
  else if (a === 'pick-sector') { ui.pickSector = id; render(); document.querySelector(`[data-action="pick-sector"][data-id="${id}"]`)?.focus(); }
  else if (a === 'review-picks') { const v = validatePicks(ch.picks); if (!v.valid) { toast(v.error); return; } openModal('Why these three?', renderReasonForm(state), 'reason-modal'); }
  else if (a === 'edit-picks') { ch.status = 'open'; persist(); render(); }
  else if (a === "generate-stock-research") {
    await generateStockResearch(id);
  }
  else if (a === 'live-toggle-pick') {
    if (liveDraft.includes(id)) liveDraft = liveDraft.filter(x => x !== id);
    else if (liveDraft.length >= 3) { toast('You have three picks. Remove one to swap.'); return; }
    else liveDraft = [...liveDraft, id];
    render();
    document.querySelector(`[data-action="live-toggle-pick"][data-id="${id}"]`)?.focus({ preventScroll: true });
  }
  else if (a === 'live-pick-sector') { ui.livePickSector = id; render(); document.querySelector(`[data-action="live-pick-sector"][data-id="${id}"]`)?.focus(); }
  else if (a === 'live-review-picks') {
    if (liveDraft.length !== 3) { toast('Choose three stocks.'); return; }
    openModal('Why these three?', renderLiveReasonForm(liveDraft, challengeStocks(marketStocks), liveDraftReasons), 'reason-modal');
  }
  else if (a === 'live-edit-picks') {
    const entry = liveChallenge?.entry;
    liveEditing = true;
    liveDraft = entry ? [...entry.picks] : [];
    liveDraftReasons = entry ? { ...entry.reasons } : {};
    render();
  }
  else if (a === 'live-cancel-edit') { liveEditing = false; liveDraft = []; liveDraftReasons = {}; render(); }
  else if (a === 'live-retry') { loadCompete(); }
  else if (a === 'live-review-round') {
    const h = state.history.find(x => x.round === id);
    if (h && !h.reviewed) {
      h.reviewed = true;
      if (h.mode === 'ranked') award('review', `Reviewed round ${dayLabel(id, 'short')}`, rules.reviewBonus);
      persist();
    }
    render();
    toast(h?.mode === 'ranked' ? `Reviewed. +${rules.reviewBonus} points.` : 'Reviewed.');
  }
  else if (a === 'play-round') {
    const ranked = ch.mode === 'ranked';
    ch.result = playRound(ch.round, ch.picks, { ranked });
    ch.status = 'results';
    award('challenge', `Round ${ch.round}`, ch.result.points);
    const { field, changes, ...summary } = ch.result;
    state.history.push({ ...summary, mode: ch.mode, picks: [...ch.picks], reviewed: false, at: new Date().toISOString() });
    markActive(); persist(); render(); window.scrollTo(0, 0);
    toast(ranked ? `Round played. +${ch.result.points} points.` : 'Practice round played.');
  }
  else if (a === 'review-round') {
    ch.reviewed = true;
    const h = state.history.findLast(x => x.round === ch.round); if (h) h.reviewed = true;
    if (ch.mode === 'ranked') award('review', `Reviewed round ${ch.round}`, rules.reviewBonus);
    persist(); render(); toast(ch.mode === 'ranked' ? `Reviewed. +${rules.reviewBonus} points.` : 'Reviewed.');
  }
  else if (a === 'next-round') { state.challenge = freshChallenge(ch.round + 1, state.completedLessons); persist(); render(); window.scrollTo(0, 0); }
  else if (a === 'agent-select') { ui.agent = id; render(); document.querySelector(`[data-action="agent-select"][data-id="${id}"]`)?.focus(); }
  else if (a === 'agent-prompt') askAgent(id);
  else if (a === 'agent-clear') { ui.chats[ui.agent] = []; render(); }
  else if (a === 'open-agent') { ui.agent = id; if (overlay.innerHTML) closeModal(); location.hash = 'agents'; render(); if (b.dataset.prompt) askAgent(b.dataset.prompt); }
  else if (a === 'board-scope') { ui.scope = id; if (liveAccounts) loadBoard(); else render(); }
  else if (a === 'board-period') { ui.period = id; if (liveAccounts) loadBoard(); else render(); }
  else if (a === 'board-retry') { liveBoard.error = ''; liveBoard.key = ''; loadBoard(); }
  else if (a === 'leave-league') {
    if (!confirm('Leave this league? You can rejoin with its code.')) return;
    leaveLiveLeague(id).then(() => { ui.scope = 'everyone'; toast('You left the league.'); loadBoard(); }, e => toast(e.message));
  }
  else if (a === 'copy-code') { navigator.clipboard?.writeText(id).then(() => toast(`Copied ${id}`), () => toast(`Code: ${id}`)); }
  else if (a === 'create-league') openModal('Create a league', `<form id="league-form"><label for="league-name">League name</label><input id="league-name" name="name" maxlength="32" placeholder="e.g. Office League" autocomplete="off"><p class="form-error" id="league-error" role="alert"></p><button class="btn btn-primary wide" type="submit">Create league</button></form><p class="fine">You’ll get a code to share with friends.</p>`);
  else if (a === 'join-league') openModal('Join a league', `<form id="join-form"><label for="join-code">Invite code</label><input id="join-code" name="code" maxlength="6" placeholder="DOHA24" autocomplete="off" style="text-transform:uppercase"><p class="form-error" id="join-error" role="alert"></p><button class="btn btn-primary wide" type="submit">Join league</button></form>${liveAccounts ? '<p class="fine">Ask the person who made the league for its 6-character code.</p>' : '<p class="fine">Demo tip: try DOHA24.</p>'}`);
  else if (a === 'tour') { if (overlay.innerHTML) closeModal(); startTour(); }
  else if (a === 'new-guest') newGuest();
  else if (a === 'profile') openModal('Your profile', renderProfile(engagement, progress(), getCollectibleBadges(state)), 'profile-modal');
  else if (a === 'notifications') openModal('Notifications', renderNotifications(engagement));
  else if (a === 'toggle-digest') { const k = b.dataset.kind === 'morning' ? 'morningEnabled' : 'eveningEnabled'; engagement[k] = !engagement[k]; persist(); b.setAttribute('aria-checked', String(engagement[k])); }
  else if (a === 'demo-unlock') { for (const id2 of units[0].lessons) if (!state.completedLessons.includes(id2)) { state.completedLessons.push(id2); award('lesson', id2, rules.lessonXp); } markActive(); if (ch.status === 'open') ch.mode = 'ranked'; persist(); closeModal(); render(); toast('Start here finished. Ranked rounds are open.'); }
  else if (a === 'demo-reset') { state = defaultState(); persist(); closeModal(); location.hash = 'home'; render(); toast('Demo reset.'); }
  else if (a === 'demo-logout') { logOut(); wallet = null; liveChallenge = null; liveDraft = []; liveEditing = false; try { sessionStorage.setItem(SESSION_KEY, 'login'); localStorage.removeItem(REMEMBER_KEY); } catch {} session = 'login'; auth = { mode: 'login', errors: {}, values: {}, notice: '', showPassword: false }; closeModal(); render(); }
  else if (a === 'auth-mode') { auth = { mode: id, errors: {}, values: {}, notice: '', showPassword: false }; render(); document.querySelector('#auth-name, #auth-email')?.focus(); }
  else if (a === 'toggle-password') { auth.showPassword = !auth.showPassword; const input = document.querySelector('#auth-password'); if (input) input.type = auth.showPassword ? 'text' : 'password'; b.textContent = auth.showPassword ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', String(auth.showPassword)); }
  else if (a === 'forgot-password' && liveAccounts) { const { password, ...v } = readAuthForm(); auth = { mode: 'forgot', errors: {}, values: { email: v.email }, notice: '', showPassword: false }; render(); document.querySelector('#auth-email')?.focus(); }
  else if (a === 'forgot-resend') { auth = { ...auth, sent: false }; render(); document.querySelector('#auth-email')?.focus(); }
  else if (a === 'forgot-password') { const { password, ...v } = readAuthForm(); auth.values = v; auth.errors = {}; auth.notice = v.email ? `In the live app we'd email a reset link to ${v.email}.` : 'Enter your email first, then tap Forgot password.'; render(); }
  else if (a === 'open-pinned-agent') {
    selectedPinnedSymbol = id;
    location.hash = 'agents';
    render();

    // Scroll to the pinned agent section
    document.querySelector('#pinned-chat-form')
      ?.scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      });
  }

  else if (a === 'select-pinned-agent') {
    selectedPinnedSymbol = id;
    render();
  }

});


document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, data = new FormData(f);

  // NEW: Virtual portfolio buying and selling
  if (f.id === 'portfolio-trade-form') {
    const symbol = String(data.get('symbol') || '')
      .trim()
      .toUpperCase();

    const quantity = Number(data.get('quantity'));
    const side = e.submitter?.value;

    if (!symbol) {
      toast('Enter a stock symbol.');
      return;
    }

    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      toast('Enter a valid number of shares.');
      return;
    }

    if (!['buy', 'sell'].includes(side)) {
      toast('Choose Buy or Sell.');
      return;
    }

    try {
      const result = side === 'buy'
        ? await buyStock(symbol, quantity)
        : await sellStock(symbol, quantity);

      wallet = result.portfolio;
      walletError = '';
      dispatchEvent(new CustomEvent('numu:trade', { detail: { side, symbol, quantity } }));
      state.simulatedTradeCount = (state.simulatedTradeCount || 0) + 1;
      persist();

      if (overlay.innerHTML) {
        closeModal();
      }

      render();

      toast(
        `${side === 'buy' ? 'Bought' : 'Sold'} ` +
        `${quantity} shares of ${symbol}`
      );
    } catch (error) {
      toast(error.message);
    }

    return;
  }

  if (f.id === "pinned-chat-form") {
    const symbol = String(data.get("symbol") || "")
      .trim()
      .toUpperCase();

    const question = String(data.get("text") || "").trim();

    if (!question) return;

    const chat = (pinnedChats[symbol] ||= []);

    // Previous messages only, not the current question
    const history = chat
      .filter(m => !m.typing && m.text)
      .slice(-10)
      .map(m => ({
        role: m.from === "you" ? "user" : "assistant",
        content: m.text
      }));

    const pending = { from: "agent", typing: true };

    chat.push(
      { from: "you", text: question },
      pending
    );

    selectedPinnedSymbol = symbol;
    render();

    try {
      const language = /[\u0600-\u06FF]/.test(question)
        ? "ar"
        : "en";

      const response = await chatWithStockAgent(
        symbol,
        question,
        language,
        history
      );

      Object.assign(pending, {
        typing: false,
        text: response.answer
      });

    } catch (error) {
      Object.assign(pending, {
        typing: false,
        text: `Unable to get a response: ${error.message}`
      });
    }

    if (route() === "agents") {
      render();
      const log = document.querySelector("#pinned-chat-log");
      if (log) log.scrollTop = log.scrollHeight;
    }

    return;
  }


  // EXISTING: Login and signup
  if (f.id === 'forgot-form') {
    const email = String(data.get('email') || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      auth = { ...auth, values: { email }, errors: { email: 'Enter the email you signed up with.' }, error: '' };
      render(); document.querySelector('#auth-email')?.focus(); return;
    }
    const submit = f.querySelector('[type="submit"]'); if (submit) submit.disabled = true;
    try {
      await requestPasswordReset(email);
      auth = { mode: 'forgot', sent: true, values: { email }, errors: {}, error: '' };
    } catch (error) {
      auth = { ...auth, values: { email }, errors: {}, error: error.message };
    }
    render();
    return;
  }
  if (f.id === 'reset-form') {
    const password = String(data.get('password') || ''), confirm = String(data.get('confirm') || '');
    const errors = {};
    if (password.length < 8) errors.password = 'Use at least 8 characters.';
    else if (!/\d/.test(password)) errors.password = 'Include at least one number.';
    if (!errors.password && password !== confirm) errors.confirm = 'The two passwords don’t match.';
    if (Object.keys(errors).length) { auth = { ...auth, errors, error: '' }; render(); document.querySelector('[aria-invalid="true"]')?.focus(); return; }
    const submit = f.querySelector('[type="submit"]'); if (submit) submit.disabled = true;
    try {
      const user = await resetPassword({ ...recovery, password });
      recovery = null;
      auth = { mode: 'login', errors: {}, values: { email: user?.email || '' }, notice: 'Password changed. Log in with your new password.', showPassword: false };
    } catch (error) {
      auth = { ...auth, errors: {}, error: error.message };
    }
    render();
    document.querySelector('#auth-password')?.focus();
    return;
  }
  if (f.id === 'login-form' || f.id === 'signup-form') {
    const mode = f.id === 'login-form' ? 'login' : 'signup';
    const v = readAuthForm();
    const check = validateAuth(mode, v);

    if (!check.valid) {
      const { password, ...safe } = v;
      auth = { ...auth, mode, values: safe, errors: check.errors, notice: '' };
      render();

      const pw = document.querySelector('#auth-password');
      if (pw && password) pw.value = password;

      document.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }

    // Real accounts: the server checks the password and returns the user.
    // Without them (no Supabase on the server) the demo login below is used.
    let accountUser = null;

    if (await accountsAreEnabled()) {
      liveAccounts = true;
      const { password, ...safe } = v;
      const submit = f.querySelector('[type="submit"]');
      if (submit) submit.disabled = true;

      try {
        accountUser = mode === 'signup'
          ? await signUp(v)
          : await logIn(v);
      } catch (error) {
        auth = { ...auth, mode, values: safe, errors: {}, notice: '', error: error.message };
        render();

        const pw = document.querySelector('#auth-password');
        if (pw) { pw.value = password; pw.focus(); }
        return;
      }

      if (!accountUser) {
        auth = {
          mode: 'login',
          errors: {},
          values: { email: safe.email },
          notice: 'Check your email to confirm your account, then log in.',
          showPassword: false
        };
        render();
        return;
      }
    }

    const email = v.email.trim().toLowerCase();
    const sameUser = engagement.email === email &&
      engagement.name !== 'Demo investor';

    const name = accountUser?.name
      ? accountUser.name
      : mode === 'signup'
      ? v.name
      : sameUser
        ? engagement.name
        : (nameFromEmail(email) || 'Investor');

    engagement = sanitizeEngagement({
      ...engagement,
      name,
      email
    });

    session = 'app';

    try {
      sessionStorage.setItem(SESSION_KEY, 'app');

      if (v.remember) {
        localStorage.setItem(REMEMBER_KEY, 'yes');
      }
    } catch {}

    auth = {
      mode: 'login',
      errors: {},
      values: {},
      notice: '',
      showPassword: false
    };

    persist();

    if (!location.hash) location.hash = 'home';

    render();
    if (liveAccounts && accountUser) {
      syncProgress(accountUser);
      loadBoard();
      fetchUnread().then(setUnread);
      loadPresence();
    }
    loadPinnedAgents();
    if (["home", "markets"].includes(route())) {
      loadMarketStocks();
    }
    if (route() === "portfolio") {
      loadWallet();
    }
    if (liveAccounts && route() === "compete") {
      loadCompete();
    }
    document.querySelector('#main')?.focus();

    toast(
      mode === 'signup'
        ? `Welcome to NUMU, ${engagement.name}.`
        : `Welcome back, ${engagement.name}.`
    );

  } else if (f.id === 'live-reason-form') {
    const missing = liveDraft.filter(t => !data.get(t));

    if (missing.length) {
      f.querySelector('#reason-error').textContent = `Choose a reason for ${missing.join(', ')}.`;
      return;
    }

    const chosen = Object.fromEntries(liveDraft.map(t => [t, data.get(t)]));
    const submit = f.querySelector('[type="submit"]');
    if (submit) submit.disabled = true;

    try {
      const saved = await saveChallengeEntry({
        picks: liveDraft,
        reasons: chosen,
        mode: isChallengeUnlocked(state.completedLessons) ? 'ranked' : 'practice'
      });

      liveChallenge = { ...(liveChallenge || { past: [], latest_changes: {} }), session_date: saved.session_date, locks_at: saved.locks_at, entry: saved.entry };
      liveEditing = false;
      liveDraft = [];
      liveDraftReasons = {};
      markActive();
      persist();
      closeModal();
      render();
      window.scrollTo(0, 0);
      toast(`Picks locked in for ${dayLabel(saved.session_date)}.`);
    } catch (error) {
      f.querySelector('#reason-error').textContent = error.message;
      if (submit) submit.disabled = false;
    }

  } else if (f.id === 'reason-form') {
    const ch = state.challenge;
    const missing = ch.picks.filter(t => !data.get(t));

    if (missing.length) {
      f.querySelector('#reason-error').textContent =
        `Choose a reason for ${missing.join(', ')}.`;
      return;
    }

    ch.picks.forEach(t => {
      ch.reasons[t] = data.get(t);
    });

    ch.status = 'locked';
    markActive();
    persist();
    closeModal();
    render();
    window.scrollTo(0, 0);
    toast('Picks locked in.');

  } else if (f.id === 'agent-form') {
    askAgent(data.get('text'));

  } else if (f.id === 'league-form' && liveAccounts) {
    const name = String(data.get('name') || '').replace(/\s+/g, ' ').trim();
    if (name.length < 2) { f.querySelector('#league-error').textContent = 'Give your league a name (2 to 32 characters).'; return; }
    try {
      const { league } = await createLiveLeague(name);
      ui.scope = league.id; closeModal(); toast(`League created. Share code ${league.code}.`); loadBoard();
    } catch (error) { f.querySelector('#league-error').textContent = error.message; }
  } else if (f.id === 'league-form') {
    const v = validateLeagueName(data.get('name'));

    if (!v.valid) {
      f.querySelector('#league-error').textContent = v.error;
      return;
    }

    const code = makeInviteCode();

    state.leagues.push({
      id: `l-${code}`,
      name: v.name,
      code,
      members: [],
      owner: 'you'
    });

    ui.scope = `l-${code}`;
    persist();
    closeModal();
    render();
    toast(`League created. Share code ${code}.`);

  } else if (f.id === 'join-form' && liveAccounts) {
    const code = String(data.get('code') || '').trim().toUpperCase();
    try {
      const { league } = await joinLiveLeague(code);
      ui.scope = league.id; closeModal(); toast(`Joined ${league.name}.`); loadBoard();
    } catch (error) { f.querySelector('#join-error').textContent = error.message; }
  } else if (f.id === 'join-form') {
    const code = String(data.get('code') || '')
      .trim()
      .toUpperCase();

    const found = joinableLeagues.find(l => l.code === code);

    if (state.leagues.some(l => l.code === code)) {
      f.querySelector('#join-error').textContent =
        'You’re already in that league.';
      return;
    }

    if (!found) {
      f.querySelector('#join-error').textContent =
        'No league uses that code. Check it with the friend who shared it.';
      return;
    }

    state.leagues.push(structuredClone(found));
    ui.scope = found.id;
    persist();
    closeModal();
    render();
    toast(`Joined ${found.name}.`);
  }
});

document.addEventListener('input', e => {
  if (e.target.id === 'live-pick-search') {
    ui.livePickQuery = e.target.value;
    const caret = e.target.selectionStart;
    render();
    const box = document.querySelector('#live-pick-search');
    if (box) { box.focus(); box.setSelectionRange(caret, caret); }
    return;
  }

  if (e.target.id === 'market-search') {
    ui.query = e.target.value;

    const list = document.querySelector('#market-list');

    if (list) {
      list.innerHTML = renderQseRows(
        marketStocks,
        ui,
        stocks
      );
    }
  }
});

document.addEventListener('change', e => {
  if (e.target.id === 'market-sort') { ui.sort = e.target.value; render(); document.querySelector('#market-sort')?.focus(); }
  if (e.target.id === 'pick-sort') { ui.pickSort = e.target.value; render(); document.querySelector('#pick-sort')?.focus(); }
  if (e.target.id === 'live-pick-sort') { ui.livePickSort = e.target.value; render(); document.querySelector('#live-pick-sort')?.focus(); }
});
document.addEventListener('keydown', e => {
  if (!overlay.innerHTML) return;
  if (e.key === 'Escape') { closeModal(); return; }
  if (e.key === 'Tab') {
    const f = [...overlay.querySelectorAll('button:not([disabled]), a[href], input, select')];
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
    else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
  }
});
window.addEventListener('hashchange', () => {
  if (overlay.innerHTML) closeModal();
  if (route() !== 'tutor') leaveTutor();
  if (route() !== 'escape') leaveEscape();
  if (route() !== 'community') leaveCommunity();

  render();

  if (route() === "portfolio" && session === "app") {
    loadWallet();
    loadPinnedAgents();
  }

  if (
    session === "app" &&
    ["home", "markets"].includes(route())
  ) {
    loadMarketStocks();
  }

  if (
    session === "app" &&
    ["home", "agents"].includes(route())
  ) {
    loadPinnedAgents();
  }

  if (session === "app" && liveAccounts && route() === "compete") {
    loadCompete();
  }

  if (session === "app" && liveAccounts && ["home", "leaderboard"].includes(route())) {
    loadBoard();
  }

  window.scrollTo(0, 0);
});
function showLogin(notice = '') {
  try { sessionStorage.setItem(SESSION_KEY, 'login'); localStorage.removeItem(REMEMBER_KEY); } catch {}
  session = 'login';
  wallet = null;
  liveChallenge = null;
  liveDraft = [];
  liveEditing = false;
  auth = { mode: 'login', errors: {}, values: {}, notice, showPassword: false };
  closeModal();
  render();
}

// The saved session could not be renewed (expired or logged out elsewhere).
window.addEventListener('numu:signed-out', () => {
  if (session === 'app') showLogin('Your session ended. Log in again.');
});

// With real accounts on, being "in the app" requires a saved account session.
accountsAreEnabled().then(enabled => {
  if (!enabled) return;
  liveAccounts = true;

  if (session === 'app' && !hasSession()) {
    showLogin();
  } else if (session !== 'app' && !document.querySelector('#auth-password')?.value) {
    render();
  } else if (session === 'app' && route() === 'compete') {
    render();
    loadCompete();
  } else if (session === 'app') {
    render();
  }

  if (session === 'app' && hasSession()) {
    syncProgress(sessionUser());
    loadBoard();
    fetchUnread().then(setUnread);
      loadPresence();
  }
});

setInterval(() => { const lock = nextLockTime(); document.querySelectorAll('[data-countdown]').forEach(el => { el.textContent = formatCountdown(lock - new Date()); }); }, 30000);
render();
if (route() === "portfolio" && session === "app") {
  loadWallet();
  loadPinnedAgents();
}
if (
  session === "app" &&
  ["home", "markets"].includes(route())
) {
  loadMarketStocks();
}

if (
  session === "app" &&
  ["home", "agents"].includes(route())
) {
  loadPinnedAgents();
}
