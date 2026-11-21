import { icon } from './icons.js';
import { esc } from './views.js';
import { createBoard } from './whiteboard.js';

/**
 * Lectures with Claire: a short lesson she teaches on a whiteboard.
 *
 * Claire's voice is a pre-made ElevenLabs track; every drawing on the board is timed to the
 * word she is saying (see tools/build_lectures.py). The audio clock drives everything:
 * board, captions, progress bar and check-in questions.
 */

const BASE = '/src/lectures/';
const CLAIRE = 'https://static.liveavatar.com/avatars/thumbnails/7b259367428f49138bdaa716565c3636/emotion-curated-20261004/24211c5e-1374-45de-a625-89b992e9c002-612-a433220bf8a0344b.jpg';

const COPY = {
  en: {
    ready: 'Ready when you are', speaking: 'Teaching', paused: 'Paused', thinking: 'Waiting for your answer', done: 'Lecture complete',
    start: 'Start lecture', resume: 'Resume', replay: 'Watch again', library: 'Lectures', chapters: 'In this lecture',
    min: m => `${m} min`, check: 'Quick check', right: 'Correct!', wrong: 'Not quite', loading: 'Loading the lecture…',
    fine: 'Claire explains, never advises. Educational only, not investment advice.', soon: 'More lectures are on the way.',
    error: 'This lecture could not load. Check your connection and try again.',
    basedOn: 'Based on', sources: 'Sources', uniLecture: 'University lecture', watch: 'Watch the lecture', read: 'Read',
    deeper: 'Go deeper', sourcesNote: 'Claire’s script is written by NUMU in its own words. These are the materials it draws on.',
  },
  ar: {
    ready: 'جاهزة عندما تكون جاهزاً', speaking: 'تشرح الآن', paused: 'متوقفة مؤقتاً', thinking: 'بانتظار إجابتك', done: 'انتهت المحاضرة',
    start: 'ابدأ المحاضرة', resume: 'تابع', replay: 'شاهد مرة أخرى', library: 'المحاضرات', chapters: 'في هذه المحاضرة',
    min: m => `${m} دقائق`, check: 'اختبار سريع', right: 'صحيح!', wrong: 'ليس تماماً', loading: 'جارٍ تحميل المحاضرة…',
    fine: 'كلير تشرح ولا تنصح. لأغراض تعليمية فقط، وليست نصيحة استثمارية.', soon: 'محاضرات أخرى في الطريق.',
    error: 'تعذّر تحميل المحاضرة. تحقق من الاتصال وحاول مرة أخرى.',
    basedOn: 'مبنية على', sources: 'المصادر', uniLecture: 'محاضرة جامعية', watch: 'شاهد المحاضرة', read: 'اقرأ',
    deeper: 'تعمّق أكثر', sourcesNote: 'نص كلير كتبته NUMU بكلماتها الخاصة، وهذه هي المواد التي استندت إليها.',
  },
};
const SPEEDS = [1, 1.25, 0.85];
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createLectures(host) {
  const st = { lang: 'en', index: [], id: null, data: null, speed: 0, answered: new Set(), check: null, raf: 0, ended: false, lastT: 0 };
  const audio = new Audio();
  audio.preload = 'auto';
  let reaction = null;

  host.innerHTML = `
  <div class="lx">
    <aside class="lx-side">
      <div class="lx-claire" data-state="ready">
        <div class="lx-face"><img src="${CLAIRE}" alt="Claire, NUMU's tutor"><i class="lx-ring"></i></div>
        <div class="lx-who"><strong>Claire</strong><span class="lx-state"></span></div>
        <div class="seg lx-lang" role="group" aria-label="Lecture language">
          <button type="button" data-lx-lang="en" aria-pressed="true" class="is-on">EN</button>
          <button type="button" data-lx-lang="ar" aria-pressed="false" lang="ar">عربي</button>
        </div>
      </div>
      <div class="lx-caption" aria-live="polite"></div>
      <div class="lx-ctrl">
        <button type="button" class="lx-btn" data-lx="restart" title="Start over" aria-label="Start over">${icon('refresh', 18)}</button>
        <button type="button" class="lx-btn" data-lx="back" title="Back 10 seconds" aria-label="Back 10 seconds"><b>−10</b></button>
        <button type="button" class="lx-play" data-lx="play" aria-label="Play">${icon('play', 22)}</button>
        <button type="button" class="lx-btn" data-lx="fwd" title="Forward 10 seconds" aria-label="Forward 10 seconds"><b>+10</b></button>
        <button type="button" class="lx-btn lx-speed" data-lx="speed" title="Playback speed">1×</button>
      </div>
      <div class="lx-block"><h3 class="lx-h"></h3><ol class="lx-chapters"></ol></div>
      <div class="lx-block lx-src-block"><h3 class="lx-h lx-h-src"></h3><div class="lx-sources"></div></div>
      <div class="lx-block"><h3 class="lx-h lx-h-lib"></h3><div class="lx-library"></div><p class="lx-soon"></p></div>
      <p class="fine lx-fine">${icon('shield', 14)} <span></span></p>
    </aside>
    <section class="lx-main">
      <div class="lx-stage">
        <div class="lx-board"></div>
        <button type="button" class="lx-cover" data-lx="play">
          <span class="lx-cover-tag"></span><strong class="lx-cover-title"></strong><span class="lx-cover-sum"></span>
          <span class="lx-cover-uni"></span>
          <span class="lx-cover-btn">${icon('play', 18)} <em></em></span>
        </button>
        <a class="lx-deeper" target="_blank" rel="noopener" hidden></a>
        <div class="lx-check" hidden></div>
      </div>
      <div class="lx-bar">
        <div class="lx-track" role="slider" tabindex="0" aria-label="Lecture position"><div class="lx-fill"></div><div class="lx-ticks"></div><div class="lx-knob"></div></div>
        <span class="lx-time">0:00 / 0:00</span>
      </div>
    </section>
  </div>`;

  const $ = s => host.querySelector(s);
  const board = createBoard($('.lx-board'));

  /* ---------------------------------------------------------------- loading */

  async function loadIndex() {
    try {
      const r = await fetch(`${BASE}index.json`, { cache: 'no-cache' });
      st.index = (await r.json()).lectures || [];
    } catch { st.index = []; }
    paintLibrary();
    if (!st.id && st.index.length) await open(st.index[0].id);
  }

  async function open(id, lang = st.lang) {
    pause();
    st.id = id; st.lang = lang; st.ended = false; st.answered.clear(); hideCheck();
    paintStatic();
    $('.lx-cover').classList.add('is-loading');
    try {
      const r = await fetch(`${BASE}${id}.${lang}.json`, { cache: 'no-cache' });
      if (!r.ok) throw new Error(r.status);
      st.data = await r.json();
    } catch {
      st.data = null;
      $('.lx-cover-sum').textContent = COPY[lang].error;
      return;
    }
    audio.src = `${BASE}${st.data.audio}`;
    audio.playbackRate = SPEEDS[st.speed];
    audio.currentTime = 0;
    await board.load(st.data);
    $('.lx-cover').classList.remove('is-loading');
    paintStatic();
    tick(true);
  }

  /* ---------------------------------------------------------------- playback */

  function play() {
    if (!st.data) return;
    if (st.check) return;
    if (st.ended) { audio.currentTime = 0; st.ended = false; st.answered.clear(); }
    audio.play().catch(() => {});
  }
  function pause() { audio.pause(); reaction?.pause(); }
  function toggle() { audio.paused ? play() : pause(); }
  function seek(t) {
    if (!st.data) return;
    hideCheck();
    t = Math.max(0, Math.min(st.data.duration - 0.05, t));
    for (const c of st.data.checkins) if (c.t > t) st.answered.delete(c.t);
    audio.currentTime = t; st.lastT = t; st.ended = false;
    tick(true);
  }

  audio.addEventListener('play', () => { host.classList.add('is-playing'); loop(); paintState(); });
  audio.addEventListener('pause', () => { host.classList.remove('is-playing'); paintState(); });
  audio.addEventListener('ended', () => { st.ended = true; host.classList.remove('is-playing'); tick(true); paintState(); });

  function loop() {
    cancelAnimationFrame(st.raf);
    const step = () => { tick(); if (!audio.paused) st.raf = requestAnimationFrame(step); };
    st.raf = requestAnimationFrame(step);
  }

  function tick(force = false) {
    if (!st.data) return;
    const t = audio.currentTime;
    // Check-ins: stop right after Claire asks the question.
    if (!audio.paused) {
      const c = st.data.checkins.find(k => !st.answered.has(k.t) && st.lastT < k.t && t >= k.t - 0.02);
      if (c) { audio.pause(); audio.currentTime = c.t; showCheck(c); }
    }
    st.lastT = t;
    board.render(t);
    paintCaption(t);
    paintProgress(t);
    if (force) paintState();
  }

  /* ---------------------------------------------------------------- check-ins */

  function showCheck(c) {
    st.check = c;
    const T = COPY[st.lang];
    const box = $('.lx-check');
    box.dir = st.lang === 'ar' ? 'rtl' : 'ltr';
    box.innerHTML = `<div class="lx-check-card"><span class="lx-check-tag">${icon('sparkles', 14)} ${T.check}</span>
      <p class="lx-check-q">${esc(c.q)}</p>
      <div class="lx-check-opts">${c.options.map((o, i) => `<button type="button" class="lx-opt" data-lx-opt="${i}">${esc(o)}</button>`).join('')}</div>
      <p class="lx-check-say"></p></div>`;
    box.hidden = false;
    requestAnimationFrame(() => box.classList.add('is-on'));
    paintState();
  }

  function answer(i) {
    const c = st.check;
    if (!c || c.picked !== undefined) return;
    c.picked = i;
    const ok = i === c.answer, r = ok ? c.right : c.wrong, T = COPY[st.lang];
    host.querySelectorAll('.lx-opt').forEach((b, k) => {
      b.disabled = true;
      b.classList.toggle('is-right', k === c.answer);
      b.classList.toggle('is-wrong', k === i && !ok);
    });
    const say = $('.lx-check-say');
    say.className = `lx-check-say ${ok ? 'is-right' : 'is-wrong'}`;
    say.setAttribute('aria-label', ok ? T.right : T.wrong);
    say.innerHTML = r.words.map(w => `<span class="w">${esc(w.w)}</span>`).join(' ');
    const spans = [...say.querySelectorAll('.w')];
    reaction = new Audio(`${BASE}${r.audio}`);
    reaction.playbackRate = SPEEDS[st.speed];
    host.classList.add('is-reacting');
    const follow = () => {
      if (!reaction) return;
      spans.forEach((s, k) => s.classList.toggle('on', reaction.currentTime >= r.words[k].t - 0.05));
      if (!reaction.paused) requestAnimationFrame(follow);
    };
    reaction.addEventListener('play', follow);
    const done = () => {
      host.classList.remove('is-reacting');
      spans.forEach(s => s.classList.add('on'));
      setTimeout(() => { if (st.check === c) { st.answered.add(c.t); hideCheck(); play(); } }, 1100);
    };
    reaction.addEventListener('ended', done);
    reaction.play().catch(done);
  }

  function hideCheck() {
    const box = $('.lx-check');
    if (!box) return;
    box.classList.remove('is-on');
    box.hidden = true;
    if (st.check) delete st.check.picked;
    st.check = null;
    reaction?.pause(); reaction = null;
    host.classList.remove('is-reacting');
  }

  /* ---------------------------------------------------------------- painting */

  function paintStatic() {
    const T = COPY[st.lang], d = st.data, entry = st.index.find(l => l.id === st.id);
    host.querySelector('.lx').dir = st.lang === 'ar' ? 'rtl' : 'ltr';
    host.querySelectorAll('[data-lx-lang]').forEach(b => { const on = b.dataset.lxLang === st.lang; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on); });
    $('.lx-h').textContent = T.chapters;
    $('.lx-h-lib').textContent = T.library;
    $('.lx-soon').textContent = T.soon;
    $('.lx-fine span').textContent = T.fine;
    $('.lx-cover-tag').textContent = `${T.library} · ${entry ? T.min(Math.max(1, Math.round((entry.durations?.[st.lang] || 0) / 60))) : ''}`;
    $('.lx-cover-title').textContent = d?.title || entry?.title?.[st.lang] || T.loading;
    $('.lx-cover-sum').textContent = d?.summary || entry?.summary?.[st.lang] || '';
    $('.lx-cover-btn em').textContent = T.start;
    const uni = d?.university || [];
    $('.lx-cover-uni').innerHTML = uni.length
      ? `<span class="lx-cover-uni-top">${icon('award', 15)} ${T.basedOn} <b>${esc(uni.map(u => u.school).filter((s, i, a) => a.indexOf(s) === i).join(' & '))}</b></span>
         <span class="lx-cover-uni-sub">${esc(uni[0].course)}${uni[0].who ? ` · ${esc(uni[0].who)}` : ''}</span>` : '';
    $('.lx-h-src').textContent = T.sources;
    $('.lx-src-block').hidden = !d || (!uni.length && !d.sources?.length);
    $('.lx-sources').innerHTML = !d ? '' : `
      ${uni.map(u => `<a class="lx-uni" href="${esc(u.url)}" target="_blank" rel="noopener">
        <span class="lx-uni-tag">${icon('video', 13)} ${T.uniLecture} · ${esc(u.school)}</span>
        <strong>${esc(u.title)}</strong>
        <small>${esc(u.course)} · ${esc(u.who)} · ${esc(u.via)}</small>
        <span class="lx-uni-note">${esc(u.note || '')}</span>
        <span class="lx-uni-go">${T.watch} ${icon('arrow-right', 14)}</span>
      </a>`).join('')}
      <ul class="lx-refs">${(d.sources || []).map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.author)}, <i>${esc(s.work)}</i>, ${esc(s.title)}. ${esc(s.publisher)}.</a> <span class="lx-lic">${esc(s.license)}</span></li>`).join('')}
        ${uni.map(u => `<li><a href="${esc(u.url)}" target="_blank" rel="noopener">${esc(u.who)}, “${esc(u.title)}”, ${esc(u.course)}. ${esc(u.school)}, ${esc(u.via)}.</a> <span class="lx-lic">${esc(u.license)}</span></li>`).join('')}</ul>
      <p class="lx-src-note">${T.sourcesNote}</p>`;
    const deeper = $('.lx-deeper');
    deeper.hidden = true;
    if (uni.length) { deeper.href = uni[0].url; deeper.innerHTML = `${icon('award', 16)} <span>${T.deeper}: <b>${esc(uni[0].school)}</b> · ${esc(uni[0].title)}</span> ${icon('arrow-right', 15)}`; }
    $('.lx-chapters').innerHTML = (d?.boards || []).map((b, i) => `<li><button type="button" data-lx-chapter="${i}"><span>${i + 1}</span>${esc(b.chapter)}</button></li>`).join('');
    $('.lx-ticks').innerHTML = (d?.boards || []).slice(1).map(b => `<i style="inset-inline-start:${(b.t / d.duration) * 100}%"></i>`).join('')
      + (d?.checkins || []).map(c => `<i class="q" style="inset-inline-start:${(c.t / d.duration) * 100}%"></i>`).join('');
    paintLibrary();
    paintState();
  }

  function paintLibrary() {
    $('.lx-library').innerHTML = st.index.map(l => `<button type="button" class="lx-item ${l.id === st.id ? 'is-on' : ''}" data-lx-open="${esc(l.id)}">
      <span class="lx-item-icon">${icon('video', 16)}</span>
      <span class="lx-item-text"><strong>${esc(l.title?.[st.lang] || l.title?.en)}</strong><small>${COPY[st.lang].min(Math.max(1, Math.round((l.durations?.[st.lang] || l.durations?.en || 0) / 60)))}${l.university?.length ? ` · ${esc(l.university.map(u => u.school).join(' · '))}` : ''}</small></span>
    </button>`).join('');
  }

  function paintState() {
    const T = COPY[st.lang], playing = !audio.paused;
    const state = st.check ? 'thinking' : playing ? 'speaking' : st.ended ? 'done' : audio.currentTime > 0.2 ? 'paused' : 'ready';
    $('.lx-claire').dataset.state = state;
    $('.lx-state').textContent = T[state];
    $('.lx-play').innerHTML = icon(playing ? 'pause' : 'play', 22);
    $('.lx-play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
    const started = audio.currentTime > 0.2 || playing || st.ended;
    $('.lx-cover').hidden = started && !st.ended;
    $('.lx-cover').classList.toggle('is-end', st.ended);
    $('.lx-deeper').hidden = !(st.ended && st.data?.university?.length);
    $('.lx-cover-btn em').textContent = st.ended ? T.replay : T.start;
    $('.lx-speed').textContent = `${SPEEDS[st.speed]}×`;
  }

  let capIndex = -1;
  function paintCaption(t) {
    const caps = st.data.captions;
    let i = -1;
    for (let k = 0; k < caps.length; k++) if (caps[k].t0 - 0.05 <= t) i = k;
    const box = $('.lx-caption');
    if (i !== capIndex) {
      capIndex = i;
      box.dir = st.lang === 'ar' ? 'rtl' : 'ltr';
      box.innerHTML = i < 0 ? '' : `<span class="who">Claire</span>${caps[i].words.map(w => `<span class="w">${esc(w.w)}</span>`).join(' ')}`;
    }
    if (i >= 0) box.querySelectorAll('.w').forEach((s, k) => s.classList.toggle('on', t >= caps[i].words[k].t - 0.04));
    const speaking = i >= 0 && t <= caps[i].t1 + 0.1 && !audio.paused;
    $('.lx-claire').classList.toggle('is-talking', speaking);
    // chapters
    let b = 0;
    st.data.boards.forEach((x, k) => { if (x.t <= t) b = k; });
    host.querySelectorAll('[data-lx-chapter]').forEach((el, k) => { el.classList.toggle('is-on', k === b); el.classList.toggle('is-done', k < b); });
  }

  function paintProgress(t) {
    const d = st.data.duration, p = Math.min(1, t / d);
    $('.lx-fill').style.width = `${p * 100}%`;
    $('.lx-knob').style.insetInlineStart = `${p * 100}%`;
    $('.lx-time').textContent = `${fmt(t)} / ${fmt(d)}`;
  }

  /* ---------------------------------------------------------------- events */

  host.addEventListener('click', e => {
    const b = e.target.closest('[data-lx]');
    if (b) {
      const a = b.dataset.lx;
      if (a === 'play') return toggle();
      if (a === 'restart') { seek(0); return play(); }
      if (a === 'back') return seek(audio.currentTime - 10);
      if (a === 'fwd') return seek(audio.currentTime + 10);
      if (a === 'speed') { st.speed = (st.speed + 1) % SPEEDS.length; audio.playbackRate = SPEEDS[st.speed]; if (reaction) reaction.playbackRate = SPEEDS[st.speed]; return paintState(); }
    }
    const lang = e.target.closest('[data-lx-lang]');
    if (lang && lang.dataset.lxLang !== st.lang && st.id) return open(st.id, lang.dataset.lxLang);
    const item = e.target.closest('[data-lx-open]');
    if (item) return open(item.dataset.lxOpen);
    const ch = e.target.closest('[data-lx-chapter]');
    if (ch && st.data) { seek(st.data.boards[+ch.dataset.lxChapter].t); return play(); }
    const opt = e.target.closest('[data-lx-opt]');
    if (opt) return answer(+opt.dataset.lxOpt);
  });

  const track = $('.lx-track');
  const seekFromEvent = e => {
    const r = track.getBoundingClientRect();
    let p = (e.clientX - r.left) / r.width;
    if (st.lang === 'ar') p = 1 - p;
    seek(p * (st.data?.duration || 0));
  };
  track.addEventListener('pointerdown', e => {
    if (!st.data) return;
    const wasPlaying = !audio.paused;
    pause(); seekFromEvent(e);
    track.setPointerCapture(e.pointerId);
    const move = ev => seekFromEvent(ev);
    const up = () => { track.removeEventListener('pointermove', move); track.removeEventListener('pointerup', up); if (wasPlaying) play(); };
    track.addEventListener('pointermove', move);
    track.addEventListener('pointerup', up);
  });
  track.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); seek(audio.currentTime + (st.lang === 'ar' ? -5 : 5)); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); seek(audio.currentTime + (st.lang === 'ar' ? 5 : -5)); }
  });
  document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || !host.isConnected || host.closest('[hidden]') || /INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement?.tagName)) return;
    e.preventDefault(); toggle();
  });

  paintStatic();
  return {
    async show() { if (!st.index.length) await loadIndex(); else tick(true); },
    pause,
    /** Open the lecture that teaches this Learn lesson, if there is one. Returns true when found. */
    async openLesson(lessonId) {
      if (!st.index.length) await loadIndex();
      const l = st.index.find(x => x.id === lessonId || (x.lessonIds || [x.lessonId]).includes(lessonId));
      if (l) await open(l.id);
      return !!l;
    },
    setLang(lang) { if (lang !== st.lang && st.id) open(st.id, lang); else st.lang = lang; },
  };
}
