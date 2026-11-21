// Daily challenge with real QSE closing prices (used when accounts are on).
// Picks are saved on the server and scored after the day's close.
// The older simulated challenge in views.js stays as the demo fallback.

import { sectors, reasons, rules } from './data.js';
import { formatPercent, formatPrice, formatPoints } from './model.js';
import { esc, tickerMark, changePill, sectorChips } from './views.js';
import { icon } from './icons.js';

const sectorById = id => sectors.find(s => s.id === id);
const reasonLabel = id => reasons.find(r => r.id === id)?.label || '';

/** "Sunday 16 Nov" for a YYYY-MM-DD trading day. */
export function dayLabel(date, weekday = 'long') {
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString('en-GB', { weekday, day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** API stocks → the shape the shared view helpers expect. */
export function challengeStocks(marketStocks = []) {
  return marketStocks
    .filter(s => sectorById(s.sector))
    .map(s => ({ ticker: s.symbol, name: s.company, sector: s.sector, price: s.price, change: s.change_percent }));
}

export function sectorNote(picks, list) {
  const ids = picks.map(t => list.find(s => s.ticker === t)?.sector).filter(Boolean);
  const counts = ids.reduce((map, id) => map.set(id, (map.get(id) || 0) + 1), new Map());
  const [topId, topCount] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  const top = sectorById(topId);
  if (picks.length >= 2 && topCount === picks.length) return { diversified: false, note: `All your picks are ${top.short.toLowerCase()}. One bad day for the sector hits every pick.` };
  if (topCount >= 2) return { diversified: false, note: `Two picks are ${top.short.toLowerCase()}. They’ll likely move together.` };
  if (picks.length === 3) return { diversified: true, note: 'Three sectors, three different sets of drivers. Nicely spread.' };
  return { diversified: false, note: '' };
}

/** Plain-language takeaways from a scored round, using that day's real moves. */
export function liveLessons(entry, list, dayChanges = {}) {
  const notes = [];
  const changes = entry.pick_changes || {};
  const picks = entry.picks;

  if (!entry.diversified) {
    notes.push({ lessonId: 'diversify', title: 'Your picks shared drivers', body: `${sectorNote(picks, list).note || 'Two or more picks were in the same sector.'} Spreading across three sectors also earns a +${rules.diversifiedBonus} bonus.` });
  }

  const sorted = [...picks].sort((a, b) => (changes[b] ?? 0) - (changes[a] ?? 0));
  const best = sorted[0], worst = sorted.at(-1);
  const worstSector = sectorById(list.find(s => s.ticker === worst)?.sector);

  if ((changes[worst] ?? 0) < 0 && worstSector) {
    const members = list.filter(s => s.sector === worstSector.id && dayChanges[s.ticker] != null);
    if (members.length) {
      const avg = members.reduce((sum, s) => sum + dayChanges[s.ticker], 0) / members.length;
      notes.push({
        lessonId: worstSector.lessonId,
        title: `${worst} fell ${formatPercent(changes[worst])}`,
        body: avg < 0
          ? `${worstSector.short} as a whole averaged ${formatPercent(avg)} that day, so this was mostly a sector move, not just this company.`
          : `${worstSector.short} averaged ${formatPercent(avg)} that day, so this one lagged its own sector. Company news can matter as much as the sector.`
      });
    }
  }

  if (entry.reasons?.[best] === 'hunch' || entry.reasons?.[worst] === 'hunch') {
    notes.push({ lessonId: 'skill-vs-luck', title: 'A hunch played a part', body: 'Hunches can win or lose on any single day. Next round, try backing each pick with a reason you can check afterwards.' });
  }

  if (notes.length < 2) {
    notes.push({ lessonId: 'skill-vs-luck', title: 'One round is mostly noise', body: `You ${entry.return_pct >= 0 ? 'finished up' : 'finished down'} ${formatPercent(entry.return_pct)}. Judge your reasoning over several rounds, not one result.` });
  }

  return notes.slice(0, 3);
}

function pickCards(picks, list, entry) {
  return `<ul class="pick-cards">${picks.map(t => {
    const st = list.find(s => s.ticker === t) || { ticker: t, name: t, sector: 'banks' };
    const change = entry?.pick_changes?.[t];
    return `<li>${tickerMark(st)}<strong>${esc(st.name)}</strong>${change != null ? changePill(change) : ''}<span>${esc(reasonLabel(entry?.reasons?.[t]))}</span></li>`;
  }).join('')}</ul>`;
}

function resultCard(entry, list, ctx) {
  const day = dayLabel(entry.session_date);

  if (entry.status === 'pending') {
    return `<section class="panel"><div class="panel-head"><h2>${esc(day)}: waiting for the close</h2><span class="tag">${entry.mode === 'ranked' ? 'Ranked' : 'Practice'}</span></div>
      ${pickCards(entry.picks, list, entry)}
      <p class="muted">Results arrive the evening after the market closes, once the day’s closing prices are in.</p></section>`;
  }

  if (entry.status === 'void') {
    return `<section class="panel"><div class="panel-head"><h2>${esc(day)}: no trading</h2></div>
      <p class="muted">The market didn’t trade that day, so this round didn’t count. Your picks carry no score.</p></section>`;
  }

  const practice = entry.mode === 'practice';
  const notes = liveLessons(entry, list, ctx.dayChanges);
  const reviewed = ctx.reviewed(entry.session_date);

  return `<section class="result"><p class="muted">${esc(day)} · scored on real closing prices</p>
    <div class="result-hero"><div><p>Your return</p><strong class="${entry.return_pct >= 0 ? 'up' : 'down'}">${formatPercent(entry.return_pct)}</strong></div>
    <div><p>Rank</p><strong>${practice ? '—' : `#${entry.rank}<small> of ${entry.field_size}</small>`}</strong></div>
    <div><p>${practice ? 'Practice, no points' : esc(entry.placement)}</p><strong>+${formatPoints(entry.points)}<small> pts</small></strong></div></div>
    ${pickCards(entry.picks, list, entry)}
    <h2 class="sub">What this round teaches</h2>
    <ul class="lessons-learned">${notes.map(n => `<li>${icon('lightbulb', 18)}<div><strong>${esc(n.title)}</strong><p>${esc(n.body)}</p><button class="link" data-action="open-lesson" data-id="${n.lessonId}">Open lesson</button></div></li>`).join('')}</ul>
    <div class="player-actions">${reviewed ? `<span class="tag good">${icon('check', 14)} Reviewed</span>` : `<button class="btn btn-ghost" data-action="live-review-round" data-id="${esc(entry.session_date)}">Mark as reviewed${practice ? '' : ` (+${rules.reviewBonus})`}</button>`}</div></section>`;
}

function picker(list, ui, draft) {
  const query = String(ui.livePickQuery || '').trim().toLowerCase();
  const sector = ui.livePickSector || 'all';
  const sort = ui.livePickSort || 'name';
  const shown = list
    .filter(s => (sector === 'all' || s.sector === sector) && (!query || `${s.ticker} ${s.name}`.toLowerCase().includes(query)))
    .sort({
      name: (a, b) => a.name.localeCompare(b.name),
      gainers: (a, b) => (b.change ?? -99) - (a.change ?? -99),
      losers: (a, b) => (a.change ?? 99) - (b.change ?? 99),
      price: (a, b) => b.price - a.price
    }[sort] || ((a, b) => a.name.localeCompare(b.name)));

  const rows = shown.length
    ? `<ul class="stock-list">${shown.map(st => {
        const on = draft.includes(st.ticker);
        return `<li class="stock-row ${on ? 'is-picked' : ''}"><span class="stock-main">${tickerMark(st)}<span class="stock-name"><strong>${esc(st.name)}</strong><small>${st.ticker}, ${esc(sectorById(st.sector).short)}</small></span></span>
          <span class="stock-price">QAR ${formatPrice(st.price)}</span>${st.change != null ? changePill(st.change) : ''}
          <button class="pick-btn ${on ? 'is-on' : ''}" data-action="live-toggle-pick" data-id="${st.ticker}" aria-pressed="${on}" aria-label="${on ? 'Remove' : 'Pick'} ${esc(st.name)}">${icon(on ? 'check' : 'plus', 16)}<span>${on ? 'Picked' : 'Pick'}</span></button></li>`;
      }).join('')}</ul>`
    : `<div class="empty">${icon('search', 26)}<p>No companies match that search. Try a ticker like QNBK or clear the filter.</p></div>`;

  const mix = sectorNote(draft, list);
  const sorts = [['name', 'A to Z'], ['gainers', 'Gainers'], ['losers', 'Losers'], ['price', 'Highest price']];

  return `<div class="pick-layout"><div>
      <div class="toolbar">${sectorChips(sector, 'live-pick-sector')}<div class="tool-right">
        <input id="live-pick-search" type="search" placeholder="Search name or ticker" aria-label="Search stocks" value="${esc(ui.livePickQuery || '')}">
        <select id="live-pick-sort" aria-label="Sort">${sorts.map(([v, l]) => `<option value="${v}" ${sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      ${rows}</div>
    <aside class="tray" aria-label="Your picks"><h2>Your picks <span>${draft.length} of 3</span></h2>
      <ol class="slots">${[0, 1, 2].map(i => {
        const t = draft[i], st = t && list.find(s => s.ticker === t);
        return st
          ? `<li>${tickerMark(st)}<span><strong>${esc(st.name)}</strong><small>${esc(sectorById(st.sector).short)}</small></span><button class="icon-btn" data-action="live-toggle-pick" data-id="${t}" aria-label="Remove ${esc(st.name)}">${icon('close', 16)}</button></li>`
          : `<li class="empty-slot">Pick ${i + 1}</li>`;
      }).join('')}</ol>
      ${mix.note ? `<p class="mix ${mix.diversified ? 'good' : ''}">${icon(mix.diversified ? 'check' : 'layers', 16)} ${esc(mix.note)}${mix.diversified ? ` +${rules.diversifiedBonus} bonus.` : ''}</p>` : ''}
      <button class="btn btn-primary wide" data-action="live-review-picks" ${draft.length === 3 ? '' : 'disabled'}>Lock in picks</button>
      <p class="fine">Prices shown are the latest close. Your round is scored on the next day’s close.</p></aside></div>`;
}

/**
 * ctx: { live, loading, error, list, ui, draft, editing, practice, gate, lock, reviewed(date), dayChanges }
 */
export function renderLiveCompete(ctx) {
  const { live, loading, error, list, ui, draft, editing, practice, gate, lock } = ctx;
  const title = `Daily challenge${practice ? ': practice' : ''}`;
  const head = `<header class="page-head"><div><h1>${title}</h1><p class="lede">Pick three QSE stocks before trading opens. Rounds are scored on real closing prices.</p></div>
    <div class="page-actions"><span class="tag strong">${icon('clock', 14)} Locks in <span data-countdown>${lock.left}</span></span></div></header>`;
  const how = `<ol class="how"><li><strong>Pick 3 stocks</strong><span>before 9:30 AM, when trading opens</span></li><li><strong>Say why</strong><span>a reason for each pick</span></li><li><strong>Scored at the close</strong><span>average real % change of your picks, out the same evening</span></li></ol>`;

  if (error) return `${head}<section class="panel"><p class="muted">${esc(error)}</p><button class="btn btn-ghost" data-action="live-retry">Try again</button></section>`;
  if (!live || (loading && !list.length) || !list.length) return `${head}${gate}${how}<section class="panel">Loading the challenge…</section>`;

  const session = dayLabel(live.session_date);
  const latest = live.past[0];
  const entry = live.entry;

  const current = entry && !editing
    ? `<section class="panel locked"><div class="panel-head"><h2>Your picks are in for ${esc(session)}</h2><span class="tag">${entry.mode === 'ranked' ? 'Ranked' : 'Practice'}</span></div>
        ${pickCards(entry.picks, list, entry)}
        <p class="muted">You can change them until trading opens at 9:30 AM (in <span data-countdown>${lock.left}</span>). Results come out the evening after the close.</p>
        <div class="player-actions"><button class="btn btn-ghost" data-action="live-edit-picks">Change picks</button></div></section>`
    : `<section class="panel"><div class="panel-head"><h2>${editing ? 'Change your picks' : 'Your picks'} for ${esc(session)}</h2>${editing ? '<button class="btn btn-ghost sm" data-action="live-cancel-edit">Cancel</button>' : ''}</div></section>
       ${picker(list, ui, draft)}`;

  const scored = live.past.filter(e => e.status !== 'pending');
  const table = scored.length
    ? `<section class="panel"><h2>Past rounds</h2><table class="table"><thead><tr><th>Day</th><th>Picks</th><th>Return</th><th>Rank</th><th>Points</th></tr></thead><tbody>${scored.slice(0, 10).map(e => `<tr><td>${esc(dayLabel(e.session_date, 'short'))}${e.mode === 'practice' ? ' (practice)' : ''}</td><td>${esc(e.picks.join(', '))}</td><td>${e.status === 'void' ? '<span class="muted">No trading</span>' : changePill(e.return_pct)}</td><td>${e.rank ? `#${e.rank} of ${e.field_size}` : '—'}</td><td>${e.status === 'void' ? '—' : `+${formatPoints(e.points)}`}</td></tr>`).join('')}</tbody></table></section>`
    : '';

  return `${head}${gate}${how}${latest ? resultCard(latest, list, ctx) : ''}${current}${table}`;
}

export function renderLiveReasonForm(picks, list, chosen = {}) {
  return `<form id="live-reason-form"><p class="muted">Saying why makes the result something you can learn from.</p>${picks.map(t => {
    const st = list.find(s => s.ticker === t);
    return `<fieldset class="reason-set"><legend>${tickerMark(st)} ${esc(st.name)}</legend><div class="reason-opts">${reasons.map(r => `<label class="reason"><input type="radio" name="${t}" value="${r.id}" ${chosen[t] === r.id ? 'checked' : ''}><span>${esc(r.label)}</span></label>`).join('')}</div></fieldset>`;
  }).join('')}<p class="form-error" id="reason-error" role="alert"></p><button class="btn btn-primary wide" type="submit">Lock in picks</button></form>`;
}
