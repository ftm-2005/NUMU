// Guided tutorial. While it runs, the site is locked: a spotlight and a card walk the
// player page by page. Some steps are hands-on: only the highlighted area unlocks, so the
// player can play Claire's lecture or buy a stock for real (with practice money).
// Start it with startTour(); it ends on "Finish", "Skip tour" or Escape.

const PAGE = ['#main .page-head', '#main header', '#main > :first-child'];

/** Click the first visible button whose text matches one of the labels. */
function pressButton(...labels) {
  const name = b => [b.textContent.trim(), b.getAttribute('aria-label') || ''];
  const btn = [...document.querySelectorAll('#main button')].find(b => b.offsetParent && labels.some(l => name(b).some(n => n === l || n.startsWith(l + ' ') || (l.length > 4 && n.startsWith(l)))));
  btn?.click();
  return !!btn;
}

const STEPS = [
  { route: 'home', title: 'Welcome to NUMU', body: 'NUMU teaches you to invest on the Qatar Stock Exchange with practice money, so mistakes cost nothing. This short tour lets you try the main features yourself.' },
  { route: 'home', target: ['.side-nav', '.bottom-nav'], title: 'Your menu', body: 'Every part of NUMU is here. We will visit the main ones together.' },
  { route: 'home', target: ['.points-card', '.top-actions .streak'], title: 'Points and streak', body: 'Lessons, challenges and the escape room earn Season points. Come back every day to grow your streak 🔥.' },
  { route: 'learn', target: PAGE, title: 'Learn', body: 'Short lessons from "what is a stock" to reading a company. Each finished lesson earns points and unlocks the next.' },
  {
    route: 'tutor', target: ['.tt-lectures', ...PAGE], interactive: true,
    title: 'Meet Claire, your AI tutor',
    body: 'Claire teaches on a whiteboard, drawing each idea as she explains it, in English or Arabic. Press play to watch a 2-minute lesson, or skip it.',
    action: { label: '▶ Play the lesson', run: () => { pressButton('Lectures'); setTimeout(() => pressButton('Start lecture', 'Resume', 'Watch again', 'Play'), 150); } },
    nextLabel: 'Skip video'
  },
  { route: 'escape', target: PAGE, title: 'Escape room', body: 'A 3D puzzle set in a karak shop office. Use what you learned about money to crack the safe and earn bonus points.' },
  {
    route: 'markets', target: ['.stock-list', ...PAGE], interactive: true,
    title: 'Your turn: buy a stock',
    body: 'These are real Qatar Stock Exchange companies. Tap Trade on any one, choose how many shares, and press Buy shares. It is practice money, so go for it.',
    waitFor: 'numu:trade', nextLabel: 'Skip this',
    doneTitle: 'You just made your first trade 🎉',
    doneBody: d => `You bought ${d.quantity} ${d.quantity === 1 ? 'share' : 'shares'} of ${d.symbol} with practice money. Next, see it in your portfolio.`
  },
  { route: 'portfolio', target: PAGE, title: 'Portfolio', body: 'Everything you own, what it is worth now, and your practice cash. Watch how your stocks move day by day.' },
  { route: 'compete', target: PAGE, title: 'Compete: Pick 3', body: 'Each trading day, pick 3 stocks you think will rise. After the close, your return is ranked against every other player.' },
  { route: 'leaderboard', target: PAGE, title: 'Leaderboard', body: 'Every real NUMU player, ranked by points this week and this season. Make a league with a code to compete with friends.' },
  { route: 'community', target: PAGE, title: 'Community', body: 'Chat with other players in channels like #general and #market-talk, or send someone a direct message.' },
  { route: 'home', final: true, title: "You're ready", body: 'Start with your first lesson. You can replay this tour any time with the Tutorial button at the top.' }
];

const DONE_KEY = 'numu-tour-done';
let active = false, index = 0, els = null, timer = 0, opts = {}, waitDone = null, waitHandler = null;

export const isTourActive = () => active;
export function tourDone() { try { return localStorage.getItem(DONE_KEY) === '1'; } catch { return true; } }

const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
function findTarget(step) {
  for (const sel of step.target || []) {
    const el = [...document.querySelectorAll(sel)].find(visible);
    if (el) return el;
  }
  return null;
}

