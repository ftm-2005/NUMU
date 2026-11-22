/** Leaderboard with real NUMU accounts (used when the server has accounts on). */
import { icon } from './icons.js';
import { esc, initials } from './views.js';
import { formatPoints } from './model.js';
import { rules } from './data.js';

const HUES = [152, 200, 28, 268, 340, 96, 220, 12, 180, 300];
const hue = id => HUES[[...String(id || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];
const face = (row, cls = '') => `<span class="avatar live-av ${cls}" style="--h:${hue(row.id)}">${esc(initials(row.name))}${row.online ? '<i class="live-dot" title="Online now"></i>' : ''}</span>`;

function seen(row) {
  if (row.online) return '<span class="live-online">Online</span>';
  if (!row.last_seen) return '<span class="muted">Not yet</span>';
  const s = (Date.now() - new Date(row.last_seen)) / 1000;
  const t = s < 3600 ? `${Math.max(1, Math.floor(s / 60))}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
  return `<span class="muted">${t} ago</span>`;
}

/** board: { data, loading, error }, ui: { scope, period } */
export function renderLiveLeaderboard(board, ui) {
  const d = board.data;
  const leagues = d?.leagues || [];
  const league = leagues.find(l => l.id === ui.scope);
  const rows = d?.rows || [];
  const podium = rows.slice(0, 3);
  const head = `<header class="page-head"><div><h1>Leaderboard</h1><p class="lede">Real NUMU players. Points come from lessons, challenges and the escape room, so learning moves you up too.</p></div>
    <div class="page-actions"><button class="btn btn-ghost" data-action="join-league">Join with a code</button><button class="btn btn-primary" data-action="create-league">${icon('plus', 16)} Create a league</button></div></header>`;
  const toolbar = `<div class="toolbar"><div class="chips" role="group" aria-label="Who to show"><button class="chip ${!league ? 'is-on' : ''}" data-action="board-scope" data-id="everyone">${icon('globe', 14)} Everyone</button>${leagues.map(l => `<button class="chip ${ui.scope === l.id ? 'is-on' : ''}" data-action="board-scope" data-id="${esc(l.id)}">${icon('users', 14)} ${esc(l.name)}</button>`).join('')}</div>
    <div class="seg" role="group" aria-label="Period"><button class="${ui.period === 'week' ? 'is-on' : ''}" data-action="board-period" data-id="week">This week</button><button class="${ui.period === 'season' ? 'is-on' : ''}" data-action="board-period" data-id="season">Season</button></div></div>`;
  const invite = league ? `<div class="invite">${icon('users', 18)}<span>${league.members} member${league.members === 1 ? '' : 's'}. Invite code <strong>${esc(league.code)}</strong></span><button class="btn btn-ghost sm" data-action="copy-code" data-id="${esc(league.code)}">${icon('copy', 14)} Copy code</button><button class="btn btn-ghost sm" data-action="leave-league" data-id="${esc(league.id)}">Leave</button></div>` : '';

  let body;
  if (board.error && !d) {
    body = `<section class="panel live-empty">${icon('info', 28)}<h2>Couldn’t load the leaderboard</h2><p class="muted">${esc(board.error)}</p><button class="btn btn-primary" data-action="board-retry">Try again</button></section>`;
  } else if (!d) {
    body = `<section class="panel live-loading" aria-busy="true">${Array.from({ length: 5 }, () => '<div class="live-skel"><span></span><i></i><b></b></div>').join('')}</section>`;
  } else {
    const lonely = rows.length < 2;
    body = `${lonely ? `<section class="panel live-invite">${icon('users', 26)}<div><h2>It’s just you so far</h2><p class="muted">Ask friends to make a NUMU account, or create a league and share the code. Everyone with an account shows up here.</p></div></section>` : ''}
    <ol class="podium">${[1, 0, 2].map(i => podium[i]).filter(Boolean).map(r => `<li class="place-${r.rank} ${r.is_you ? 'is-you' : ''}">${face(r, 'lg')}<strong>${r.is_you ? 'You' : esc(r.name)}</strong><span>${formatPoints(r.points)} pts</span><div class="block">${r.rank}</div></li>`).join('')}</ol>
    <table class="table board live-board"><thead><tr><th>#</th><th>Player</th><th>Level</th><th>Lessons</th><th>Streak</th><th>Last seen</th><th>Points</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.is_you ? 'is-you' : ''}"><td>${r.rank}</td><td><span class="who">${face(r, 'sm')}${r.is_you ? `${esc(r.name)} (you)` : esc(r.name)}</span></td><td>${esc(r.level || '—')}</td><td>${r.lessons}/12</td><td>${r.streak ? `${icon('flame', 14)} ${r.streak}` : '<span class="muted">0</span>'}</td><td>${seen(r)}</td><td><strong>${formatPoints(r.points)}</strong></td></tr>`).join('')}</tbody></table>`;
  }
  return `${head}${toolbar}${invite}${body}
  <section class="panel how-points"><h2>How points work</h2><ul><li><strong>+${rules.lessonXp}</strong> per lesson, <strong>+${rules.perfectBonus}</strong> for a perfect quick check</li><li><strong>+${rules.entryPoints} to +100</strong> per ranked round, based on your placement</li><li><strong>Up to +250</strong> for escaping the escape room</li><li>“This week” counts the last 7 days. “Season” counts everything.</li></ul></section>`;
}

/** Rows for the home page's weekly panel. */
export function homeBoardRows(board) {
  return (board?.data?.rows || []).slice(0, 5).map(r => ({ id: r.id, rank: r.rank, name: r.name, points: r.points, isYou: r.is_you }));
}
