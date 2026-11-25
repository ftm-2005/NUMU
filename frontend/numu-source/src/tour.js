// Guided tutorial. While it runs, the app underneath is locked (inert): nothing can be
// clicked or typed into. A spotlight and a card walk the player page by page.
// Start it with startTour(); it ends on "Finish", "Skip tour" or Escape.

const PAGE = ['#main .page-head', '#main header', '#main > :first-child'];

const STEPS = [
  { route: 'home', title: 'Welcome to NUMU', body: 'NUMU teaches you to invest on the Qatar Stock Exchange with practice money, so mistakes cost nothing. This tour takes about 2 minutes. The rest of the site is locked until you finish or skip.' },
  { route: 'home', target: ['.side-nav', '.bottom-nav'], title: 'Your menu', body: 'Every part of NUMU is here. We will visit each one in order.' },
  { route: 'home', target: ['.points-card', '.top-actions .streak'], title: 'Points and streak', body: 'Lessons, challenges and the escape room earn Season points. Come back every day to grow your streak 🔥.' },
  { route: 'learn', target: PAGE, title: 'Learn', body: 'Short lessons from "what is a stock" to reading a company. Each finished lesson earns points and unlocks the next.' },
  { route: 'tutor', target: PAGE, title: 'Claire, your AI tutor', body: 'Ask Claire anything about investing, in English or Arabic. She can talk with you on video and draw on a whiteboard.' },
  { route: 'escape', target: PAGE, title: 'Escape room', body: 'A 3D puzzle set in a karak shop office. Use what you learned about money to crack the code and earn bonus points.' },
  { route: 'markets', target: PAGE, title: 'Markets', body: 'Real Qatar Stock Exchange companies and prices. Tap any company to see what it does and how its price moved.' },
  { route: 'portfolio', target: PAGE, title: 'Portfolio', body: 'You start with practice money. Buy and sell real QSE stocks and watch your portfolio, with no real money at risk.' },
  { route: 'compete', target: PAGE, title: 'Compete: Pick 3', body: 'Each trading day, pick 3 stocks you think will rise. After the close, your return is ranked against every other player.' },
  { route: 'leaderboard', target: PAGE, title: 'Leaderboard', body: 'Every real NUMU player, ranked by points this week and this season. Make a league with a code to compete with friends.' },
  { route: 'community', target: PAGE, title: 'Community', body: 'Chat with other players in channels like #general and #market-talk, or send someone a direct message.' },
  { route: 'shop', target: PAGE, title: 'Shop', body: 'Spend Season points on frames, titles and themes for your profile.' },
  { route: 'home', final: true, title: "You're ready", body: 'Start with your first lesson. You can replay this tour any time with the Tutorial button at the top.' }
];

const DONE_KEY = 'numu-tour-done';
let active = false, index = 0, els = null, timer = 0, opts = {};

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
  wrap.innerHTML = `<div class="tour-shade"></div><div class="tour-spot" hidden></div>
    <section class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div class="tour-top"><span class="tour-count"></span><button type="button" class="tour-skip" data-tour="skip">Skip tour</button></div>
      <h2 id="tour-title"></h2><p class="tour-body"></p>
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
  });
  document.body.appendChild(wrap);
  return { wrap, spot: wrap.querySelector('.tour-spot'), card: wrap.querySelector('.tour-card') };
}

function onKey(e) {
  if (!active) return;
  if (e.key === 'Escape') { e.preventDefault(); end(false); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); index === STEPS.length - 1 ? end(true) : go(index + 1); }
  else if (e.key === 'ArrowLeft' && index > 0) { e.preventDefault(); go(index - 1); }
}

function lock(on) {
  const app = document.querySelector('#app');
  if (app) { app.inert = on; if (on) app.setAttribute('aria-hidden', 'true'); else app.removeAttribute('aria-hidden'); }
  document.documentElement.classList.toggle('tour-on', on);
}

/** Place the spotlight on the step's target and the card next to it. */
function place() {
  if (!active || !els) return;
  const step = STEPS[index];
  const { spot, card } = els;
  const target = findTarget(step);
  const vw = innerWidth, vh = innerHeight, pad = 8, gap = 14;
  const cw = card.offsetWidth, ch = card.offsetHeight;
  let left, top;
  if (!target) {
    spot.hidden = true;
    els.wrap.classList.add('is-center');
    left = (vw - cw) / 2; top = (vh - ch) / 2;
  } else {
    els.wrap.classList.remove('is-center');
    let r = target.getBoundingClientRect();
    if (r.top < 0 || r.bottom > vh) { target.scrollIntoView({ block: 'nearest' }); r = target.getBoundingClientRect(); }
    const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad);
    const w = Math.min(vw - 8, r.right + pad) - x, h = Math.min(vh - 8, r.bottom + pad) - y;
    Object.assign(spot.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    spot.hidden = false;
    const big = w * h > vw * vh * 0.35;
    if (vw < 700 || big) {            // phones and big areas: card sits at the bottom
      left = (vw - cw) / 2; top = vh - ch - 16;
      if (vw < 700 && y + h > top - gap && y > ch + 32) top = 16; // target at the bottom (phone menu): card goes to the top
    } else if (x + w + gap + cw < vw - 12) { left = x + w + gap; top = y; }          // right of it
    else if (y + h + gap + ch < vh - 12) { left = x; top = y + h + gap; }            // below
    else { left = x; top = Math.max(12, y - gap - ch); }                              // above
    left = Math.min(Math.max(12, left), vw - cw - 12);
    top = Math.min(Math.max(12, top), vh - ch - 12);
  }
  Object.assign(card.style, { left: `${left}px`, top: `${top}px` });
}

function go(i) {
  index = Math.max(0, Math.min(STEPS.length - 1, i));
  const step = STEPS[index];
  const { card, wrap } = els;
  card.querySelector('.tour-count').textContent = `Step ${index + 1} of ${STEPS.length}`;
  card.querySelector('#tour-title').textContent = step.title;
  card.querySelector('.tour-body').textContent = step.body;
  card.querySelector('.tour-back').hidden = index === 0;
  card.querySelector('.tour-next').textContent = step.final ? 'Start first lesson' : index === 0 ? "Let's go" : 'Next';
  card.querySelector('.tour-skip').hidden = !!step.final;
  card.querySelectorAll('.tour-dots i').forEach((d, n) => d.classList.toggle('on', n <= index));
  wrap.classList.toggle('is-center', !step.target);
  if (location.hash.slice(1) !== step.route) location.hash = step.route;
  // The page re-renders after the hash changes; place twice so it lands on the new page.
  requestAnimationFrame(() => requestAnimationFrame(place));
  setTimeout(place, 350);
  card.querySelector('.tour-next').focus({ preventScroll: true });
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
  timer = setInterval(place, 500);   // follow content that loads in late
  go(0);
}

function end(finished) {
  if (!active) return;
  active = false;
  clearInterval(timer);
  removeEventListener('keydown', onKey, true);
  removeEventListener('resize', place);
  els.wrap.hidden = true;
  lock(false);
  try { localStorage.setItem(DONE_KEY, '1'); } catch {}
  location.hash = finished ? 'learn' : (location.hash.slice(1) || 'home');
  opts.onEnd?.(finished);
}