function build() {
  const wrap = document.createElement('div');
  wrap.className = 'tour';
  wrap.innerHTML = `<div class="tour-block" data-side="top"></div><div class="tour-block" data-side="bottom"></div>
    <div class="tour-block" data-side="left"></div><div class="tour-block" data-side="right"></div>
    <div class="tour-cover"></div><div class="tour-spot" hidden></div>
    <section class="tour-card" role="dialog" aria-labelledby="tour-title">
      <div class="tour-top"><span class="tour-count"></span><button type="button" class="tour-skip" data-tour="skip">Skip tour</button></div>
      <h2 id="tour-title"></h2><p class="tour-body"></p>
      <button type="button" class="tour-action" data-tour="action" hidden></button>
      <div class="tour-dots" aria-hidden="true">${STEPS.map(() => '<i></i>').join('')}</div>
      <div class="tour-nav"><button type="button" class="tour-back" data-tour="back">Back</button><button type="button" class="tour-next" data-tour="next">Next</button></div>
    </section>`;
  wrap.addEventListener('click', e => {
    const b = e.target.closest('[data-tour]');
    if (!b) return;
    const a = b.dataset.tour;
    if (a === 'skip') end(false);
    else if (a === 'back') go(index - 1);
    else if (a === 'next') index === STEPS.length - 1 ? end(true) : go(index + 1);
    else if (a === 'action') STEPS[index].action?.run();
  });
  document.body.appendChild(wrap);
  return {
    wrap, spot: wrap.querySelector('.tour-spot'), card: wrap.querySelector('.tour-card'), cover: wrap.querySelector('.tour-cover'),
    blocks: Object.fromEntries([...wrap.querySelectorAll('.tour-block')].map(b => [b.dataset.side, b]))
  };
}

function onKey(e) {
  if (!active) return;
  // Let people type in the trade form and other fields on hands-on steps.
  if (e.target.closest?.('input, textarea, select, #overlay-root')) return;
  if (e.key === 'Escape') { e.preventDefault(); end(false); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); index === STEPS.length - 1 ? end(true) : go(index + 1); }
  else if (e.key === 'ArrowLeft' && index > 0) { e.preventDefault(); go(index - 1); }
}

/** Lock the whole app, or (hands-on steps) leave it usable but blocked around the spotlight. */
function lock(on, handsOn = false) {
  const app = document.querySelector('#app');
  const modalOpen = !!document.querySelector('#overlay-root')?.children.length;
  if (app && !modalOpen) {
    const inert = on && !handsOn;
    if (app.inert !== inert) app.inert = inert;
  }
  document.documentElement.classList.toggle('tour-on', on);
}

