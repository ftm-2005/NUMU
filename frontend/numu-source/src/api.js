
const API_URL =
  ["localhost", "127.0.0.1"].includes(window.location.hostname)
    ? "http://127.0.0.1:8000/api"
    : "/api";

// ---------- Account session ----------
// The session (tokens + user) lives in localStorage when "Keep me logged in"
// is ticked, otherwise in sessionStorage. Passwords are never stored.
const AUTH_KEY = "numu-auth-v1";

function readSession() {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const saved = JSON.parse(store.getItem(AUTH_KEY));
      if (saved?.access_token) return { ...saved, store };
    } catch {}
  }
  return null;
}

function writeSession(session, store) {
  clearSession();
  try {
    store.setItem(AUTH_KEY, JSON.stringify({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      user: session.user
    }));
  } catch {}
}

export function clearSession() {
  try { sessionStorage.removeItem(AUTH_KEY); } catch {}
  try { localStorage.removeItem(AUTH_KEY); } catch {}
}

export function hasSession() {
  return !!readSession();
}

export function sessionUser() {
  return readSession()?.user || null;
}

async function send(path, options = {}, token = null) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers
    }
  });

  let data = {};
  try { data = await response.json(); } catch {}

  return { response, data };
}

// One refresh at a time, shared by every request that hits a 401.
let refreshing = null;

