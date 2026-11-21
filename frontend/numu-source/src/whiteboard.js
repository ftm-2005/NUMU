/**
 * Claire's whiteboard: hand-drawn lecture boards that draw themselves in sync with her voice.
 *
 * A lecture (built by tools/build_lectures.py) is a list of drawings, each with a start and end
 * time on the audio track. render(t) draws the board exactly as it should look at time t, so
 * play, pause, seek, replay and speed changes always stay in sync.
 *
 * The board is 1000 × 600 units. Positions are written for English (left to right); in Arabic the
 * whole board is mirrored, so one layout serves both languages. Numbers and formulas marked
 * "dir": "ltr" keep their reading order.
 *
 * Drawings: text, row (tokens written one by one), underline, circle, box, cross, line, arrow,
 * icon, bars, card, stamp.
 */

const W = 1000, H = 600;
const NS = 'http://www.w3.org/2000/svg';
const COLORS = { ink: '#1d2a47', blue: '#2b5fd9', red: '#d8433f', green: '#1d8a50', orange: '#df8209', purple: '#7a4fd6', grey: '#8a93a3' };
const FONT = { en: "'Caveat', 'Segoe Print', cursive", ar: "'Aref Ruqaa', 'Caveat', 'Noto Kufi Arabic', serif" };
const ERASE = 0.55;   // seconds the old board takes to wipe away
const ARABIC = /[؀-ۿ]/;

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOut = t => 1 - Math.pow(1 - t, 3);
const color = c => COLORS[c] || c || COLORS.ink;
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};
const progress = (t, t0, t1) => clamp((t - t0) / Math.max(0.001, t1 - t0));

/* Doodles drawn on a 100 × 100 grid, stroke by stroke. */
const ICONS = {
  shop: ['M16 46 L16 92 L84 92 L84 46', 'M8 46 L92 46 L83 22 L17 22 Z',
    'M8 46 Q14 56 20 46 Q26 56 32 46 Q38 56 44 46 Q50 56 56 46 Q62 56 68 46 Q74 56 80 46 Q86 56 92 46',
    'M33 22 L29 46 M50 22 L50 46 M67 22 L71 46', 'M58 92 L58 64 L76 64 L76 92', 'M24 62 L46 62 L46 80 L24 80 Z',
    'M31 70 L31 76 Q35 79 39 76 L39 70 Z M39 72 Q43 72 42 75', 'M33 66 Q32 63 34 61 M37 66 Q36 63 38 61'],
  pie: ['M50 10 A40 40 0 1 1 49.9 10', 'M50 50 L50 10', 'M50 50 L85 70', 'M50 50 L17 73'],
  gem: ['M24 36 L40 17 L60 17 L76 36 L50 86 Z', 'M24 36 L76 36', 'M40 17 L45 36 L50 86 L55 36 L60 17'],
  'chart-up': ['M12 10 L12 88 L92 88', 'M18 74 L38 58 L52 65 L84 27', 'M71 27 L84 27 L84 40'],
  'chart-down': ['M12 10 L12 88 L92 88', 'M18 28 L38 44 L52 38 L84 75', 'M71 75 L84 75 L84 62'],
  balloon: ['M50 10 C27 10 19 31 23 46 C27 60 41 68 50 70 C59 68 73 60 77 46 C81 31 73 10 50 10 Z', 'M46 70 L54 70 L50 77 Z',
    'M50 77 C43 84 57 90 50 98', 'M35 30 Q37 23 44 21'],
  coin: ['M50 12 A38 38 0 1 1 49.9 12', 'M50 24 A26 26 0 1 1 49.9 24', 'M44 40 Q50 34 56 40 Q58 48 50 50 Q42 52 44 60 Q50 66 56 60 M50 32 L50 68'],
  bank: ['M10 38 L50 14 L90 38 Z', 'M14 44 L86 44', 'M22 48 L22 80 M40 48 L40 80 M60 48 L60 80 M78 48 L78 80', 'M10 86 L90 86'],
  check: ['M18 52 L40 74 L84 26'],
  vote: ['M16 50 L84 50 L84 90 L16 90 Z', 'M34 50 L34 12 L66 12 L66 50', 'M42 32 L49 39 L60 24', 'M28 64 L72 64'],
  shield: ['M50 8 L84 20 L84 46 C84 68 68 84 50 93 C32 84 16 68 16 46 L16 20 Z', 'M34 50 L46 62 L68 38'],
  hourglass: ['M28 10 L72 10 M28 90 L72 90', 'M32 10 C32 38 68 38 68 50 C68 62 32 62 32 90 M68 10 C68 38 32 38 32 50 C32 62 68 62 68 90'],
};

