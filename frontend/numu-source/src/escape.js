import { icon } from './icons.js';
import { esc } from './views.js';

/**
 * Escape room: "The Karak Shop Office".
 *
 * You're locked in Hamad's office before tonight's shareholder meeting. Each digit of the safe's
 * code comes from applying a finance idea to the business's own numbers:
 *   profit (income statement) → 8, dividend per share → 4, P/E → 5, spot the scam → 3.
 * The safe holds the door key. Claire helps over the walkie-talkie (voiced hints cost time).
 *
 * Everything is example data for a fictional company. The room lives in one persistent node so a
 * game in progress survives the app re-rendering around it.
 */

const ROOM = 'karak-office';
const LIMIT = 15 * 60;            // seconds on the clock
const HINT_COST = 30, WRONG_COST = 15;
const CODE = [8, 4, 5, 3];
const CLAIRE = 'https://static.liveavatar.com/avatars/thumbnails/7b259367428f49138bdaa716565c3636/emotion-curated-20261004/24211c5e-1374-45de-a625-89b992e9c002-612-a433220bf8a0344b.jpg';
const AUDIO = '/src/escape/';

const COPY = {
  en: {
    title: 'Escape room', room: 'The Karak Shop Office',
    lede: 'Use real investing skills to crack the safe and get out before time runs out.',
    story: 'Hamad, the owner of Karak Co., asked you to get his office ready for tonight’s shareholder meeting. The door clicked shut behind you. The spare key is in his safe, and every digit of the safe’s code is hidden in the business numbers around the room.',
    rules: ['Tap things in the room to find clues', 'Each solved puzzle gives you one digit of the safe code', 'Ask Claire for a hint (costs 30 seconds)', 'Wrong answers cost 15 seconds'],
    start: 'Start the clock', resume: 'Resume', practice: 'Practice mode', ask: 'Ask Claire', code: 'Safe code',
    clues: 'Clues found', none: 'Nothing yet. Start exploring!', close: 'Back to the room', check: 'Check',
    wrong: 'Not quite. Check your numbers and try again.', solved: 'Solved', digit: d => `Code digit: ${d}`,
    example: 'Fictional company · example numbers', points: 'points', hints: 'hints', time: 'time',
    winTitle: 'You escaped!', winBody: 'You read an income statement, worked out a dividend and a P/E, and spotted a scam.',
    practised: 'What you practised', again: 'Play again', learn: 'Review the lesson', badge: 'Badge earned: Escape artist',
    practiceWin: 'Escaped in practice mode. Beat the clock next time to earn points!',
    timeup: 'Time’s up! Keep going in practice mode.', walkie: 'Claire · walkie-talkie', lang: 'Room language',
    labels: { clipboard: 'Clipboard', calendar: 'Calendar', laptop: 'Laptop', drawer: 'Desk drawer', board: 'Noticeboard', phone: 'Phone', safe: 'Safe', door: 'Door', karak: 'Karak' },
    karak: 'Still warm. Hamad makes a great karak. Focus, though!',
    doorLocked: 'Locked. The spare key is inside the safe.', doorOpen: 'Use the key',
    // clipboard
    isTitle: 'Karak Co. · Income statement 2026', revenue: 'Revenue (karak sales)', costs: 'Costs', rent: 'Rent', staff: 'Staff salaries',
    supplies: 'Tea, milk & spices', profit: 'Profit', profitAsk: 'Profit = revenue − all costs. What was this year’s profit (QR)?',
    unknown: 'find it in the room',
    // calendar
    calMonth: 'NOVEMBER 2026', calNote: 'Rent for the year: QR 120,000. Paid ✓',
    // laptop
    mailTab: 'Mail', invTab: 'Investors', mailFrom: 'From: Sara (accountant)', mailSubject: 'Year-end numbers',
    mailBody: 'Hi Hamad, salaries for the team this year came to QR 150,000 in total. Full report on Sunday. Sara',
    invTitle: 'Karak Co. investor page', invPrice: 'Share price', invShares: 'Number of shares', peAsk: 'P/E = share price ÷ earnings per share (EPS = profit ÷ shares). What is Karak Co.’s P/E?',
    // drawer
    receiptShop: 'Spice Souq Trading', receiptLine: 'Tea, milk & spices: full year supply', receiptTotal: 'Total',
    // board
    letterTitle: 'From the Board of Directors', letterBody: 'We will pay out half of this year’s profit to our shareholders as dividends. Karak Co. has 10,000 shares.',
    divAsk: 'Dividend per share = (profit × ½) ÷ number of shares. How much does each share get (QR)?',
    // phone
    phoneAsk: 'One of these messages is a scam. Which one?', msgs: [
      ['QNB', 'Your monthly statement is ready in the app.'],
      ['QSE Academy', 'Our free beginner course on dividends starts Sunday.'],
      ['+974 5••• ••••', '🔥 GUARANTEED 40% profit every month!! Send QR 5,000 TODAY to join!'],
    ], scamWhy: 'Guaranteed returns and pressure to pay today are classic scam signs.',
    // safe
    safeAsk: 'Enter the 4-digit code', safeWrong: 'The safe beeps. Wrong code.', safeOpen: 'The safe is open. You found the key!',
    lessons: [['how-companies-earn', 'Profit: how companies earn'], ['dividends', 'Dividends in Qatar'], ['pe-ratio', 'The P/E ratio'], ['skill-vs-luck', 'Spotting hype and scams']],
  },
  ar: {
    title: 'غرفة الهروب', room: 'مكتب محل الكرك',
    lede: 'استخدم مهارات استثمار حقيقية لتفتح الخزنة وتخرج قبل انتهاء الوقت.',
    story: 'طلب منك حمد، صاحب شركة الكرك، تجهيز مكتبه لاجتماع المساهمين الليلة. أُغلق الباب خلفك. المفتاح الاحتياطي داخل خزنته، وكل رقم من رمز الخزنة مخبأ في أرقام الشركة من حولك.',
    rules: ['اضغط على الأشياء في الغرفة لتجد الأدلة', 'كل لغز تحلّه يمنحك رقماً من رمز الخزنة', 'اطلب تلميحاً من كلير (يكلّف 30 ثانية)', 'الإجابة الخاطئة تكلّف 15 ثانية'],
    start: 'ابدأ العدّاد', resume: 'تابع', practice: 'وضع التدريب', ask: 'اسأل كلير', code: 'رمز الخزنة',
    clues: 'الأدلة التي وجدتها', none: 'لا شيء بعد. ابدأ الاستكشاف!', close: 'العودة إلى الغرفة', check: 'تحقّق',
    wrong: 'ليس تماماً. راجع أرقامك وحاول مرة أخرى.', solved: 'تم الحل', digit: d => `رقم الرمز: ${d}`,
    example: 'شركة خيالية · أرقام توضيحية', points: 'نقطة', hints: 'تلميحات', time: 'الوقت',
    winTitle: 'لقد هربت!', winBody: 'قرأت قائمة الدخل، وحسبت توزيعات الأرباح ومكرر الربحية، واكتشفت رسالة احتيال.',
    practised: 'ما تدربت عليه', again: 'العب مرة أخرى', learn: 'راجع الدرس', badge: 'حصلت على شارة: فنان الهروب',
    practiceWin: 'هربت في وضع التدريب. تغلّب على العدّاد في المرة القادمة لتكسب النقاط!',
    timeup: 'انتهى الوقت! تابع في وضع التدريب.', walkie: 'كلير · جهاز اللاسلكي', lang: 'لغة الغرفة',
    labels: { clipboard: 'لوح الأوراق', calendar: 'التقويم', laptop: 'الحاسوب', drawer: 'درج المكتب', board: 'لوحة الإعلانات', phone: 'الهاتف', safe: 'الخزنة', door: 'الباب', karak: 'الكرك' },
    karak: 'ما زال ساخناً. كرك حمد رائع، لكن ركّز!',
    doorLocked: 'مقفل. المفتاح الاحتياطي داخل الخزنة.', doorOpen: 'استخدم المفتاح',
    isTitle: 'شركة الكرك · قائمة الدخل 2026', revenue: 'الإيرادات (مبيعات الكرك)', costs: 'التكاليف', rent: 'الإيجار', staff: 'رواتب الموظفين',
    supplies: 'الشاي والحليب والبهارات', profit: 'الربح', profitAsk: 'الربح = الإيرادات − كل التكاليف. كم كان ربح هذه السنة (بالريال)؟',
    unknown: 'ابحث عنه في الغرفة',
    calMonth: 'نوفمبر 2026', calNote: 'إيجار السنة: 120,000 ريال. مدفوع ✓',
    mailTab: 'البريد', invTab: 'المستثمرون', mailFrom: 'من: سارة (المحاسبة)', mailSubject: 'أرقام نهاية السنة',
    mailBody: 'مرحباً حمد، بلغ مجموع رواتب الفريق هذه السنة 150,000 ريال. التقرير الكامل يوم الأحد. سارة',
    invTitle: 'صفحة المستثمرين لشركة الكرك', invPrice: 'سعر السهم', invShares: 'عدد الأسهم', peAsk: 'مكرر الربحية = سعر السهم ÷ ربحية السهم (ربحية السهم = الربح ÷ عدد الأسهم). كم مكرر ربحية شركة الكرك؟',
    receiptShop: 'سوق البهارات للتجارة', receiptLine: 'شاي وحليب وبهارات: كمية سنة كاملة', receiptTotal: 'المجموع',
    letterTitle: 'من مجلس الإدارة', letterBody: 'سنوزّع نصف ربح هذه السنة على المساهمين كتوزيعات أرباح. لدى شركة الكرك 10,000 سهم.',
    divAsk: 'توزيعات السهم = (الربح × ½) ÷ عدد الأسهم. كم يحصل كل سهم (بالريال)؟',
    phoneAsk: 'إحدى هذه الرسائل احتيال. أيّها؟', msgs: [
      ['QNB', 'كشف حسابك الشهري جاهز في التطبيق.'],
      ['أكاديمية البورصة', 'دورتنا المجانية للمبتدئين عن توزيعات الأرباح تبدأ الأحد.'],
      ['+974 5••• ••••', '🔥 ربح مضمون 40% كل شهر!! أرسل 5,000 ريال اليوم لتنضم!'],
    ], scamWhy: 'العوائد المضمونة والضغط للدفع اليوم من علامات الاحتيال المعروفة.',
    safeAsk: 'أدخل الرمز المكوّن من 4 أرقام', safeWrong: 'الخزنة تصدر صفيراً. الرمز خاطئ.', safeOpen: 'الخزنة مفتوحة. وجدت المفتاح!',
    lessons: [['how-companies-earn', 'الربح: كيف تكسب الشركات'], ['dividends', 'توزيعات الأرباح في قطر'], ['pe-ratio', 'مكرر الربحية'], ['skill-vs-luck', 'كشف الحماس الزائد والاحتيال']],
  },
};