const box = (el, x, y, w, h) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${Math.max(0, w)}px`, height: `${Math.max(0, h)}px` });

/** Place the spotlight on the step's target and the card next to it. */
function place() {
  if (!active || !els) return;
  const step = STEPS[index];
  const { spot, card, cover, blocks, wrap } = els;
  const modalOpen = !!document.querySelector('#overlay-root')?.children.length;
  // A hands-on step opened a pop-up (the trade form): step aside so it can be used.
  wrap.classList.toggle('modal-up', !!step.interactive && modalOpen);
  lock(true, !!step.interactive);
  const target = findTarget(step);
  const vw = innerWidth, vh = innerHeight, pad = 8, gap = 14;
  const cw = card.offsetWidth, ch = card.offsetHeight;
  let left, top;
  if (!target) {
    spot.hidden = true;
    wrap.classList.add('is-center');
    box(blocks.top, 0, 0, vw, vh); box(blocks.bottom, 0, 0, 0, 0); box(blocks.left, 0, 0, 0, 0); box(blocks.right, 0, 0, 0, 0);
    box(cover, 0, 0, 0, 0);
    left = (vw - cw) / 2; top = (vh - ch) / 2;
  } else {
    wrap.classList.remove('is-center');
    let r = target.getBoundingClientRect();
    if (!step.interactive && (r.top < 0 || r.bottom > vh)) { target.scrollIntoView({ block: 'nearest' }); r = target.getBoundingClientRect(); }
    const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad);
    const w = Math.min(vw - 8, r.right + pad) - x, h = Math.min(vh - 8, r.bottom + pad) - y;
    box(spot, x, y, w, h);
    spot.hidden = false;
    // Four blockers around the hole stop clicks everywhere else.
    box(blocks.top, 0, 0, vw, y); box(blocks.bottom, 0, y + h, vw, vh - y - h);
    box(blocks.left, 0, y, x, h); box(blocks.right, x + w, y, vw - x - w, h);
    // Look-only steps also cover the hole itself.
    if (step.interactive) box(cover, 0, 0, 0, 0); else box(cover, x, y, w, h);
    const big = w * h > vw * vh * 0.35;
    if (vw < 700 || big) {            // phones and big areas: card sits at a bottom corner
      left = vw < 700 ? (vw - cw) / 2 : x + 16; top = vh - ch - 16;
      if (vw < 700 && y + h > top - gap && y > ch + 32) top = 16;
    } else if (x + w + gap + cw < vw - 12) { left = x + w + gap; top = y; }
    else if (y + h + gap + ch < vh - 12) { left = x; top = y + h + gap; }
    else { left = x; top = Math.max(12, y - gap - ch); }
    left = Math.min(Math.max(12, left), vw - cw - 12);
    top = Math.min(Math.max(12, top), vh - ch - 12);
  }
  if (!wrap.classList.contains('modal-up')) Object.assign(card.style, { left: `${left}px`, top: `${top}px` });
  else Object.assign(card.style, { left: '', top: '' });
}

function stopWaiting() {
  if (waitHandler) removeEventListener(STEPS.find(s => s.waitFor)?.waitFor || 'numu:trade', waitHandler);
  waitHandler = null;
}

function render() {
  const step = STEPS[index];
  const { card } = els;
  const done = step.waitFor && waitDone;
  card.querySelector('.tour-count').textContent = `Step ${index + 1} of ${STEPS.length}${step.interactive && !done ? ' · Try it' : ''}`;
  card.querySelector('#tour-title').textContent = done ? step.doneTitle : step.title;
  card.querySelector('.tour-body').textContent = done ? step.doneBody(waitDone) : step.body;
  const action = card.querySelector('.tour-action');
  action.hidden = !step.action;
  action.textContent = step.action?.label || '';
  card.querySelector('.tour-back').hidden = index === 0;
  card.querySelector('.tour-next').textContent = step.final ? 'Start first lesson' : index === 0 ? "Let's go" : done ? 'Next' : step.nextLabel || 'Next';
  card.classList.toggle('is-done', !!done);
  card.querySelector('.tour-skip').hidden = !!step.final;
  card.querySelectorAll('.tour-dots i').forEach((d, n) => d.classList.toggle('on', n <= index));
}

function go(i) {
  stopWaiting();
  waitDone = null;
  if (document.querySelector('#overlay-root')?.children.length) document.querySelector('#overlay-root [data-action="close-modal"]')?.click();
  index = Math.max(0, Math.min(STEPS.length - 1, i));
  const step = STEPS[index];
  render();
  els.wrap.classList.toggle('is-center', !step.target);
  if (step.waitFor) {
    waitHandler = e => { if (e.detail?.side && e.detail.side !== 'buy') return; waitDone = e.detail || {}; render(); setTimeout(place, 50); };
    addEventListener(step.waitFor, waitHandler);
  }
  if (location.hash.slice(1) !== step.route) location.hash = step.route;
  // The page re-renders after the hash changes; place twice so it lands on the new page.
  requestAnimationFrame(() => requestAnimationFrame(place));
  setTimeout(place, 350);
  els.card.querySelector(step.action ? '.tour-action' : '.tour-next').focus({ preventScroll: true });
}

export function startTour(options = {}) {
  if (active) return;
  opts = options;
  active = true;
  els = els || build();
  els.wrap.hidden = false;
  lock(true);
  addEventListener('keydown', onKey, true);
  addEventListener('resize', place);
  timer = setInterval(place, 400);   // follow content that loads in late, and pop-ups opening
  go(0);
}

function end(finished) {
  if (!active) return;
  active = false;
  stopWaiting();
  clearInterval(timer);
  removeEventListener('keydown', onKey, true);
  removeEventListener('resize', place);
  els.wrap.hidden = true;
  els.wrap.classList.remove('modal-up');
  const app = document.querySelector('#app');
  if (app && !document.querySelector('#overlay-root')?.children.length) app.inert = false;
  document.documentElement.classList.remove('tour-on');
  try { localStorage.setItem(DONE_KEY, '1'); } catch {}
  location.hash = finished ? 'learn' : (location.hash.slice(1) || 'home');
  opts.onEnd?.(finished);
}
