import { stocks, sectors, lessons, terms, reasons, marketSnapshot } from './data.js';
import { formatPercent, formatPrice, sectorMix } from './model.js';
import { icon } from './icons.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sectorById = id => sectors.find(s => s.id === id);
const avg = arr => arr.reduce((a, b) => a + b, 0) / (arr.length || 1);
const sectorAvg = (id, key) => avg(stocks.filter(s => s.sector === id).map(s => s[key]));

export const agents = [
  { id: 'tutor', name: 'Tutor', icon: 'book', role: 'Explains any term or idea in plain words, with Qatar examples.',
    prompts: ['What is dividend yield?', 'Explain P/E like I’m new', 'How does the QSE trading day work?', 'What does T+2 mean?'] },
  { id: 'research', name: 'Company research', icon: 'search', role: 'A quick brief on any QSE company: what it does, how it earns and what moves it.',
    prompts: ['Brief me on QNBK', 'Brief me on Industries Qatar', 'Brief me on Baladna', 'Brief me on Nakilat'] },
  { id: 'coach', name: 'Pick coach', icon: 'target', role: 'Reviews your challenge picks before you lock in. Asks questions, never picks for you.',
    prompts: ['Review my picks', 'Is my mix diversified?', 'What should I check before locking in?'] },
  { id: 'brief', name: 'Market brief', icon: 'sun', role: 'A short summary of today’s sample market: index, movers, sectors and a word to learn.',
    prompts: ['Today’s market brief', 'Biggest movers', 'Which sector moved most?'] },
];

const lessonAction = id => { const l = lessons.find(x => x.id === id); return l ? { label: `Lesson: ${l.title}`, action: 'open-lesson', id } : null; };

function findStock(text) {
  const t = text.toLowerCase();
  return stocks.find(s => t.includes(s.ticker.toLowerCase()) || t.includes(s.name.toLowerCase().replace(/ \(.*\)/, '')) || (s.ticker === 'QGTS' && t.includes('nakilat')) || (s.ticker === 'QNNS' && t.includes('milaha')) || (s.ticker === 'QFLS' && t.includes('woqod')));
}

function tutor(text) {
  const t = text.toLowerCase();
  if (/trading day|hours|open|close/.test(t)) return { text: 'The QSE trades Sunday to Thursday. Orders can go in from 9:00 AM, matching starts at 9:30 AM and continuous trading runs to 1:00 PM. A closing auction sets the official close at about 1:10 PM. That’s why challenge picks lock at 9:30.', actions: [lessonAction('meet-qse')] };
  if (/p\/?e|price.to.earnings|earnings/.test(t)) return { text: 'P/E is the share price divided by yearly profit per share. If a share costs QAR 18 and earns QAR 1.80 a year per share, the P/E is 10: you pay 10 riyals for each riyal of profit. Low can mean cheap, or that people expect profit to fall. Compare within the same sector.', actions: [lessonAction('pe-ratio')] };
  const term = terms.find(x => t.includes(x.term.toLowerCase()) || t.includes(x.term.toLowerCase().split(' ')[0]));
  if (term) return { text: `${term.term}: ${term.meaning}`, actions: [lessonAction(term.lessonId)] };
  const lesson = lessons.find(l => l.title.toLowerCase().split(/\W+/).filter(w => w.length > 4).some(w => t.includes(w)));
  if (lesson) return { text: `${lesson.summary} The short version: ${lesson.takeaway}`, actions: [lessonAction(lesson.id)] };
  return { text: 'I can explain terms like dividend yield, P/E, tick size, T+2, the QE Index, diversification and the NIN. Try asking about one of those.', actions: [] };
}

