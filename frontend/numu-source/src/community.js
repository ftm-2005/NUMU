/**
 * Community: channels and direct messages between real NUMU accounts.
 *
 * The page lives in one persistent node (like the escape room), so a half-typed
 * message survives app re-renders. While it's open it polls the server every few
 * seconds; elsewhere, app.js asks for the unread count now and then.
 */
import { icon } from './icons.js';
import {
  communityPoll, communityUnread, olderMessages, createChannel, joinChannel, leaveChannel,
  sendMessage, markRead, editMessage, deleteMessage, reactToMessage, openDm
} from './api.js';

const POLL_MS = 3000;
const CHANNEL_KEY = 'numu-community-channel';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
const HUES = [152, 200, 28, 268, 340, 96, 220, 12, 180, 300];
const hue = id => HUES[[...String(id || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];
const avatar = (person, size = 'md') => `<span class="cm-av cm-av-${size}" style="--h:${hue(person.id)}" aria-hidden="true">${esc(initials(person.name))}${person.online != null ? `<i class="cm-dot ${person.online ? 'is-on' : ''}"></i>` : ''}</span>`;

let node = null, app = null;

export function renderCommunity() { return '<div id="community-slot"></div>'; }

export function attachCommunity(slot, opts = {}) {
  if (!slot) return;
  if (!node) {
    node = document.createElement('div');
    node.id = 'community-root';
    app = createCommunity(node, opts);
  }
  app.setOptions(opts);
  slot.replaceWith(node);
  app.show();
}

export function leaveCommunity() { app?.hide(); }

/** Unread total for the nav badge (null when it couldn't be checked). */
export async function fetchUnread() {
  try { return (await communityUnread()).unread || 0; } catch { return null; }
}

function createCommunity(root, initial) {
  let opts = initial;
  const s = {
    data: null, error: '', channelId: load(CHANNEL_KEY), channel: null, messages: [], view: 'channel',
    replyTo: null, editing: null, hasMore: true, loadingOlder: false, sending: [], panel: 'chat', showPeople: false,
    pickerFor: null, timer: null, visible: false, lastSig: '', lastSideSig: '', seq: 0
  };

  root.innerHTML = `
    <div class="cm">
      <aside class="cm-side" aria-label="Channels and messages"></aside>
      <section class="cm-main" aria-label="Conversation">
        <header class="cm-head"></header>
        <div class="cm-browse" hidden></div>
        <div class="cm-scroll" tabindex="0" aria-live="polite" aria-relevant="additions"><div class="cm-msgs"></div></div>
        <form class="cm-compose" autocomplete="off">
          <div class="cm-replying" hidden></div>
          <div class="cm-compose-row">
            <textarea rows="1" maxlength="2000" placeholder="Message" aria-label="Message"></textarea>
            <button type="submit" class="cm-send" aria-label="Send">${icon('send', 18)}</button>
          </div>
          <p class="cm-hint">Enter to send · Shift+Enter for a new line · Be kind, no financial advice</p>
        </form>
      </section>
      <aside class="cm-people" aria-label="People"></aside>
    </div>
    <div class="cm-picker" hidden role="menu" aria-label="React"></div>
    <dialog class="cm-dialog"><form method="dialog" class="cm-dialog-form"></form></dialog>`;

  const $ = sel => root.querySelector(sel);
  const side = $('.cm-side'), head = $('.cm-head'), scroll = $('.cm-scroll'), list = $('.cm-msgs');
  const browse = $('.cm-browse'), form = $('.cm-compose'), box = form.querySelector('textarea');
  const replying = $('.cm-replying'), people = $('.cm-people'), picker = $('.cm-picker');
  const dialog = $('.cm-dialog'), dialogForm = dialog.querySelector('form');

  /** Small in-page dialog. Resolves with the form's values, or null if cancelled. */
  function ask({ title, text = '', fields = '', confirm = 'OK', danger = false }) {
    dialogForm.innerHTML = `<h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${fields}<p class="cm-dialog-error" role="alert"></p>
      <div class="cm-dialog-actions"><button type="button" class="btn btn-ghost" value="cancel" data-cm-dialog-cancel>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" value="ok">${esc(confirm)}</button></div>`;
    dialog.showModal();
    (dialogForm.querySelector('input') || dialogForm.querySelector('[value="ok"]')).focus();
    return new Promise(resolve => {
      const done = value => { dialog.close(); dialogForm.onsubmit = null; dialog.oncancel = null; resolve(value); };
      dialogForm.querySelector('[data-cm-dialog-cancel]').onclick = () => done(null);
      dialog.oncancel = e => { e.preventDefault(); done(null); };
      dialogForm.onsubmit = e => { e.preventDefault(); done(Object.fromEntries(new FormData(dialogForm))); };
    });
  }

  /* ---------- data ---------- */
  async function refresh({ force = false } = {}) {
    const seq = ++s.seq;      // only the newest request may update the page
    try {
      const data = await communityPoll(s.view === 'channel' ? s.channelId : null);
      if (seq !== s.seq) return;
      s.error = '';
      s.data = data;
      if (!s.channelId || (s.view === 'channel' && !data.channel)) {
        const first = data.channels.find(c => c.joined) || data.channels[0];
        if (first && first.id !== s.channelId) { pick(first.id); return; }
      }
      if (data.channel) {
        const switched = s.channel?.id !== data.channel.id;
        s.channel = data.channel;
        mergeLatest(data.messages || [], switched);
      }
      paint(force);
      markSeen();
    } catch (error) {
      if (seq !== s.seq) return;
      s.error = error.message || 'Could not reach the community.';
      paint(true);
    }
  }

  // Keep older pages we've loaded, replace the latest page with the fresh one.
  function mergeLatest(latest, switched) {
    if (switched) { s.messages = latest; s.hasMore = latest.length >= 50; return; }
    const firstNew = latest[0]?.id ?? Infinity;
    s.messages = [...s.messages.filter(m => m.id < firstNew), ...latest];
    const real = new Set(latest.map(m => m.body + '|' + m.author.id));
    s.sending = s.sending.filter(p => !real.has(p.body + '|' + p.author.id) || p.failed);
  }

  function markSeen() {
    const last = s.messages.at(-1);
    if (!s.visible || !last || !s.channel?.joined || document.hidden) return;
    if (last.id > (s.channel.last_read_id || 0)) {
      s.channel.last_read_id = last.id;
      markRead(s.channel.id, last.id).catch(() => {});
      const item = [...(s.data?.channels || []), ...(s.data?.dms || [])].find(c => c.id === s.channel.id);
      if (item && item.unread) { item.unread = 0; paintSide(); opts.onUnread?.(total()); }
    }
  }

  const total = () => [...(s.data?.channels || []), ...(s.data?.dms || [])].reduce((n, c) => n + (c.unread || 0), 0);

  function schedule() {
    clearTimeout(s.timer);
    if (!s.visible) return;
    s.timer = setTimeout(async () => { if (!document.hidden) await refresh(); schedule(); }, POLL_MS);
  }

  function pick(id) {
    s.channelId = id; s.view = 'channel'; s.channel = null; s.messages = []; s.replyTo = null; s.editing = null;
    s.panel = 'chat'; s.lastSig = ''; save(CHANNEL_KEY, id);
    paint(true);
    refresh({ force: true }).then(() => { scrollToEnd(); box.focus({ preventScroll: true }); });
  }

  /* ---------- painting ---------- */
  function paint(force) {
    root.querySelector('.cm').dataset.panel = s.panel;
    root.querySelector('.cm').classList.toggle('show-people', s.showPeople);
    paintSide(force);
    paintHead();
    paintPeople();
    browse.hidden = s.view !== 'browse';
    scroll.hidden = form.hidden = s.view === 'browse';
    if (s.view === 'browse') paintBrowse(); else paintMessages(force);
    opts.onUnread?.(total());
  }

  function paintSide(force) {
    const d = s.data;
    const sig = JSON.stringify([d?.channels, d?.dms, s.channelId, s.view, s.error]);
    if (!force && sig === s.lastSideSig) return;
    s.lastSideSig = sig;
    const joined = (d?.channels || []).filter(c => c.joined);
    const item = c => `<button type="button" class="cm-item ${c.id === s.channelId && s.view === 'channel' ? 'is-on' : ''} ${c.unread ? 'has-unread' : ''}" data-cm-open="${c.id}">
        ${c.kind === 'dm' ? avatar({ id: c.other_id, name: c.name, online: c.online }, 'sm') : `<span class="cm-hash">${icon('hash', 16)}</span>`}
        <span class="cm-item-name">${esc(c.name)}</span>${c.unread ? `<span class="cm-badge">${c.unread > 99 ? '99+' : c.unread}</span>` : ''}</button>`;
    side.innerHTML = `
      <div class="cm-side-head"><h2>Community</h2><button type="button" class="cm-icon-btn" data-cm-new aria-label="Create a channel" title="Create a channel">${icon('plus', 18)}</button></div>
      ${s.error && !d ? `<p class="cm-side-error">${esc(s.error)}</p>` : ''}
      <div class="cm-side-scroll">
        <p class="cm-label">Channels</p>
        ${joined.map(item).join('') || '<p class="cm-empty-line">You haven’t joined any channels yet.</p>'}
        <button type="button" class="cm-item cm-browse-btn ${s.view === 'browse' ? 'is-on' : ''}" data-cm-browse><span class="cm-hash">${icon('search', 16)}</span><span class="cm-item-name">Browse channels</span></button>
        <p class="cm-label">Direct messages</p>
        ${(d?.dms || []).map(item).join('') || '<p class="cm-empty-line">Tap someone in People to message them.</p>'}
      </div>`;
  }

  function paintHead() {
    if (s.view === 'browse') {
      head.innerHTML = `<button type="button" class="cm-icon-btn cm-back" data-cm-back aria-label="Back to channels">${icon('arrow-left', 18)}</button>
        <div class="cm-head-title"><h3>Browse channels</h3><p>Join a channel to chat and get its messages in your list.</p></div>`;
      return;
    }
    const c = s.channel;
    if (!c) { head.innerHTML = `<button type="button" class="cm-icon-btn cm-back" data-cm-back aria-label="Back to channels">${icon('arrow-left', 18)}</button><div class="cm-head-title"><h3>${s.data ? 'Pick a channel' : 'Loading…'}</h3></div>`; return; }
    const info = [...(s.data?.channels || []), ...(s.data?.dms || [])].find(x => x.id === c.id) || {};
    const dm = c.kind === 'dm';
    head.innerHTML = `<button type="button" class="cm-icon-btn cm-back" data-cm-back aria-label="Back to channels">${icon('arrow-left', 18)}</button>
      ${dm ? avatar({ id: info.other_id, name: info.name, online: info.online }, 'sm') : `<span class="cm-hash big">${icon('hash', 20)}</span>`}
      <div class="cm-head-title"><h3>${esc(dm ? info.name || 'Direct message' : c.name)}</h3>
        <p>${dm ? (info.online ? 'Online now' : 'Direct message') : esc(c.description || 'Say hi!')}${!dm && info.members ? ` · ${info.members} member${info.members === 1 ? '' : 's'}` : ''}</p></div>
      <div class="cm-head-actions">
        ${!dm && c.joined && c.slug !== 'general' ? `<button type="button" class="btn btn-ghost sm" data-cm-leave>Leave</button>` : ''}
        <button type="button" class="cm-icon-btn cm-people-btn" data-cm-people aria-label="Show people" aria-pressed="${s.showPeople}">${icon('users', 18)}</button>
      </div>`;
  }

  function paintBrowse() {
    const chans = s.data?.channels || [];
    browse.innerHTML = `<div class="cm-browse-grid">${chans.map(c => `
      <article class="cm-card"><div class="cm-card-top"><span class="cm-hash">${icon('hash', 18)}</span><h4>${esc(c.name)}</h4></div>
        <p>${esc(c.description || 'No description yet.')}</p>
        <div class="cm-card-foot"><small>${c.members} member${c.members === 1 ? '' : 's'}${c.last_message_at ? ` · active ${ago(c.last_message_at)}` : ''}</small>
          ${c.joined ? `<button type="button" class="btn btn-ghost sm" data-cm-open="${c.id}">Open</button>` : `<button type="button" class="btn btn-primary sm" data-cm-join="${c.id}">Join</button>`}</div></article>`).join('')}
      <button type="button" class="cm-card cm-card-new" data-cm-new>${icon('plus', 22)}<strong>Create a channel</strong><small>Start a space for a topic</small></button></div>`;
  }

  function paintPeople() {
    const all = (s.data?.people || []);
    const on = all.filter(p => p.online), off = all.filter(p => !p.online);
    const row = p => `<button type="button" class="cm-person" ${p.is_you ? 'disabled' : `data-cm-dm="${p.id}"`} title="${p.is_you ? 'You' : `Message ${esc(p.name)}`}">
        ${avatar(p, 'sm')}<span><strong>${esc(p.name)}${p.is_you ? ' (you)' : ''}</strong><small>${p.online ? esc(p.level || 'Online') : `Seen ${ago(p.last_seen)}`}</small></span>
        ${p.is_you ? '' : `<span class="cm-person-msg">${icon('chat', 16)}</span>`}</button>`;
    people.innerHTML = `<div class="cm-people-head"><h3>People</h3><button type="button" class="cm-icon-btn" data-cm-people aria-label="Close people">${icon('close', 16)}</button></div>
      <div class="cm-side-scroll"><p class="cm-label">Online — ${on.length}</p>${on.map(row).join('')}
      <p class="cm-label">Offline — ${off.length}</p>${off.map(row).join('') || '<p class="cm-empty-line">Everyone’s here!</p>'}</div>`;
  }

  function paintMessages(force) {
    const all = [...s.messages, ...s.sending.filter(p => p.channel === s.channel?.id)];
    const sig = JSON.stringify([all, s.editing, s.replyTo?.id, s.error, s.channel?.joined, s.hasMore]);
    if (!force && sig === s.lastSig) return;
    s.lastSig = sig;
    const nearEnd = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 120;
    const fromBottom = scroll.scrollHeight - scroll.scrollTop;

    let html = '';
    if (s.error && s.data) html += `<p class="cm-banner">${icon('info', 16)} ${esc(s.error)} Retrying…</p>`;
    if (!s.channel && !s.error) html += skeleton();
    if (s.channel) {
      if (s.hasMore && s.messages.length) html += `<button type="button" class="cm-older" data-cm-older ${s.loadingOlder ? 'disabled' : ''}>${s.loadingOlder ? 'Loading…' : 'Load earlier messages'}</button>`;
      if (!s.hasMore || !s.messages.length) html += welcome();
    }
    let prev = null, prevDay = '';
    for (const m of all) {
      const day = dayLabel(m.created_at);
      if (day !== prevDay) { html += `<div class="cm-day"><span>${day}</span></div>`; prevDay = day; prev = null; }
      const grouped = prev && prev.author.id === m.author.id && !m.reply && new Date(m.created_at) - new Date(prev.created_at) < 5 * 60e3;
      html += message(m, grouped);
      prev = m;
    }
    list.innerHTML = html;
    if (s.channel && !s.channel.joined && s.channel.kind === 'public') {
      form.classList.add('is-preview');
      box.placeholder = `Join #${s.channel.name} to chat`;
    } else {
      form.classList.remove('is-preview');
      box.placeholder = s.channel ? (s.channel.kind === 'dm' ? 'Message' : `Message #${s.channel.name}`) : 'Message';
    }
    replying.hidden = !s.replyTo;
    replying.innerHTML = s.replyTo ? `<span>${icon('reply', 14)} Replying to <b>${esc(s.replyTo.author.name)}</b></span><button type="button" class="cm-icon-btn" data-cm-cancel-reply aria-label="Cancel reply">${icon('close', 14)}</button>` : '';
    if (nearEnd || force) scrollToEnd(); else scroll.scrollTop = scroll.scrollHeight - fromBottom;
  }

  function welcome() {
    const c = s.channel;
    if (c.kind === 'dm') {
      const info = (s.data?.dms || []).find(x => x.id === c.id) || {};
      return `<div class="cm-welcome">${avatar({ id: info.other_id, name: info.name }, 'lg')}<h3>${esc(info.name || 'Direct message')}</h3><p>This is the start of your conversation. Say hello!</p></div>`;
    }
    return `<div class="cm-welcome"><span class="cm-hash huge">${icon('hash', 30)}</span><h3>Welcome to #${esc(c.name)}</h3><p>${esc(c.description || 'This is the very beginning of the channel.')}</p></div>`;
  }

  function skeleton() {
    return Array.from({ length: 4 }, (_, i) => `<div class="cm-skel"><span></span><div><i style="width:${90 + i * 30}px"></i><i style="width:${180 + (i % 2) * 120}px"></i></div></div>`).join('');
  }

  function message(m, grouped) {
    const pending = m.pending ? (m.failed ? 'is-failed' : 'is-pending') : '';
    const editing = s.editing === m.id;
    const body = m.deleted ? '<em class="cm-deleted">Message deleted</em>'
      : editing ? `<form class="cm-edit" data-cm-edit-form="${m.id}"><textarea maxlength="2000" rows="2">${esc(m.body)}</textarea><div><button type="button" class="btn btn-ghost sm" data-cm-edit-cancel>Cancel</button><button class="btn btn-primary sm">Save</button></div><small>Escape to cancel · Enter to save</small></form>`
      : `<div class="cm-text">${format(m.body)}${m.edited ? ' <small class="cm-edited">(edited)</small>' : ''}</div>`;
    const reply = m.reply ? `<button type="button" class="cm-reply-ref" data-cm-jump="${m.reply.id}">${icon('reply', 13)}<b>${esc(m.reply.author)}</b><span>${m.reply.body ? esc(m.reply.body) : '<em>deleted message</em>'}</span></button>` : '';
    const reacts = (m.reactions || []).length ? `<div class="cm-reacts">${m.reactions.map(r => `<button type="button" class="cm-react ${r.mine ? 'is-mine' : ''}" data-cm-react="${m.id}" data-emoji="${esc(r.emoji)}" title="${esc(r.names.join(', '))}">${r.emoji} <b>${r.count}</b></button>`).join('')}<button type="button" class="cm-react cm-react-add" data-cm-pick="${m.id}" aria-label="Add reaction">${icon('smile', 15)}</button></div>` : '';
    const tools = m.pending || m.deleted || editing ? '' : `<div class="cm-tools" role="toolbar" aria-label="Message actions">
      <button type="button" data-cm-pick="${m.id}" aria-label="React" title="React">${icon('smile', 16)}</button>
      <button type="button" data-cm-reply="${m.id}" aria-label="Reply" title="Reply">${icon('reply', 16)}</button>
      ${m.mine ? `<button type="button" data-cm-edit="${m.id}" aria-label="Edit" title="Edit">${icon('edit', 16)}</button><button type="button" data-cm-delete="${m.id}" aria-label="Delete" title="Delete" class="danger">${icon('trash', 16)}</button>` : ''}</div>`;
    const time = new Date(m.created_at);
    const clock = time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (grouped) return `<div class="cm-msg is-grouped ${pending}" id="m-${m.id}"><span class="cm-gutter"><time datetime="${esc(m.created_at)}">${clock}</time></span><div class="cm-body">${body}${reacts}${m.failed ? failedNote(m) : ''}</div>${tools}</div>`;
    return `<div class="cm-msg ${pending}" id="m-${m.id}">${reply}<div class="cm-msg-row">${avatar(m.author)}<div class="cm-body">
      <div class="cm-meta"><strong style="--h:${hue(m.author.id)}">${esc(m.author.name)}</strong>${m.author.level ? `<span class="cm-tag">${esc(m.author.level)}</span>` : ''}<time datetime="${esc(m.created_at)}" title="${esc(time.toLocaleString())}">${dayLabel(m.created_at) === 'Today' ? `Today at ${clock}` : `${dayLabel(m.created_at)} ${clock}`}</time></div>
      ${body}${reacts}${m.failed ? failedNote(m) : ''}</div></div>${tools}</div>`;
  }

  const failedNote = m => `<p class="cm-failed">Couldn’t send. <button type="button" data-cm-retry="${m.id}">Try again</button> · <button type="button" data-cm-discard="${m.id}">Delete</button></p>`;

  function scrollToEnd() { scroll.scrollTop = scroll.scrollHeight; }

  /* ---------- actions ---------- */
  async function send(text) {
    const body = text.trim();
    if (!body || !s.channel) return;
    if (!s.channel.joined && s.channel.kind === 'public') { await doJoin(s.channel.id); }
    const temp = { id: `tmp-${Date.now()}`, channel: s.channel.id, pending: true, author: { id: opts.me?.id, name: opts.me?.name || 'You' }, mine: true, body, created_at: new Date().toISOString(), reactions: [], reply: s.replyTo ? { id: s.replyTo.id, author: s.replyTo.author.name, body: s.replyTo.body.slice(0, 140) } : null, replyId: s.replyTo?.id || null };
    s.sending.push(temp);
    s.replyTo = null;
    paintMessages(true);
    try {
      await sendMessage(temp.channel, body, temp.replyId);
      await refresh();
    } catch (error) {
      temp.failed = true; temp.error = error.message;
      opts.toast?.(error.message);
      paintMessages(true);
    }
  }

  async function doJoin(id) {
    try {
      await joinChannel(id);
      if (s.channel?.id === id) s.channel.joined = true;
      await refresh({ force: true });
    } catch (error) { opts.toast?.(error.message); }
  }

  function openPicker(id, anchor) {
    s.pickerFor = id;
    picker.innerHTML = (s.data?.emojis || ['👍', '❤️', '😂', '🔥', '🎉']).map(e => `<button type="button" role="menuitem" data-cm-emoji="${esc(e)}">${e}</button>`).join('');
    picker.hidden = false;
    const r = anchor.getBoundingClientRect(), host = root.getBoundingClientRect();
    const w = picker.offsetWidth || 240;
    picker.style.left = `${Math.max(8, Math.min(r.right - host.left - w, host.width - w - 8))}px`;
    picker.style.top = `${r.top - host.top - picker.offsetHeight - 6 < 0 ? r.bottom - host.top + 6 : r.top - host.top - picker.offsetHeight - 6}px`;
    picker.querySelector('button')?.focus();
  }
  function closePicker() { picker.hidden = true; s.pickerFor = null; }

  async function react(id, emoji) {
    const m = s.messages.find(x => x.id === id);
    if (m) {   // show it straight away; the next poll confirms
      const r = m.reactions.find(x => x.emoji === emoji);
      if (r) { r.mine = !r.mine; r.count += r.mine ? 1 : -1; if (!r.count) m.reactions = m.reactions.filter(x => x !== r); }
      else m.reactions.push({ emoji, count: 1, mine: true, names: [opts.me?.name || 'You'] });
      paintMessages(true);
    }
    try { await reactToMessage(id, emoji); } catch (error) { opts.toast?.(error.message); }
    refresh();
  }

  root.addEventListener('click', async e => {
    const t = e.target.closest('button, a');
    if (!picker.hidden && !e.target.closest('.cm-picker') && !e.target.closest('[data-cm-pick]')) closePicker();
    if (!t) {   // touch screens have no hover: a tap on a message shows its actions
      const msg = e.target.closest('.cm-msg');
      root.querySelectorAll('.cm-msg.is-active').forEach(x => x !== msg && x.classList.remove('is-active'));
      if (msg && !e.target.closest('.cm-edit') && window.matchMedia('(hover: none)').matches) msg.classList.toggle('is-active');
      return;
    }
    const d = t.dataset;
    if (d.cmOpen) pick(d.cmOpen);
    else if ('cmBrowse' in d) { s.view = 'browse'; s.panel = 'chat'; paint(true); refresh(); }
    else if ('cmBack' in d) { s.panel = 'list'; if (s.view === 'browse') s.view = 'channel'; paint(true); }
    else if ('cmPeople' in d) { s.showPeople = !s.showPeople; paint(true); }
    else if (d.cmJoin) { t.disabled = true; await doJoin(d.cmJoin); pick(d.cmJoin); }
    else if ('cmLeave' in d) {
      if (!await ask({ title: `Leave #${s.channel.name}?`, text: 'You can join again any time from Browse channels.', confirm: 'Leave channel', danger: true })) return;
      try { await leaveChannel(s.channel.id); s.channelId = null; await refresh({ force: true }); } catch (error) { opts.toast?.(error.message); }
    }
    else if ('cmNew' in d) newChannelDialog();
    else if (d.cmDm) {
      t.disabled = true;
      try { const { channel_id } = await openDm(d.cmDm); s.showPeople = false; pick(channel_id); } catch (error) { opts.toast?.(error.message); t.disabled = false; }
    }
    else if ('cmOlder' in d) loadOlder();
    else if (d.cmReply) { s.replyTo = s.messages.find(m => m.id === +d.cmReply); paintMessages(true); box.focus(); }
    else if ('cmCancelReply' in d) { s.replyTo = null; paintMessages(true); }
    else if (d.cmEdit) { s.editing = +d.cmEdit; paintMessages(true); const ta = list.querySelector('.cm-edit textarea'); ta?.focus(); ta?.setSelectionRange(ta.value.length, ta.value.length); }
    else if ('cmEditCancel' in d) { s.editing = null; paintMessages(true); }
    else if (d.cmDelete) {
      if (!await ask({ title: 'Delete message?', text: 'This can’t be undone.', confirm: 'Delete', danger: true })) return;
      try { await deleteMessage(+d.cmDelete); await refresh({ force: true }); } catch (error) { opts.toast?.(error.message); }
    }
    else if (d.cmPick) { s.pickerFor === +d.cmPick && !picker.hidden ? closePicker() : openPicker(+d.cmPick, t); }
    else if (d.cmEmoji) { const id = s.pickerFor; closePicker(); react(id, d.cmEmoji); }
    else if (d.cmReact) react(+d.cmReact, d.emoji);
    else if (d.cmJump) { const el = root.querySelector(`#m-${d.cmJump}`); if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('is-flash'); setTimeout(() => el.classList.remove('is-flash'), 1400); } }
    else if (d.cmRetry) { const p = s.sending.find(x => x.id === d.cmRetry); if (p) { s.sending = s.sending.filter(x => x !== p); s.replyTo = null; send(p.body); } }
    else if (d.cmDiscard) { s.sending = s.sending.filter(x => x.id !== d.cmDiscard); paintMessages(true); }
  });

  async function loadOlder() {
    if (s.loadingOlder || !s.messages.length) return;
    s.loadingOlder = true; paintMessages(true);
    try {
      const { messages } = await olderMessages(s.channel.id, s.messages[0].id);
      const before = scroll.scrollHeight - scroll.scrollTop;
      s.messages = [...messages, ...s.messages];
      s.hasMore = messages.length >= 50;
      s.loadingOlder = false; s.lastSig = '';
      paintMessages(false);
      scroll.scrollTop = scroll.scrollHeight - before;
    } catch (error) { s.loadingOlder = false; opts.toast?.(error.message); paintMessages(true); }
  }

  form.addEventListener('submit', e => { e.preventDefault(); const v = box.value; box.value = ''; grow(); send(v); });
  box.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
    if (e.key === 'Escape' && s.replyTo) { s.replyTo = null; paintMessages(true); }
    if (e.key === 'ArrowUp' && !box.value) {     // edit your last message, like Discord
      const mine = [...s.messages, ...s.sending.filter(p => p.channel === s.channel?.id)].reverse().find(m => m.mine && !m.deleted);
      if (mine?.pending) return;     // still sending: nothing to edit yet
      if (mine) { e.preventDefault(); s.editing = mine.id; paintMessages(true); list.querySelector('.cm-edit textarea')?.focus(); }
    }
  });
  const grow = () => { box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight, 160)}px`; };
  box.addEventListener('input', grow);

  list.addEventListener('submit', async e => {
    const f = e.target.closest('[data-cm-edit-form]');
    if (!f) return;
    e.preventDefault();
    const id = +f.dataset.cmEditForm, body = f.querySelector('textarea').value.trim();
    if (!body) return;
    s.editing = null;
    const m = s.messages.find(x => x.id === id);
    if (m) { m.body = body; m.edited = true; }
    paintMessages(true);
    try { await editMessage(id, body); refresh(); } catch (error) { opts.toast?.(error.message); }
  });
  list.addEventListener('keydown', e => {
    const ta = e.target.closest('.cm-edit textarea');
    if (!ta) return;
    if (e.key === 'Escape') { s.editing = null; paintMessages(true); box.focus(); }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ta.form.requestSubmit(); }
  });
  picker.addEventListener('keydown', e => { if (e.key === 'Escape') closePicker(); });
  scroll.addEventListener('scroll', () => { if (scroll.scrollTop < 40 && s.hasMore && s.messages.length >= 50) loadOlder(); markSeen(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && s.visible) refresh(); });

  async function newChannelDialog() {
    const v = await ask({
      title: 'Create a channel',
      text: 'Channels are where people talk about a topic. Anyone on NUMU can find and join it.',
      fields: `<label class="cm-field"><span>Name</span><span class="cm-field-hash">${icon('hash', 16)}<input name="name" required minlength="2" maxlength="32" placeholder="dividend-hunters" autocomplete="off"></span></label>
        <label class="cm-field"><span>What’s it about? <small>(optional)</small></span><input name="description" maxlength="140" placeholder="Stocks that pay you back" autocomplete="off"></label>`,
      confirm: 'Create channel'
    });
    if (!v) return;
    try {
      const { channel } = await createChannel(v.name, v.description || '');
      opts.toast?.(`#${channel.name} is ready.`);
      pick(channel.id);
    } catch (error) { opts.toast?.(error.message); }
  }

  return {
    setOptions(next) { opts = next; },
    show() {
      s.visible = true;
      if (!s.data) paint(true);
      refresh({ force: true }).then(scrollToEnd);
      schedule();
    },
    hide() { s.visible = false; clearTimeout(s.timer); closePicker(); }
  };
}

/* ---------- formatting ---------- */
function format(text) {
  let html = esc(text);
  html = html.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, url => `<a href="${url}" target="_blank" rel="noopener noreferrer nofollow">${url}</a>`);
  html = html.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, '$1<em>$2</em>');
  html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  html = html.replace(/(^|\s)\$([A-Z]{2,6})\b/g, '$1<span class="cm-ticker">$$$2</span>');
  html = html.replace(/(^|\s)@([\p{L}\d_.-]{2,30})/gu, '$1<span class="cm-mention">@$2</span>');
  return html.replace(/\n/g, '<br>');
}

function dayLabel(iso) {
  const d = new Date(iso), today = new Date();
  const key = x => x.toDateString();
  if (key(d) === key(today)) return 'Today';
  const y = new Date(today); y.setDate(y.getDate() - 1);
  if (key(d) === key(y)) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
}

function ago(iso) {
  if (!iso) return 'a while ago';
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function load(key) { try { return localStorage.getItem(key); } catch { return null; } }
function save(key, value) { try { localStorage.setItem(key, value); } catch {} }