const PUZZLES = { clipboard: 'profit', board: 'dividend', laptop: 'pe', phone: 'scam', safe: 'safe' };
const ANSWERS = { profit: 80000, dividend: 4, pe: 5, scam: 3 };
const DIGIT_OF = { profit: 0, dividend: 1, pe: 2, scam: 3 };

const fresh = () => ({ phase: 'intro', elapsed: 0, penalty: 0, hints: 0, hintLevel: {}, found: {}, solved: {}, key: false, practice: false, open: null, tab: 'mail' });

function parseNumber(raw) {
  let s = String(raw || '').toLowerCase().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,\s]|qr|ريال/g, '');
  let mult = 1;
  if (s.endsWith('k') || s.endsWith('ألف')) { mult = 1000; s = s.replace(/k|ألف/, ''); }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n * mult : NaN;
}
const fmt = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/* ------------------------------------------------------------------ the room art */

function roomSvg(T, g) {
  const done = id => (g.solved[PUZZLES[id]] || (id === 'calendar' && g.found.rent) || (id === 'drawer' && g.found.supplies)) ? 'is-done' : '';
  const hs = (id, inner) => `<g class="hs ${done(id)}" data-hs="${id}" role="button" tabindex="0" aria-label="${esc(T.labels[id])}">${inner}</g>`;
  return `<svg class="er-svg" viewBox="0 0 1200 700" aria-label="${esc(T.room)}">
  <defs>
    <linearGradient id="er-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c3354"/><stop offset=".62" stop-color="#4b5d86"/><stop offset="1" stop-color="#f0a86e"/></linearGradient>
    <linearGradient id="er-wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6ead4"/><stop offset="1" stop-color="#ecdcbd"/></linearGradient>
    <linearGradient id="er-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9875a"/><stop offset="1" stop-color="#9c6e45"/></linearGradient>
    <linearGradient id="er-screen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2ef5c0"/><stop offset="1" stop-color="#1c8a63"/></linearGradient>
    <filter id="er-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>
  </defs>
  <rect width="1200" height="540" fill="url(#er-wall)"/>
  <rect y="510" width="1200" height="30" fill="#d9c39c"/>
  <rect y="540" width="1200" height="160" fill="url(#er-floor)"/>
  ${[0, 1, 2, 3, 4, 5, 6].map(i => `<path d="M${i * 190 - 40} 540 L${i * 190 - 160} 700" stroke="#8a5f3a" stroke-width="2" opacity=".35"/>`).join('')}

  <!-- window with the West Bay skyline -->
  <rect x="60" y="62" width="370" height="268" rx="6" fill="#6b4a2e"/>
  <rect x="74" y="76" width="342" height="240" fill="url(#er-sky)"/>
  <g fill="#14233b">
    <rect x="96" y="210" width="34" height="106"/><rect x="138" y="168" width="28" height="148"/><path d="M178 316 L178 150 Q196 120 214 150 L214 316 Z"/>
    <rect x="226" y="196" width="40" height="120"/><path d="M276 316 L280 132 L300 112 L320 132 L324 316 Z"/><rect x="334" y="188" width="30" height="128"/><rect x="372" y="230" width="36" height="86"/>
  </g>
  <g fill="#ffd98a" opacity=".85">${[[104, 230], [112, 260], [146, 190], [152, 230], [190, 180], [198, 220], [236, 214], [250, 250], [292, 160], [302, 200], [306, 250], [344, 210], [350, 250], [382, 250]].map(([x, y]) => `<rect x="${x}" y="${y}" width="5" height="7"/>`).join('')}</g>
  <path d="M245 76 L245 316 M74 196 L416 196" stroke="#6b4a2e" stroke-width="6"/>
  <rect x="50" y="326" width="390" height="14" rx="4" fill="#8a6340"/>

  <!-- sign over the door -->
  <rect x="955" y="54" width="190" height="46" rx="10" fill="#1d6e48"/>
  <text x="1050" y="85" text-anchor="middle" class="er-sign">${esc(T.labels.karak === 'Karak' ? 'Karak Co.' : 'شركة الكرك')}</text>

  ${hs('calendar', `<rect class="hs-glow" x="458" y="70" width="140" height="176" rx="12"/>
    <rect x="470" y="82" width="116" height="152" rx="6" fill="#fff" stroke="#c9b48e" stroke-width="2"/>
    <rect x="470" y="82" width="116" height="34" rx="6" fill="#d8433f"/><text x="528" y="105" text-anchor="middle" class="er-cal">${esc(T.calMonth)}</text>
    ${Array.from({ length: 20 }, (_, i) => `<rect x="${480 + (i % 5) * 20}" y="${126 + Math.floor(i / 5) * 20}" width="14" height="12" rx="2" fill="#efe6d4"/>`).join('')}
    <rect x="520" y="166" width="56" height="54" fill="#ffe36e" transform="rotate(6 548 193)"/>`)}

  ${hs('board', `<rect class="hs-glow" x="626" y="66" width="250" height="190" rx="12"/>
    <rect x="638" y="78" width="226" height="166" rx="6" fill="#c8955c" stroke="#8a6340" stroke-width="6"/>
    <rect x="654" y="96" width="62" height="52" fill="#fff8e6" transform="rotate(-4 685 122)"/><rect x="788" y="98" width="58" height="48" fill="#bfe4ff" transform="rotate(5 817 122)"/>
    <rect x="712" y="140" width="96" height="78" rx="3" fill="#fff" stroke="#d6c9ad" stroke-width="2"/><path d="M712 140 L760 182 L808 140" fill="none" stroke="#d6c9ad" stroke-width="2"/>
    <circle cx="760" cy="146" r="7" fill="#d8433f"/><circle cx="685" cy="100" r="5" fill="#2b5fd9"/><circle cx="817" cy="102" r="5" fill="#1d8a50"/>`)}

  ${hs('door', `<rect class="hs-glow" x="948" y="112" width="204" height="440" rx="14"/>
    <rect x="962" y="124" width="176" height="416" rx="6" fill="#7a4e2c"/>
    <rect x="980" y="142" width="140" height="170" rx="4" fill="none" stroke="#5e3b20" stroke-width="5"/><rect x="980" y="336" width="140" height="180" rx="4" fill="none" stroke="#5e3b20" stroke-width="5"/>
    <circle cx="1112" cy="330" r="11" fill="#e7c36a"/><rect x="1102" y="346" width="20" height="26" rx="4" fill="#3b2a1a"/>
    <circle cx="1112" cy="358" r="3.5" fill="${g.key ? '#2ef5c0' : '#ff5a5a'}"/>`)}

  <!-- plant -->
  <path d="M96 600 Q70 470 120 420 Q110 500 134 560 Q150 460 196 430 Q160 520 150 600 Z" fill="#2f7d53"/>
  <rect x="84" y="580" width="84" height="64" rx="10" fill="#e7d2ad"/>

  <!-- desk -->
  <rect x="200" y="438" width="620" height="26" rx="6" fill="#8a5a33"/>
  <rect x="214" y="464" width="592" height="150" fill="#9d6a3e"/>
  <rect x="230" y="482" width="170" height="116" rx="6" fill="#8a5a33"/>
  ${hs('drawer', `<rect class="hs-glow" x="608" y="474" width="196" height="76" rx="10"/>
    <rect x="620" y="484" width="172" height="56" rx="6" fill="#8a5a33" stroke="#6d4424" stroke-width="3"/><rect x="684" y="506" width="44" height="10" rx="5" fill="#e7c36a"/>`)}
  <rect x="620" y="552" width="172" height="46" rx="6" fill="#8a5a33" stroke="#6d4424" stroke-width="3"/>

  ${hs('laptop', `<rect class="hs-glow" x="300" y="310" width="210" height="140" rx="14"/>
    <path d="M318 322 L492 322 L492 428 L318 428 Z" fill="#2a2f3a"/><rect x="326" y="330" width="158" height="90" fill="url(#er-screen)" opacity=".92"/>
    <path d="M340 404 L370 384 L392 392 L420 362 L462 350" stroke="#fff" stroke-width="3" fill="none"/><rect x="336" y="340" width="60" height="7" rx="3" fill="#fff" opacity=".8"/>
    <path d="M300 428 L510 428 L494 442 L316 442 Z" fill="#cfd6e0"/>`)}

  ${hs('clipboard', `<rect class="hs-glow" x="526" y="300" width="112" height="150" rx="12"/>
    <rect x="540" y="314" width="84" height="122" rx="6" fill="#b07a46" transform="rotate(-6 582 375)"/>
    <rect x="550" y="328" width="66" height="96" fill="#fff" transform="rotate(-6 582 375)"/>
    <rect x="566" y="308" width="34" height="14" rx="4" fill="#9aa3ad" transform="rotate(-6 582 375)"/>
    <g transform="rotate(-6 582 375)" stroke="#9aa3ad" stroke-width="3">${[346, 362, 378, 394, 410].map(y => `<path d="M558 ${y} L608 ${y}"/>`).join('')}</g>`)}

  ${hs('karak', `<rect class="hs-glow" x="648" y="372" width="64" height="72" rx="12"/>
    <path d="M658 396 L700 396 L694 438 L664 438 Z" fill="#fff" stroke="#c9b48e" stroke-width="2"/><path d="M700 404 Q714 408 700 422" fill="none" stroke="#c9b48e" stroke-width="3"/>
    <rect x="660" y="398" width="38" height="8" fill="#c98a4a"/>
    <path class="er-steam" d="M668 390 Q662 380 670 370 M680 388 Q674 376 683 364 M692 390 Q686 380 694 370" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>`)}

  ${hs('phone', `<rect class="hs-glow" x="724" y="404" width="84" height="44" rx="12"/>
    <rect x="734" y="414" width="64" height="26" rx="6" fill="#1b1f27"/><rect x="740" y="418" width="46" height="18" rx="3" fill="#3b82f6" opacity=".85"/>
    <circle class="er-ping" cx="796" cy="414" r="6" fill="#ff4d6d"/>`)}

  ${hs('safe', `<rect class="hs-glow" x="826" y="452" width="124" height="166" rx="14"/>
    <rect x="838" y="464" width="100" height="142" rx="8" fill="#5d6673" stroke="#3f4650" stroke-width="4"/>
    <rect x="852" y="478" width="72" height="114" rx="6" fill="#6f7987"/>
    <circle cx="888" cy="520" r="18" fill="#9aa3ad" stroke="#3f4650" stroke-width="3"/><path d="M888 506 L888 520 L898 528" stroke="#3f4650" stroke-width="3" fill="none"/>
    <rect x="868" y="550" width="40" height="22" rx="4" fill="#1b1f27"/><circle cx="912" cy="561" r="3.5" fill="${g.solved.safe ? '#2ef5c0' : '#ff5a5a'}"/>`)}
  </svg>`;
}