function research(text) {
  const s = findStock(text);
  if (!s) return { text: 'Tell me a company or ticker, like QNBK, Ooredoo or Baladna, and I’ll give you a brief.', actions: [] };
  const sec = sectorById(s.sector);
  const peAvg = sectorAvg(s.sector, 'pe'), yAvg = sectorAvg(s.sector, 'yield');
  const peNote = s.pe < peAvg * 0.9 ? 'below' : s.pe > peAvg * 1.1 ? 'above' : 'close to';
  return {
    text: `<strong>${esc(s.name)} (${s.ticker})</strong>, ${esc(sec.short.toLowerCase())}.<br><br><strong>What it does.</strong> ${esc(s.about)}<br><strong>How it earns.</strong> ${esc(s.earns)}<br><strong>What moves it.</strong> ${esc(s.watch)}<br><br>Sample numbers: price QAR ${formatPrice(s.price)} (${formatPercent(s.change)} today), P/E ${s.pe.toFixed(1)}, ${peNote} the ${esc(sec.short.toLowerCase())} average of ${peAvg.toFixed(1)}. Yield ${s.yield.toFixed(1)}% vs ${yAvg.toFixed(1)}% for the sector.<br><br><strong>Questions worth asking:</strong> why is its P/E ${peNote} its peers, and can profits keep paying that dividend?`,
    html: true, actions: [{ label: `Open ${s.ticker}`, action: 'stock', id: s.ticker }, lessonAction(sec.lessonId)].filter(Boolean),
  };
}

function coach(text, state) {
  const picks = state.challenge.picks;
  if (!picks.length) return { text: 'You haven’t picked anything yet. Choose three stocks on the Compete page and I’ll review them with you before you lock in.', actions: [{ label: 'Go to Compete', action: 'goto', id: 'compete' }] };
  const t = text.toLowerCase();
  const mix = sectorMix(picks);
  const list = picks.map(tk => stocks.find(s => s.ticker === tk));
  if (/check|before/.test(t)) return { text: 'Before you lock in, ask yourself three things. 1) Do I know how each company makes money? 2) Are my picks driven by the same thing, like interest rates or oil prices? 3) Is my reason something I can check after the close? One day is mostly noise, so focus on reasoning you can learn from.', actions: [lessonAction('skill-vs-luck')] };
  const lines = list.map(s => { const peAvg = sectorAvg(s.sector, 'pe'); const r = reasons.find(x => x.id === state.challenge.reasons[s.ticker]); return `<li><strong>${s.ticker}</strong>, ${esc(sectorById(s.sector).short.toLowerCase())}. P/E ${s.pe.toFixed(1)} vs sector ${peAvg.toFixed(1)}.${r ? ` Your reason: ${esc(r.label.toLowerCase())}.` : ''}</li>`; }).join('');
  const hunch = picks.some(tk => state.challenge.reasons[tk] === 'hunch');
  return {
    text: `Here’s what I see in your ${picks.length === 3 ? 'three picks' : `${picks.length} pick${picks.length > 1 ? 's' : ''} so far`}:<ul>${lines}</ul>${esc(mix.note || 'Add more picks to see your sector mix.')}${hunch ? ' One pick is a hunch. Can you name a reason you could check after the close?' : ''}<br><br>I won’t tell you what to pick. That part is your call.`,
    html: true, actions: [mix.diversified ? null : lessonAction('diversify'), { label: 'Back to my picks', action: 'goto', id: 'compete' }].filter(Boolean),
  };
}