/* ------------------------------------------------------------------ rough strokes */

function rng(seed) {
  let s = (seed * 9301 + 49297) % 233280;
  return () => { s = (s * 9301 + 49297) % 233280; return s / 233280 - 0.5; };
}

/** A hand-drawn path through points: tiny wobble, smoothed with quadratic curves. */
function wobbly(points, seed, amp = 1.4) {
  const r = rng(seed);
  const p = points.map(([x, y]) => [x + r() * amp, y + r() * amp]);
  if (p.length < 3) return `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)} L${p[1][0].toFixed(1)} ${p[1][1].toFixed(1)}`;
  let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2;
    d += ` Q${p[i][0].toFixed(1)} ${p[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const l = p[p.length - 1];
  return `${d} L${l[0].toFixed(1)} ${l[1].toFixed(1)}`;
}

function linePoints(a, b, n = 8, bow = 0) {
  const [x0, y0] = a, [x1, y1] = b, dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, k = Math.sin(Math.PI * t) * bow;
    return [x0 + dx * t + nx * k, y0 + dy * t + ny * k];
  });
}

function ellipsePoints(cx, cy, rx, ry, seed) {
  const r = rng(seed), start = -2.3 + r() * 0.6, sweep = Math.PI * 2 + 0.45, n = 26;
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = start + sweep * (i / n), k = 1 + r() * 0.05 + (i / n) * 0.06;
    return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k];
  });
}

/* ------------------------------------------------------------------ the board */

export function createBoard(root, { lang = 'en' } = {}) {
  root.classList.add('wb');
  root.innerHTML = `
    <div class="wb-head"><span class="wb-chapter"></span><span class="wb-page"></span></div>
    <svg class="wb-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Claire's whiteboard">
      <defs><filter id="wb-rough" filterUnits="userSpaceOnUse" x="-300" y="-300" width="1600" height="1200">
        <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="4" result="n"/>
        <feDisplacementMap in="SourceGraphic" in2="n" scale="2.4"/></filter></defs>
      <g class="wb-boards"></g>
      <g class="wb-pen" opacity="0"><circle r="9" class="wb-pen-glow"/><circle r="4.2" class="wb-pen-tip"/></g>
    </svg>
    <div class="wb-cite"></div>
    <div class="wb-empty"></div>`;
  const svg = root.querySelector('.wb-svg');
  const layer = svg.querySelector('.wb-boards');
  const pen = svg.querySelector('.wb-pen');
  const chapterEl = root.querySelector('.wb-chapter');
  const pageEl = root.querySelector('.wb-page');
  const citeEl = root.querySelector('.wb-cite');

  let lecture = null, boards = [], items = [], rtl = lang === 'ar', uid = 0;
  const X = x => (rtl ? W - x : x);

  /* ---- text helpers ---- */

  function textNode(parent, str, { x, y, size = 30, fill, weight = 600, anchor = 'start', dir } = {}) {
    const isRtl = dir ? dir === 'rtl' : ARABIC.test(str);
    return el('text', {
      x, y, 'font-size': size, 'font-weight': weight, fill, 'text-anchor': anchor,
      direction: isRtl ? 'rtl' : 'ltr', 'font-family': isRtl || rtl ? FONT.ar : FONT.en,
    }, parent);
  }

  /** Anchor so a text with this visual alignment lands at x, whatever its direction. */
  function anchorFor(visual, isRtl) {
    if (visual === 'center') return 'middle';
    if (visual === 'left') return isRtl ? 'end' : 'start';
    return isRtl ? 'start' : 'end';
  }

  function wrapLines(str, size, maxW, probe) {
    if (!maxW) return [str];
    const words = str.split(/\s+/), lines = [];
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      probe.textContent = next;
      if (cur && probe.getComputedTextLength() > maxW) { lines.push(cur); cur = w; } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  /** Text that writes itself: a clip rectangle grows across each line in reading order. */
  function writing(parent, str, { x, y, size = 30, fill, align = 'left', w, weight = 600, lineGap = 1.18, dir } = {}) {
    const isRtl = dir ? dir === 'rtl' : ARABIC.test(str);
    const visual = rtl && !dir ? ({ left: 'right', right: 'left', center: 'center' }[align] || align) : align;
    const anchor = anchorFor(visual, isRtl);
    const g = el('g', {}, parent);
    const probe = textNode(g, '', { x: 0, y: -999, size, weight, dir: isRtl ? 'rtl' : 'ltr' });
    const lines = wrapLines(str, size, w, probe);
    probe.remove();
    const parts = lines.map((line, i) => {
      const id = `wbc${++uid}`;
      const clip = el('clipPath', { id }, g);
      const rect = el('rect', { x: 0, y: 0, width: 0, height: 0 }, clip);
      const node = textNode(g, line, { x, y: y + i * size * lineGap, size, fill, weight, anchor, dir: isRtl ? 'rtl' : 'ltr' });
      node.textContent = line;
      node.setAttribute('clip-path', `url(#${id})`);
      const b = node.getBBox();
      return { node, rect, b };
    });
    const total = parts.reduce((s, p) => s + p.b.width, 0) || 1;
    const box = parts.reduce((a, { b }) => ({
      x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), x2: Math.max(a.x2, b.x + b.width), y2: Math.max(a.y2, b.y + b.height),
    }), { x: Infinity, y: Infinity, x2: -Infinity, y2: -Infinity });
    let tip = null;
    const set = p => {
      let left = p * total;
      tip = null;
      for (const { rect, b } of parts) {
        const show = clamp(left / (b.width || 1));
        left -= b.width;
        const wv = b.width * show + (show > 0 ? 6 : 0);
        const x0 = isRtl ? b.x + b.width - wv + 3 : b.x - 3;
        rect.setAttribute('x', x0); rect.setAttribute('y', b.y - 8);
        rect.setAttribute('width', Math.max(0, wv)); rect.setAttribute('height', b.height + 16);
        if (show > 0 && show < 1) tip = [isRtl ? b.x + b.width * (1 - show) : b.x + b.width * show, b.y + b.height * 0.62];
      }
    };
    set(0);
    return { g, box: { x: box.x, y: box.y, w: box.x2 - box.x, h: box.y2 - box.y }, set, tip: () => tip };
  }

  /** A path that draws itself; returns setter + tip position. */
  function stroke(parent, d, { stroke: col, width = 3.4, rough = true, fill = 'none', opacity } = {}) {
    const p = el('path', { d, fill, stroke: col, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1, opacity, filter: rough ? 'url(#wb-rough)' : null }, parent);
    let len = 0;
    try { len = p.getTotalLength(); } catch { /* not rendered yet */ }
    let tip = null;
    return {
      node: p,
      set(v) {
        p.setAttribute('stroke-dashoffset', 1 - v);
        tip = v > 0 && v < 1 && len ? (({ x, y }) => [x, y])(p.getPointAtLength(len * v)) : null;
      },
      tip: () => tip,
    };
  }

  const targets = {};
  const padBox = (b, px, py) => ({ x: b.x - px, y: b.y - py, w: b.w + 2 * px, h: b.h + 2 * py });

  /* ---- drawings ---- */

  const make = {
    text(op, g) {
      const w = writing(g, op.text, { x: X(op.x), y: op.y, size: op.size || 30, fill: color(op.color), align: op.align || 'left', w: op.w });
      if (op.id) targets[op.id] = w.box;
      return { update: t => w.set(ease(progress(t, op.t0, op.t1))), tip: w.tip };
    },
    row(op, g) {
      const base = op.size || 30, gap = base * 0.42;
      const toks = op.tokens.map(tok => {
        const size = tok.size || base;
        const isRtl = op.dir === 'ltr' ? false : ARABIC.test(tok.text);
        const probe = textNode(g, tok.text, { x: 0, y: -999, size, dir: isRtl ? 'rtl' : 'ltr' });
        probe.textContent = tok.text;
        const width = probe.getComputedTextLength();
        probe.remove();
        return { ...tok, size, width, isRtl };
      });
      const total = toks.reduce((s, k) => s + k.width, 0) + gap * (toks.length - 1);
      const flow = op.dir === 'lang' && rtl ? -1 : 1;          // Arabic formulas read right to left
      let cursor = X(op.x) - (flow * total) / 2;
      const parts = toks.map(tok => {
        const left = flow > 0 ? cursor : cursor - tok.width;
        cursor += flow * (tok.width + gap);
        const w = writing(g, tok.text, { x: tok.isRtl ? left + tok.width : left, y: op.y, size: tok.size, fill: color(tok.color || op.color),
          align: tok.isRtl ? 'right' : 'left', dir: tok.isRtl ? 'rtl' : 'ltr' });
        if (tok.id) targets[tok.id] = w.box;
        return { w, tok };
      });
      let tip = null;
      return {
        update: t => { tip = null; for (const { w, tok } of parts) { w.set(ease(progress(t, tok.t0, tok.t1))); tip = w.tip() || tip; } },
        tip: () => tip,
      };
    },
    underline(op, g) {
      const b = targets[op.target] || { x: X(op.x), y: op.y, w: op.w || 100, h: 0 };
      const y = b.y + b.h + 7;
      const s = stroke(g, wobbly(linePoints([b.x - 6, y + 2], [b.x + b.w + 8, y - 1], 10, 2.5), op.t0 * 100), { stroke: color(op.color), width: 3.6 });
      return { update: t => s.set(ease(progress(t, op.t0, op.t1))), tip: s.tip };
    },
    circle(op, g) {
      const b = op.target && targets[op.target] ? padBox(targets[op.target], 9, 15) : { x: X(op.x) - op.rx, y: op.y - op.ry, w: op.rx * 2, h: op.ry * 2 };
      const s = stroke(g, wobbly(ellipsePoints(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, op.t0 * 77), op.t0 * 31, 1.2), { stroke: color(op.color), width: 3.4 });
      return { update: t => s.set(ease(progress(t, op.t0, op.t1))), tip: s.tip };
    },
    box(op, g) {
      const x = rtl ? X(op.x + op.w) : op.x, y = op.y, w = op.w, h = op.h, o = 5;
      const pts = [[x - o, y], [x + w, y - 2], [x + w + 2, y + h + o], [x - 2, y + h], [x + 1, y - o]];
      const s = stroke(g, pts.slice(1).map((p, i) => wobbly(linePoints(pts[i], p, 6, 1.5), op.t0 * 13 + i)).join(' '), { stroke: color(op.color), width: 3.2 });
      return { update: t => s.set(ease(progress(t, op.t0, op.t1))), tip: s.tip };
    },
    cross(op, g) {
      const x = rtl ? X(op.x + op.w) : op.x;
      const a = stroke(g, wobbly(linePoints([x, op.y], [x + op.w, op.y + op.h], 8, 4), op.t0 * 3), { stroke: color(op.color), width: 5 });
      const b = stroke(g, wobbly(linePoints([x + op.w, op.y + 8], [x + 6, op.y + op.h - 4], 8, -4), op.t0 * 5), { stroke: color(op.color), width: 5 });
      let tip = null;
      return { update: t => { const p = progress(t, op.t0, op.t1); a.set(ease(clamp(p * 2))); b.set(ease(clamp(p * 2 - 1))); tip = b.tip() || a.tip(); }, tip: () => tip };
    },
    line(op, g) {
      const s = stroke(g, wobbly(linePoints([X(op.from[0]), op.from[1]], [X(op.to[0]), op.to[1]], 10, 2), op.t0 * 7), { stroke: color(op.color), width: 2.6 });
      return { update: t => s.set(ease(progress(t, op.t0, op.t1))), tip: s.tip };
    },
    arrow(op, g) {
      const a = [X(op.from[0]), op.from[1]], b = [X(op.to[0]), op.to[1]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const bend = (op.bend || 0) * len * (rtl ? -1 : 1);
      const pts = linePoints(a, b, 12, bend);
      const shaft = stroke(g, wobbly(pts, op.t0 * 11, 1), { stroke: color(op.color), width: 3.2 });
      const [px, py] = pts[pts.length - 2], ang = Math.atan2(b[1] - py, b[0] - px), hl = 15;
      const h1 = [b[0] - hl * Math.cos(ang - 0.5), b[1] - hl * Math.sin(ang - 0.5)];
      const h2 = [b[0] - hl * Math.cos(ang + 0.5), b[1] - hl * Math.sin(ang + 0.5)];
      const head = stroke(g, `M${h1[0]} ${h1[1]} L${b[0]} ${b[1]} L${h2[0]} ${h2[1]}`, { stroke: color(op.color), width: 3.2 });
      let tip = null;
      return { update: t => { const p = progress(t, op.t0, op.t1); shaft.set(ease(clamp(p / 0.75))); head.set(clamp((p - 0.75) / 0.25)); tip = shaft.tip() || head.tip(); }, tip: () => tip };
    },
    icon(op, g) {
      const s = (op.size || 80) / 100, gi = el('g', { transform: `translate(${X(op.x) - 50 * s} ${op.y - 50 * s}) scale(${s})` }, g);
      const paths = (ICONS[op.name] || ICONS.check).map(d => stroke(gi, d, { stroke: color(op.color), width: 3.4 / s }));
      let tip = null;
      return {
        update: t => {
          const p = ease(progress(t, op.t0, op.t1)) * paths.length;
          tip = null;
          paths.forEach((path, i) => { path.set(clamp(p - i)); const tp = path.tip(); if (tp) tip = [X(op.x) - 50 * s + tp[0] * s, op.y - 50 * s + tp[1] * s]; });
        },
        tip: () => tip,
      };
    },
    bars(op, g) {
      const n = op.items.length, slot = op.w / n, bw = Math.min(90, slot * 0.58), base = op.y + op.h;
      const axis = stroke(g, wobbly(linePoints([X(op.x - 10), base], [X(op.x + op.w + 10), base], 10, 1), 9), { stroke: COLORS.ink, width: 2.6 });
      const bars = op.items.map((it, i) => {
        const cx = X(op.x + slot * (i + 0.5)), full = (it.value / op.max) * op.h;
        const gb = el('g', {}, g);
        const rect = el('path', { fill: color(it.color), 'fill-opacity': 0.16, stroke: color(it.color), 'stroke-width': 3,
          'stroke-linejoin': 'round', filter: 'url(#wb-rough)' }, gb);
        const val = writing(gb, it.show ?? String(it.value), { x: cx, y: base - full - 12, size: 30, fill: color(it.color), align: 'center', dir: 'ltr' });
        const lab = writing(gb, it.label, { x: cx, y: base + 30, size: 23, fill: COLORS.ink, align: 'center' });
        return { it, cx, full, rect, val, lab };
      });
      return {
        update: t => {
          axis.set(ease(progress(t, op.t0, op.t0 + 0.5)));
          for (const b of bars) {
            const p = progress(t, b.it.t0, b.it.t1), h = b.full * easeOut(p);
            b.rect.setAttribute('d', p > 0 ? `M${b.cx - bw / 2} ${base} L${b.cx - bw / 2} ${base - h} L${b.cx + bw / 2} ${base - h} L${b.cx + bw / 2} ${base}` : '');
            b.lab.set(clamp(p * 2.2)); b.val.set(clamp(p * 2 - 1));
          }
        },
        tip: () => null,
      };
    },
    /** Line chart: axes, an optional dashed baseline, and series that draw left to right in reading order. */
    plot(op, g) {
      const { x, y, w, h } = op, lo = op.min, hi = op.max;
      const px = (i, n) => X(x + (w * i) / Math.max(1, n - 1)), py = v => y + h * (1 - (v - lo) / (hi - lo));
      const axis = stroke(g, wobbly(linePoints([X(x - 8), y - 6], [X(x - 8), y + h + 4], 8, 0.6), 21)
        + ' ' + wobbly(linePoints([X(x - 8), y + h + 4], [X(x + w + 10), y + h + 4], 10, 0.6), 22), { stroke: COLORS.ink, width: 2.4 });
      let base = null, baseLabel = null;
      if (op.baseline !== undefined) {
        base = el('path', { d: `M${X(x - 8)} ${py(op.baseline)} L${X(x + w)} ${py(op.baseline)}`, stroke: COLORS.grey, 'stroke-width': 2,
          'stroke-dasharray': '7 7', fill: 'none', opacity: 0 }, g);
        if (op.baseLabel) baseLabel = writing(g, op.baseLabel, { x: X(x + w + 16), y: py(op.baseline) + 8, size: 22, fill: COLORS.grey, align: 'left' });
      }
      const lines = op.series.map((s, k) => {
        const n = s.values.length, pts = s.values.map((v, i) => [px(i, n), py(v)]);
        const line = stroke(g, wobbly(pts.flatMap((p, i) => (i ? linePoints(pts[i - 1], p, 3, 0).slice(1) : [p])), op.t0 * 9 + k, 0.8),
          { stroke: color(s.color), width: 4 });
        const end = pts[n - 1];
        const label = s.label ? writing(g, s.label, { x: end[0] + (rtl ? -12 : 12), y: end[1] + 8, size: 26, fill: color(s.color), align: 'left' }) : null;
        return { s, line, label };
      });
      let tip = null;
      return {
        update: t => {
          axis.set(ease(progress(t, op.t0, op.t0 + 0.6)));
          if (base) base.setAttribute('opacity', progress(t, op.t0 + 0.3, op.t0 + 0.8) * 0.8);
          baseLabel?.set(progress(t, op.t0 + 0.4, op.t0 + 1));
          tip = null;
          for (const { s, line, label } of lines) {
            const p = progress(t, s.t0, s.t1);
            line.set(p); label?.set(clamp((p - 0.85) / 0.15));
            if (p > 0 && p < 1) tip = line.tip();
          }
        },
        tip: () => tip,
      };
    },
    card(op, g) {
      const x = rtl ? X(op.x + op.w) : op.x, { y, w, h } = op, col = color(op.color);
      const fill = el('rect', { x: x + 4, y: y + 4, width: w - 8, height: h - 8, rx: 10, fill: col, 'fill-opacity': 0 }, g);
      const pts = [[x, y + 2], [x + w - 2, y], [x + w, y + h - 2], [x + 2, y + h], [x + 1, y - 3]];
      const frame = stroke(g, pts.slice(1).map((p, i) => wobbly(linePoints(pts[i], p, 6, 1.2), op.t0 * 17 + i)).join(' '), { stroke: col, width: 3 });
      const term = writing(g, op.term, { x: X(op.x + 26), y: y + 54, size: 38, fill: col, weight: 700 });
      const def = writing(g, op.def, { x: X(op.x + 26), y: y + 100, size: 27, fill: COLORS.ink, w: w - 52 });
      let tip = null;
      return {
        update: t => {
          const p = progress(t, op.t0, op.t1);
          frame.set(ease(clamp(p / 0.35))); fill.setAttribute('fill-opacity', 0.07 * clamp(p / 0.35));
          term.set(ease(clamp((p - 0.3) / 0.25))); def.set(ease(clamp((p - 0.52) / 0.48)));
          tip = frame.tip() || term.tip() || def.tip();
        },
        tip: () => tip,
      };
    },
    stamp(op, g) {
      const col = color(op.color), rot = (op.rot || 0) * (rtl ? -1 : 1), cx = X(op.x);
      const gs = el('g', { opacity: 0 }, g);
      const txt = textNode(gs, op.text, { x: cx, y: op.y + (op.size || 30) * 0.34, size: op.size || 30, fill: col, weight: 700, anchor: 'middle' });
      txt.textContent = op.text;
      const b = txt.getBBox();
      const frame = el('rect', { x: b.x - 16, y: b.y - 8, width: b.width + 32, height: b.height + 16, rx: 12, fill: col, 'fill-opacity': 0.08,
        stroke: col, 'stroke-width': 3.2, filter: 'url(#wb-rough)' });
      gs.insertBefore(frame, txt);   // frame behind the words
      return {
        update: t => {
          const p = progress(t, op.t0, op.t1), s = p > 0 ? 1 + 0.55 * (1 - easeOut(p)) : 1;
          gs.setAttribute('opacity', p > 0 ? clamp(p * 1.6) : 0);
          gs.setAttribute('transform', `rotate(${rot} ${cx} ${op.y}) translate(${cx} ${op.y}) scale(${s}) translate(${-cx} ${-op.y})`);
        },
        tip: () => null,
      };
    },
  };

  /* ---- public API ---- */

  async function load(data) {
    lecture = data;
    rtl = data.lang === 'ar';
    root.dir = rtl ? 'rtl' : 'ltr';
    layer.innerHTML = '';
    for (const k of Object.keys(targets)) delete targets[k];
    // Google Fonts serves each script as its own file, so load every character this lecture writes
    // (Arabic letters, Latin digits, ÷ ≠ ✓ …) before measuring anything, or layouts come out too narrow.
    const sample = [...new Set(JSON.stringify(data.ops.map(o => [o.text, o.term, o.def, o.baseLabel, o.tokens?.map(k => k.text),
      o.items?.map(i => [i.label, i.show]), o.series?.map(s => s.label)])))].join('') + '0123456789';
    try {
      await Promise.all([
        document.fonts.load(`600 40px Caveat`, sample), document.fonts.load(`700 40px Caveat`, sample),
        rtl ? document.fonts.load(`400 40px "Aref Ruqaa"`, sample) : null, rtl ? document.fonts.load(`700 40px "Aref Ruqaa"`, sample) : null,
      ]);
      await document.fonts.ready;
    } catch { /* fonts are a nice-to-have */ }
    boards = data.boards.map(b => ({ ...b, g: el('g', { class: 'wb-page-layer' }, layer) }));
    boards.forEach(b => { b.g.style.display = ''; });
    items = data.ops.map(op => {
      const g = el('g', {}, boards[op.board].g);
      const builder = make[op.type];
      return builder ? { op, ...builder(op, g) } : null;
    }).filter(Boolean);
    boards.forEach(b => { b.g.style.display = 'none'; });
    render(0);
  }

  function render(t) {
    if (!lecture) return;
    let cur = 0;
    for (let i = 0; i < boards.length; i++) if (boards[i].t <= t) cur = i;
    boards.forEach((b, i) => {
      let opacity = 0;
      if (i === cur) opacity = 1;
      else if (i === cur - 1 && t - boards[cur].t < ERASE) opacity = 1 - (t - boards[cur].t) / ERASE;
      b.g.style.display = opacity > 0 ? '' : 'none';
      b.g.setAttribute('opacity', opacity);
      b.g.setAttribute('transform', i === cur - 1 ? `translate(0 ${-14 * (1 - opacity)})` : '');
    });
    let tip = null, tipColor = COLORS.ink, latest = -1;
    for (const it of items) {
      if (it.op.board !== cur && it.op.board !== cur - 1) continue;
      it.update(t);
      if (it.op.board === cur && t >= it.op.t0 && t <= it.op.t1 + 0.05 && it.op.t0 > latest) {
        const tp = it.tip();
        if (tp) { tip = tp; latest = it.op.t0; tipColor = color(it.op.color); }
      }
    }
    pen.setAttribute('opacity', tip ? 1 : 0);
    if (tip) { pen.setAttribute('transform', `translate(${tip[0]} ${tip[1]})`); pen.style.setProperty('--pen', tipColor); }
    chapterEl.textContent = boards[cur]?.chapter || '';
    citeEl.textContent = boards[cur]?.cite ? `${rtl ? 'المصدر' : 'Source'}: ${boards[cur].cite}` : '';
    pageEl.textContent = `${cur + 1} / ${boards.length}`;
    root.classList.toggle('is-blank', t < (lecture.ops[0]?.t0 ?? 0));
  }

  function setEmpty(html) { root.querySelector('.wb-empty').innerHTML = html; root.classList.toggle('has-empty', !!html); }

  return { load, render, setEmpty, get lecture() { return lecture; } };
}