function refreshSession(saved) {
  refreshing ||= (async () => {
    try {
      const { response, data } = await send("/auth/refresh", {
        method: "POST",
        body: JSON.stringify({ refresh_token: saved.refresh_token })
      });
      if (!response.ok) return null;
      writeSession(data, saved.store);
      return data.access_token;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function apiRequest(path, options = {}) {
  const saved = readSession();
  let { response, data } = await send(path, options, saved?.access_token);

  // Access tokens are short-lived: renew once, then retry.
  if (response.status === 401 && saved?.refresh_token) {
    const token = await refreshSession(saved);

    if (token) {
      ({ response, data } = await send(path, options, token));
    } else {
      clearSession();
      window.dispatchEvent(new Event("numu:signed-out"));
    }
  }

  if (!response.ok) {
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : "Request failed"
    );
  }

  return data;
}

// Real accounts are on when the server has Supabase set up.
// Otherwise (or if the server can't be reached) the demo login is used.
let accountsEnabled = null;

export async function accountsAreEnabled() {
  if (accountsEnabled === null) {
    try {
      accountsEnabled = !!(await apiRequest("/auth/status")).enabled;
    } catch {
      return false;
    }
  }
  return accountsEnabled;
}

function sessionStore(remember) {
  return remember ? localStorage : sessionStorage;
}

// Returns the user, or null when the email must be confirmed first.
export async function signUp({ name, email, password, remember }) {
  const data = await apiRequest("/auth/signup", {
    method: "POST",
    body: JSON.stringify({ name, email, password })
  });
  if (!data.access_token) return null;
  writeSession(data, sessionStore(remember));
  return data.user;
}

export async function logIn({ email, password, remember }) {
  const data = await apiRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });
  writeSession(data, sessionStore(remember));
  return data.user;
}

// Password reset: the email's link comes back to the site with a short-lived session.
export function requestPasswordReset(email) {
  return apiRequest("/auth/forgot", { method: "POST", body: JSON.stringify({ email }) });
}

export async function resetPassword({ access_token, refresh_token, password }) {
  const data = await apiRequest("/auth/reset", {
    method: "POST",
    body: JSON.stringify({ access_token, refresh_token, password })
  });
  return data.user;
}

export async function logOut() {
  const saved = readSession();
  clearSession();
  if (!saved) return;
  try {
    await send("/auth/logout", { method: "POST" }, saved.access_token);
  } catch {}
}

export function getPortfolio() {
  return apiRequest("/portfolio");
}

export function getStocks() {
  return apiRequest("/stocks");
}

export function buyStock(symbol, quantity) {
  return apiRequest("/portfolio/buy", {
    method: "POST",
    body: JSON.stringify({ symbol, quantity })
  });
}

export function sellStock(symbol, quantity) {
  return apiRequest("/portfolio/sell", {
    method: "POST",
    body: JSON.stringify({ symbol, quantity })
  });
}

export function askMusaid(
  question,
  language = "en",
  history = []
) {
  return apiRequest("/tutor/ask", {
    method: "POST",
    body: JSON.stringify({
      question,
      language,
      history
    })
  });
}


export function getPinnedAgents() {
  return apiRequest("/agents/pinned");
}

export function pinStock(symbol) {
  return apiRequest("/agents/pin", {
    method: "POST",
    body: JSON.stringify({ symbol })
  });
}

export function unpinStock(symbol) {
  return apiRequest(
    `/agents/pin/${encodeURIComponent(symbol)}`,
    { method: "DELETE" }
  );
}

export function chatWithStockAgent(
  symbol,
  question,
  language = "en",
  history = []
) {
  return apiRequest("/agents/chat", {
    method: "POST",
    body: JSON.stringify({
      symbol,
      question,
      language,
      history
    })
  });
}


export function researchStock(symbol) {
  return apiRequest("/research/company", {
    method: "POST",
    body: JSON.stringify({ symbol })
  });
}

// Live avatar tutor (LiveAvatar). The server holds the API key.
export function getAvatarStatus() {
  return apiRequest("/avatar/status");
}

export function startLiveLesson(language = "en") {
  return apiRequest("/avatar/token", {
    method: "POST",
    body: JSON.stringify({ language })
  });
}

// What Claire says, step by step, with the chart moves for each step.
export function askChartTutor(payload) {
  return apiRequest("/avatar/ask", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

// Daily challenge with real closing prices (needs an account).
export function getChallenge() {
  return apiRequest("/challenge");
}

export function saveChallengeEntry(payload) {
  return apiRequest("/challenge/entry", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

// ---------- Real people: saved progress, leaderboard, leagues ----------
export function getMyProgress() {
  return apiRequest("/me/progress");
}

export function saveMyProgress(progress, stats) {
  return apiRequest("/me/progress", { method: "PUT", body: JSON.stringify({ progress, stats }) });
}

export function getLeaderboard(period = "week", league = null) {
  const q = new URLSearchParams({ period });
  if (league) q.set("league", league);
  return apiRequest(`/leaderboard?${q}`);
}

export function createLeague(name) {
  return apiRequest("/leagues", { method: "POST", body: JSON.stringify({ name }) });
}

export function joinLeague(code) {
  return apiRequest("/leagues/join", { method: "POST", body: JSON.stringify({ code }) });
}

export function leaveLeague(id) {
  return apiRequest(`/leagues/${encodeURIComponent(id)}`, { method: "DELETE" });
}

// ---------- Community chat ----------
export function communityPoll(channel = null) {
  return apiRequest(`/community/poll${channel ? `?channel=${encodeURIComponent(channel)}` : ""}`);
}

export function getPresence() {
  return apiRequest("/presence");
}

export function communityUnread() {
  return apiRequest("/community/unread");
}

export function olderMessages(channel, before) {
  return apiRequest(`/community/channels/${encodeURIComponent(channel)}/older?before=${before}`);
}

export function createChannel(name, description = "") {
  return apiRequest("/community/channels", { method: "POST", body: JSON.stringify({ name, description }) });
}

export function joinChannel(id) {
  return apiRequest(`/community/channels/${encodeURIComponent(id)}/join`, { method: "POST" });
}

export function leaveChannel(id) {
  return apiRequest(`/community/channels/${encodeURIComponent(id)}/leave`, { method: "POST" });
}

export function sendMessage(channel, body, replyTo = null) {
  return apiRequest(`/community/channels/${encodeURIComponent(channel)}/messages`, {
    method: "POST",
    body: JSON.stringify({ body, reply_to: replyTo })
  });
}

export function markRead(channel, lastId) {
  return apiRequest(`/community/channels/${encodeURIComponent(channel)}/read`, {
    method: "POST",
    body: JSON.stringify({ last_id: lastId })
  });
}

export function editMessage(id, body) {
  return apiRequest(`/community/messages/${id}`, { method: "PATCH", body: JSON.stringify({ body }) });
}

export function deleteMessage(id) {
  return apiRequest(`/community/messages/${id}`, { method: "DELETE" });
}

export function reactToMessage(id, emoji) {
  return apiRequest(`/community/messages/${id}/react`, { method: "POST", body: JSON.stringify({ emoji }) });
}

export function openDm(userId) {
  return apiRequest("/community/dm", { method: "POST", body: JSON.stringify({ user_id: userId }) });
}