function brief(text) {
  const t = text.toLowerCase();
  const bySector = sectors.map(s => ({ ...s, move: avg(stocks.filter(x => x.sector === s.id).map(x => x.change)) })).sort((a, b) => b.move - a.move);
  const sorted = [...stocks].sort((a, b) => b.change - a.change);
  if (/sector/.test(t)) return { text: `Best sector today: ${bySector[0].short} at ${formatPercent(bySector[0].move)} on average. Weakest: ${bySector.at(-1).short} at ${formatPercent(bySector.at(-1).move)}. ${bySector.at(-1).explainer.split('. ')[1] || ''}`, actions: [lessonAction('diversify')] };
  if (/mover/.test(t)) return { text: `Top gainers: ${sorted.slice(0, 3).map(s => `${s.ticker} ${formatPercent(s.change)}`).join(', ')}. Biggest fallers: ${sorted.slice(-3).reverse().map(s => `${s.ticker} ${formatPercent(s.change)}`).join(', ')}. A big one-day move doesn’t tell you why. Check the company’s news before reading into it.`, actions: [{ label: `Open ${sorted[0].ticker}`, action: 'stock', id: sorted[0].ticker }] };
  const term = terms[Math.floor(Date.now() / 86400000) % terms.length];
  return { text: `<strong>Good morning.</strong> The ${marketSnapshot.name} is at ${marketSnapshot.value.toLocaleString('en-US', { minimumFractionDigits: 2 })}, ${formatPercent(marketSnapshot.change)}.<br>Leading: ${bySector[0].short.toLowerCase()} (${formatPercent(bySector[0].move)}). Lagging: ${bySector.at(-1).short.toLowerCase()} (${formatPercent(bySector.at(-1).move)}).<br>Top mover: ${sorted[0].name} ${formatPercent(sorted[0].change)}.<br><br>Word of the day: <strong>${esc(term.term)}</strong>. ${esc(term.meaning)}<br><br>Picks for the next round lock at 9:30 AM.`, html: true, actions: [lessonAction(term.lessonId), { label: 'Go to Compete', action: 'goto', id: 'compete' }].filter(Boolean) };
}

export function agentReply(agentId, text, state) {
  const fn = { tutor, research, coach, brief }[agentId] || tutor;
  return fn(text, state);
}

export function renderAgents(state, ui) {
  const a = agents.find(x => x.id === ui.agent) || agents[0];
  const chat = ui.chats[a.id] || [];
  return `<header class="page-head"><div><h1>Agents</h1><p class="lede">AI helpers that teach, research and coach you. They explain things. They never tell you what to buy.</p></div><span class="tag">${icon('info', 14)} Demo answers, scripted</span></header>
  <div class="agents-layout">
    <ul class="agent-list" role="list">${agents.map(x => `<li><button class="agent-card ${x.id === a.id ? 'is-on' : ''}" data-action="agent-select" data-id="${x.id}" aria-pressed="${x.id === a.id}"><span class="agent-icon">${icon(x.icon, 22)}</span><span><strong>${x.name}</strong><small>${x.role}</small></span></button></li>`).join('')}</ul>
    <section class="chat" aria-label="${a.name} conversation">
      <header class="chat-head"><span class="agent-icon">${icon(a.icon, 22)}</span><div><h2>${a.name}</h2><p>${a.role}</p></div>${chat.length ? `<button class="btn btn-ghost sm" data-action="agent-clear">Clear</button>` : ''}</header>
      <div class="chat-log" id="chat-log" aria-live="polite">${chat.length ? chat.map(m => m.from === 'you' ? `<div class="msg you">${esc(m.text)}</div>` : m.typing ? `<div class="msg agent typing"><span></span><span></span><span></span></div>` : `<div class="msg agent">${m.html ? m.text : esc(m.text)}${m.actions?.length ? `<div class="msg-actions">${m.actions.map(x => `<button class="btn btn-ghost sm" data-action="${x.action}" data-id="${esc(x.id)}">${esc(x.label)}</button>`).join('')}</div>` : ''}</div>`).join('') : `<div class="chat-empty">${icon(a.icon, 30)}<p>Ask ${a.name.toLowerCase() === 'tutor' ? 'the Tutor' : a.name} something, or start with one of these.</p></div>`}</div>
      <div class="prompts">${a.prompts.map(p => `<button class="chip" data-action="agent-prompt" data-id="${esc(p)}">${esc(p)}</button>`).join('')}</div>
      <form id="agent-form" class="chat-input"><label class="sr-only" for="agent-text">Message ${a.name}</label><input id="agent-text" name="text" autocomplete="off" placeholder="Ask ${esc(a.name)}…" maxlength="200"><button class="btn btn-primary" type="submit">Send</button></form>
    </section>
  </div>
  <p class="fine">${icon('shield', 14)} Agents explain and teach using NUMU’s sample data. A live version would connect to an AI model and licensed QSE data. Not investment advice.</p>`;
}