/* ------------------------------------------------------------------ game */

/* ------------------------------------------------------------------ page hooks (same pattern as the Tutor) */

let pageNode = null, game = null;

export function renderEscape() { return '<div id="escape-slot"></div>'; }

/** Put the persistent room into the freshly rendered slot, so a game in progress survives re-renders. */
export function attachEscape(slot, { onWin } = {}) {
  if (!slot) return;
  if (!pageNode) {
    pageNode = document.createElement('div');
    pageNode.id = 'escape-root';
    game = createEscape(pageNode, { onWin: result => onWinRef(result) });
  }
  onWinRef = onWin || (() => {});
  slot.replaceWith(pageNode);
  game.show();
}

/** Leaving the page pauses the clock and Claire. */
export function leaveEscape() { game?.pause(); }
let onWinRef = () => {};

export function createEscape(host, { onWin = () => {} } = {}) {
  let lang = 'en', g = fresh(), lines = {}, voice = null, tick = 0, visible = false, lastTick = 0;
  try { lang = localStorage.getItem('numu-escape-lang') || 'en'; } catch { /* storage off */ }

  host.innerHTML = '<div class="er"></div>';
  const root = host.firstElementChild;

  // The 3D room lives in its own node so it survives repaints; until it loads (or without WebGL) the drawn room shows.
  const sceneHost = document.createElement('div');
  sceneHost.className = 'er-scene er-scene-3d';
  let office = null;
  async function load3D() {
    try {
      const mod = await import('./escape3d.js');
      if (!mod.supports3D()) return;
      office = mod.createOffice3D(sceneHost, { lang, onPick: id => { if (g.phase === 'play') open(id); }, onHover: hoverTip });
      paint(true);
      if (visible) office.start();
    } catch (error) { console.warn('3D room unavailable, using the drawn room.', error); office = null; }
  }
  function hoverTip(id, ev) {
    const tip = root.querySelector('.er-tip');
    if (!tip) return;
    if (!id || g.phase !== 'play') { tip.classList.remove('is-on'); return; }
    tip.textContent = COPY[lang].labels[id];
    if (ev) {
      const r = root.querySelector('.er-stage').getBoundingClientRect();
      tip.style.left = `${ev.clientX - r.left}px`; tip.style.top = `${ev.clientY - r.top - 14}px`;
    }
    tip.classList.add('is-on');
  }
  const doneMap = () => ({ calendar: g.found.rent, drawer: g.found.supplies, clipboard: g.solved.profit, board: g.solved.dividend,
    laptop: g.solved.pe, phone: g.solved.scam, safe: g.solved.safe });

  async function loadLines() {
    try { lines = (await (await fetch(`${AUDIO}${ROOM}.${lang}.json`)).json()).lines || {}; } catch { lines = {}; }
  }

  /* ---- clock ---- */
  const remaining = () => LIMIT - g.elapsed - g.penalty;
  function runClock() {
    clearInterval(tick);
    lastTick = performance.now();
    tick = setInterval(() => {
      const now = performance.now();
      if (g.phase === 'play' && visible && !document.hidden) g.elapsed += (now - lastTick) / 1000;
      lastTick = now;
      if (g.phase === 'play' && !g.practice && remaining() <= 0) { g.practice = true; say('timeup'); toastMsg(COPY[lang].timeup); }
      paintClock();
    }, 250);
  }

  /* ---- Claire's walkie-talkie ---- */
  function say(key) {
    const line = lines[key];
    const card = root.querySelector('.er-walkie');
    if (!card) return;
    voice?.pause();
    card.classList.add('is-on');
    const cap = card.querySelector('.er-walkie-text');
    cap.innerHTML = line ? line.words.map(w => `<span class="w">${esc(w.w)}</span>`).join(' ') : '';
    if (!line) return;
    voice = new Audio(`${AUDIO}${line.audio}`);
    const spans = [...cap.querySelectorAll('.w')];
    const follow = () => { spans.forEach((s, i) => s.classList.toggle('on', voice.currentTime >= line.words[i].t - 0.05)); if (!voice.paused) requestAnimationFrame(follow); };
    voice.addEventListener('play', () => { card.classList.add('is-talking'); follow(); });
    const mine = voice;
    voice.addEventListener('ended', () => {
      card.classList.remove('is-talking'); spans.forEach(s => s.classList.add('on'));
      setTimeout(() => { if (voice === mine) card.classList.remove('is-on'); }, 3500);   // tuck the walkie away so it doesn't hide the room
    });
    voice.play().catch(() => spans.forEach(s => s.classList.add('on')));
  }

  function hint() {
    const T = COPY[lang];
    const order = ['profit', 'dividend', 'pe', 'scam', 'safe'];
    const current = g.open && PUZZLES[g.open] && !g.solved[PUZZLES[g.open]] ? PUZZLES[g.open] : order.find(p => !g.solved[p]);
    if (!current) return;
    const max = current === 'safe' ? 1 : 2;
    const level = Math.min(max, (g.hintLevel[current] || 0) + 1);
    g.hintLevel[current] = level;
    g.hints += 1;
    if (!g.practice) g.penalty += HINT_COST;
    say(`${current}-${level}`);
    paintClock();
    toastMsg(`−${HINT_COST}s · ${T.ask}`);
  }

  /* ---- answers ---- */
  function solve(puzzle) {
    g.solved[puzzle] = true;
    if (puzzle in DIGIT_OF) { flashDigit(DIGIT_OF[puzzle]); sfx('success'); }
  }
  function wrong(panel) {
    sfx('wrong');
    if (!g.practice) g.penalty += WRONG_COST;
    panel?.classList.remove('shake'); void panel?.offsetWidth; panel?.classList.add('shake');
    const msg = panel?.querySelector('.er-msg');
    if (msg) { msg.textContent = `${COPY[lang].wrong} (−${WRONG_COST}s)`; msg.className = 'er-msg is-bad'; }
    paintClock();
  }
  function checkNumber(puzzle, value, panel) {
    if (Math.abs(parseNumber(value) - ANSWERS[puzzle]) < 0.001) { solve(puzzle); open(g.open, { fly: false }); } else wrong(panel);
  }
  function tryCode(digits, panel) {
    if (digits.join('') === CODE.join('')) {
      g.solved.safe = true; g.key = true; sfx('safe'); say('safe-open'); open('safe');
    } else {
      wrong(panel);
      const msg = panel.querySelector('.er-msg');
      if (msg) msg.textContent = `${COPY[lang].safeWrong} (−${WRONG_COST}s)`;
    }
  }

  function win() {
    const points = g.practice ? 0 : Math.max(25, 100 + Math.floor(remaining() / 60) * 10 - g.hints * 10);
    g.result = { points, seconds: Math.round(g.elapsed + g.penalty), hints: g.hints, practice: g.practice };
    g.phase = 'escaping';                         // clock stops; the door swings open first
    sfx('door'); ambience(false);
    office?.setEnabled(false); office?.openDoor();
    setTimeout(() => { g.phase = 'won'; sfx('fanfare'); say('win'); const got = onWin({ room: ROOM, ...g.result }); if (Number.isFinite(got)) g.result.points = got; paint(); }, office ? 1900 : 0);
  }

  /* ---- sound effects (ElevenLabs-made, in src/escape/sfx) ---- */
  const SFX = {};
  let muted = false, amb = null;
  try { muted = localStorage.getItem('numu-escape-muted') === '1'; } catch { /* storage off */ }
  function sfx(name, volume = .7) {
    if (muted) return;
    const a = (SFX[name] ||= new Audio(`${AUDIO}sfx/${name}.mp3`)).cloneNode();
    a.volume = volume; a.play().catch(() => {});
  }
  function ambience(on) {
    if (!amb) { amb = new Audio(`${AUDIO}sfx/ambience.mp3`); amb.loop = true; amb.volume = .22; }
    if (on && !muted && g.phase === 'play' && visible) amb.play().catch(() => {}); else amb.pause();
  }

  /* ---- panels (one per clickable thing) ---- */
  function costRow(label, value, foundKey) {
    const T = COPY[lang], found = !foundKey || g.found[foundKey];
    return `<tr class="${found ? '' : 'is-missing'}"><td>${esc(label)}</td><td class="num">${found ? `QR ${value}` : `<em>? ${esc(T.unknown)}</em>`}</td></tr>`;
  }
  function answerBox(puzzle, ask, unit = '') {
    const T = COPY[lang];
    if (g.solved[puzzle]) return `<p class="er-ok">${icon('check', 16)} ${T.solved} · <b>${T.digit(CODE[DIGIT_OF[puzzle]])}</b></p>`;
    return `<form class="er-answer" data-er-answer="${puzzle}"><label>${esc(ask)}</label>
      <div class="er-answer-row">${unit ? `<span class="er-unit">${unit}</span>` : ''}<input inputmode="decimal" autocomplete="off" aria-label="${esc(ask)}"><button class="btn btn-primary" type="submit">${T.check}</button></div>
      <p class="er-msg" aria-live="polite"></p></form>`;
  }

  function panelHtml(id) {
    const T = COPY[lang];
    switch (id) {
      case 'clipboard': return `<div class="er-paper"><h3>${esc(T.isTitle)}</h3><table class="er-table">
        <tr><td><b>${esc(T.revenue)}</b></td><td class="num"><b>QR 400,000</b></td></tr>
        <tr class="sub"><td colspan="2">${esc(T.costs)}</td></tr>
        ${costRow(T.rent, '120,000', 'rent')}${costRow(T.staff, '150,000', 'staff')}${costRow(T.supplies, '50,000', 'supplies')}
        <tr class="total"><td><b>${esc(T.profit)}</b></td><td class="num">${g.solved.profit ? '<b>QR 80,000</b>' : '<b>?</b>'}</td></tr></table>
        ${answerBox('profit', T.profitAsk, 'QR')}<p class="er-fine">${esc(T.example)}</p></div>`;
      case 'calendar': g.found.rent = true; return `<div class="er-cal-page"><div class="er-cal-head">${esc(T.calMonth)}</div>
        <div class="er-sticky">${esc(T.calNote)}</div></div>`;
      case 'drawer': g.found.supplies = true; return `<div class="er-receipt"><h3>${esc(T.receiptShop)}</h3><p>Souq Waqif, Doha</p><hr>
        <div class="er-receipt-row"><span>${esc(T.receiptLine)}</span><span>QR 50,000</span></div><hr>
        <div class="er-receipt-row total"><span>${esc(T.receiptTotal)}</span><span>QR 50,000</span></div><p class="er-fine">${esc(T.example)}</p></div>`;
      case 'laptop': {
        if (g.tab === 'mail') g.found.staff = true;
        return `<div class="er-laptop"><div class="er-tabs"><button type="button" data-er-tab="mail" class="${g.tab === 'mail' ? 'is-on' : ''}">${esc(T.mailTab)}</button>
          <button type="button" data-er-tab="inv" class="${g.tab === 'inv' ? 'is-on' : ''}">${esc(T.invTab)}</button></div>
          ${g.tab === 'mail' ? `<div class="er-mail"><p class="er-mail-from">${esc(T.mailFrom)}</p><h3>${esc(T.mailSubject)}</h3><p>${esc(T.mailBody)}</p></div>`
            : `<div class="er-inv"><h3>${esc(T.invTitle)}</h3><div class="er-stats"><div><small>${esc(T.invPrice)}</small><b>QR 40</b></div><div><small>${esc(T.invShares)}</small><b>10,000</b></div></div>
              ${answerBox('pe', T.peAsk)}<p class="er-fine">${esc(T.example)}</p></div>`}</div>`;
      }
      case 'board': return `<div class="er-letter"><h3>${esc(T.letterTitle)}</h3><p>${esc(T.letterBody)}</p>${answerBox('dividend', T.divAsk, 'QR')}<p class="er-fine">${esc(T.example)}</p></div>`;
      case 'phone': return `<div class="er-phone"><p class="er-phone-ask">${esc(T.phoneAsk)}</p>
        ${T.msgs.map(([from, text], i) => `<button type="button" class="er-msg-item ${g.solved.scam && i === 2 ? 'is-scam' : ''}" data-er-msg="${i + 1}" ${g.solved.scam ? 'disabled' : ''}>
          <span class="er-msg-num">${i + 1}</span><span><b>${esc(from)}</b><span>${esc(text)}</span></span></button>`).join('')}
        ${g.solved.scam ? `<p class="er-ok">${icon('check', 16)} ${esc(T.scamWhy)} <b>${T.digit(3)}</b></p>` : '<p class="er-msg" aria-live="polite"></p>'}</div>`;
      case 'safe': return g.solved.safe
        ? `<div class="er-safe is-open"><div class="er-key">🔑</div><p class="er-ok">${icon('check', 16)} ${esc(T.safeOpen)}</p></div>`
        : `<div class="er-safe"><p>${esc(T.safeAsk)}</p><div class="er-keypad-display" dir="ltr">${[0, 1, 2, 3].map(i => `<span data-er-slot="${i}"></span>`).join('')}</div>
          <div class="er-keypad" dir="ltr">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 'C', 0, '⏎'].map(k => `<button type="button" data-er-key="${k}">${k}</button>`).join('')}</div><p class="er-msg" aria-live="polite"></p></div>`;
      case 'door': return g.key
        ? `<div class="er-door-panel"><p>🔑</p><button type="button" class="btn btn-primary" data-er-escape>${icon('unlock', 16)} ${esc(T.doorOpen)}</button></div>`
        : `<div class="er-door-panel"><p>${icon('lock', 28)}</p><p>${esc(T.doorLocked)}</p></div>`;
      case 'karak': return `<div class="er-door-panel"><p class="er-big">☕</p><p>${esc(T.karak)}</p></div>`;
    }
    return '';
  }

  let typed = [], openTimer = 0;
  /** Open (or refresh) a clue. With the 3D room, the camera flies to the object first. */
  function open(id, { fly = true } = {}) {
    const T = COPY[lang];
    const wasOpen = g.open;
    g.open = id;
    typed = [];
    clearTimeout(openTimer);
    const layer = root.querySelector('.er-panel-layer');
    if (!id) {
      layer.hidden = true; layer.innerHTML = '';
      if (office && wasOpen) { office.reset(); office.setEnabled(true); }
      paint(true); return;
    }
    const show = () => {
      if (g.open !== id) return;
      layer.hidden = false;
      layer.innerHTML = `<div class="er-panel" role="dialog" aria-label="${esc(T.labels[id])}"><header><h2>${esc(T.labels[id])}</h2>
        <button type="button" class="icon-btn" data-er-close aria-label="${esc(T.close)}">${icon('close', 20)}</button></header>
        <div class="er-panel-body">${panelHtml(id)}</div></div>`;
      layer.querySelector('input')?.focus({ preventScroll: true });
      paint(true);
    };
    if (office && fly && wasOpen !== id) {
      office.setEnabled(false);
      sfx('whoosh');
      openTimer = setTimeout(show, office.focus(id) * 0.7);
    } else show();
  }

  /* ---- painting ---- */
  function flashDigit(i) {
    const slot = root.querySelectorAll('.er-digit')[i];
    slot?.classList.add('flash');
    setTimeout(() => slot?.classList.remove('flash'), 1400);
  }
  let toastTimer = 0;
  function toastMsg(text) {
    const t = root.querySelector('.er-toast');
    if (!t) return;
    t.textContent = text; t.classList.add('is-on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('is-on'), 2200);
  }
  function paintClock() {
    const el = root.querySelector('.er-clock');
    if (!el) return;
    const r = remaining();
    el.textContent = g.practice ? COPY[lang].practice : fmt(r);
    el.classList.toggle('is-low', !g.practice && r < 120);
    el.classList.toggle('is-practice', g.practice);
  }

  function paint(keepPanel = false) {
    const T = COPY[lang];
    if (!keepPanel || !root.querySelector('.er-stage')) {
      root.dir = lang === 'ar' ? 'rtl' : 'ltr';
      root.innerHTML = `
      <header class="page-head"><div><h1>${esc(T.title)}: ${esc(T.room)}</h1><p class="lede">${esc(T.lede)}</p></div>
        <div class="page-actions"><div class="seg" role="group" aria-label="${esc(T.lang)}">
          <button type="button" data-er-lang="en" class="${lang === 'en' ? 'is-on' : ''}" aria-pressed="${lang === 'en'}">EN</button>
          <button type="button" data-er-lang="ar" class="${lang === 'ar' ? 'is-on' : ''}" aria-pressed="${lang === 'ar'}" lang="ar">عربي</button></div></div></header>
      <div class="er-hud">
        <span class="er-clock-wrap">${icon('clock', 18)} <b class="er-clock"></b></span>
        <div class="er-code" aria-label="${esc(T.code)}"><small>${esc(T.code)}</small><span dir="ltr">${CODE.map((d, i) => `<i class="er-digit"></i>`).join('')}</span></div>
        <button type="button" class="btn er-hint" data-er-hint>${icon('lightbulb', 16)} ${esc(T.ask)}</button>
        <button type="button" class="er-mute" data-er-mute aria-pressed="${muted}" title="Sound">${muted ? '🔇' : '🔊'}</button>
      </div>
      <div class="er-stage"><div class="er-scene"></div><div class="er-tip" aria-hidden="true"></div>
        <div class="er-keys" aria-label="${esc(T.room)}">${Object.keys(T.labels).map(id => `<button type="button" data-hs="${id}">${esc(T.labels[id])}</button>`).join('')}</div>
        <div class="er-panel-layer" hidden></div><div class="er-overlay"></div><div class="er-toast" aria-live="polite"></div>
        <div class="er-walkie"><img src="${CLAIRE}" alt=""><div><small>${esc(T.walkie)}</small><p class="er-walkie-text"></p></div></div></div>
      <div class="er-clues"><h3>${esc(T.clues)}</h3><div class="er-clue-list"></div></div>`;
    }
    const slot = root.querySelector('.er-scene');
    if (office) {
      if (slot !== sceneHost) slot.replaceWith(sceneHost);
      office.update({ done: doneMap(), key: g.key, safe: !!g.solved.safe });
      office.setEnabled(g.phase === 'play' && !g.open);
    } else slot.innerHTML = roomSvg(T, g);
    root.querySelectorAll('.er-digit').forEach((d, i) => {
      const key = Object.keys(DIGIT_OF).find(k => DIGIT_OF[k] === i);
      d.textContent = g.solved[key] ? CODE[i] : '';
      d.classList.toggle('is-on', !!g.solved[key]);
    });
    const clues = [];
    if (g.found.rent) clues.push(`${T.rent}: QR 120,000`);
    if (g.found.staff) clues.push(`${T.staff}: QR 150,000`);
    if (g.found.supplies) clues.push(`${T.supplies}: QR 50,000`);
    if (g.solved.profit) clues.push(`${T.profit}: QR 80,000`);
    if (g.open === 'laptop' && g.tab === 'inv' || g.solved.pe) clues.push(`${T.invPrice}: QR 40 · ${T.invShares}: 10,000`);
    if (g.key) clues.push('🔑');
    root.querySelector('.er-clue-list').innerHTML = clues.length ? clues.map(c => `<span class="er-chip">${esc(c)}</span>`).join('') : `<span class="er-none">${esc(T.none)}</span>`;
    root.querySelector('.er-hint').disabled = g.phase !== 'play';
    paintOverlay();
    paintClock();
  }

  function paintOverlay() {
    const T = COPY[lang], o = root.querySelector('.er-overlay');
    if (g.phase === 'intro') {
      o.hidden = false;
      o.innerHTML = `<div class="er-card"><span class="er-tag">${icon('lock', 14)} ${esc(T.title)}</span><h2>${esc(T.room)}</h2><p>${esc(T.story)}</p>
        <ul>${T.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
        <button type="button" class="btn btn-primary er-go" data-er-start>${icon('play', 16)} ${esc(g.elapsed > 0 ? T.resume : T.start)}</button>
        <p class="er-fine">${esc(T.example)}</p></div>`;
    } else if (g.phase === 'won') {
      const r = g.result;
      o.hidden = false;
      o.innerHTML = `<div class="er-card er-win"><div class="er-burst">🔓</div><h2>${esc(T.winTitle)}</h2><p>${esc(r.practice ? T.practiceWin : T.winBody)}</p>
        <div class="er-score"><div><b>${fmt(r.seconds)}</b><small>${esc(T.time)}</small></div><div><b>${r.hints}</b><small>${esc(T.hints)}</small></div><div><b>+${r.points}</b><small>${esc(T.points)}</small></div></div>
        ${r.practice ? '' : `<p class="er-badge">${icon('award', 16)} ${esc(T.badge)}</p>`}
        <h3>${esc(T.practised)}</h3><div class="er-learn">${T.lessons.map(([id, label]) => `<button type="button" class="er-chip er-link" data-action="open-lesson" data-id="${id}">${icon('book', 14)} ${esc(label)}</button>`).join('')}</div>
        <button type="button" class="btn btn-primary" data-er-again>${icon('refresh', 16)} ${esc(T.again)}</button></div>`;
    } else { o.hidden = true; o.innerHTML = ''; }
  }

  /* ---- events ---- */
  root.addEventListener('click', e => {
    const t = e.target;
    const langBtn = t.closest('[data-er-lang]');
    if (langBtn && langBtn.dataset.erLang !== lang) {
      lang = langBtn.dataset.erLang;
      try { localStorage.setItem('numu-escape-lang', lang); } catch { /* storage off */ }
      office?.setLang(lang);
      loadLines().then(() => { paint(); if (g.open) open(g.open, { fly: false }); });
      return;
    }
    if (t.closest('[data-er-mute]')) {
      muted = !muted;
      try { localStorage.setItem('numu-escape-muted', muted ? '1' : '0'); } catch { /* storage off */ }
      ambience(!muted); paint(true);
      const b = root.querySelector('[data-er-mute]'); b.textContent = muted ? '🔇' : '🔊'; b.setAttribute('aria-pressed', muted);
      return;
    }
    if (t.closest('[data-er-start]')) { g.phase = 'play'; paint(); ambience(true); if (g.elapsed === 0) say('intro'); return; }
    if (t.closest('[data-er-again]')) {
      g = fresh(); g.phase = 'play';
      office?.resetDoor(); office?.reset();
      paint(); ambience(true); say('intro'); return;
    }
    if (t.closest('[data-er-hint]')) return hint();
    if (t.closest('[data-er-close]') || t.classList.contains('er-panel-layer')) return open(null);
    const spot = t.closest('[data-hs]');
    if (spot && g.phase === 'play') return open(spot.dataset.hs);
    const tab = t.closest('[data-er-tab]');
    if (tab) { g.tab = tab.dataset.erTab; return open('laptop'); }
    const msg = t.closest('[data-er-msg]');
    if (msg) {
      if (+msg.dataset.erMsg === ANSWERS.scam) { solve('scam'); open('phone'); }
      else { msg.classList.add('is-wrong'); wrong(root.querySelector('.er-panel')); }
      return;
    }
    const key = t.closest('[data-er-key]');
    if (key) {
      const k = key.dataset.erKey, panel = root.querySelector('.er-panel');
      sfx('beep', .45);
      if (k === 'C') typed = [];
      else if (k === '⏎') { if (typed.length === 4) tryCode(typed, panel); typed = []; }
      else if (typed.length < 4) typed.push(+k);
      if (typed.length === 4 && k !== '⏎') { const d = [...typed]; setTimeout(() => { tryCode(d, panel); typed = []; paintKeypad(); }, 250); }
      paintKeypad();
      return;
    }
    if (t.closest('[data-er-escape]')) { open(null); win(); }
  });
  function paintKeypad() { root.querySelectorAll('[data-er-slot]').forEach((s, i) => { s.textContent = typed[i] ?? ''; }); }
  root.addEventListener('keydown', e => {
    const spot = e.target.closest?.('[data-hs]');
    if (spot && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); spot.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
    if (e.key === 'Escape' && g.open) open(null);
  });
  root.addEventListener('submit', e => {
    const form = e.target.closest('[data-er-answer]');
    if (!form) return;
    e.preventDefault();
    checkNumber(form.dataset.erAnswer, form.querySelector('input').value, root.querySelector('.er-panel'));
  });

  loadLines().then(() => paint());
  runClock();
  load3D();

  return {
    show() { visible = true; lastTick = performance.now(); office?.start(); ambience(true); },
    pause() { visible = false; voice?.pause(); office?.stop(); ambience(false); },
  };
}
