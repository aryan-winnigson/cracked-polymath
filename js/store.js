/* ===== State, persistence and cross-device sync =====
   Every change lands in localStorage at once, so the page never waits on the
   network. Sync mirrors the same state into a secret gist on your own GitHub
   account, exactly like the grind tracker: read, merge, write.

   Almost everything in the state is a map of entries that each carry `t`, the
   time they were last changed. Two copies merge entry by entry, newest wins,
   and a deletion is an entry too ({del:1, t}), so it survives the merge. */

const LS_KEY = 'poly-state-v1';
const TOKEN_KEY = 'poly-gh-token', GIST_KEY = 'poly-gist-id', USER_KEY = 'poly-gh-user';
const GRIND_TOKEN_KEY = 'grind-gh-token'; // same origin as the grind tracker: reuse its token if it is there
const GIST_DATA = 'polymath-2027.json', GIST_MD = 'polymath-2027.md';
const GIST_DESC = 'Polymath 2027: calendar and progress (synced automatically — don’t rename these files)';

// Maps whose entries are merged newest-wins.
const LWW_MAPS = ['done', 'items', 'pins', 'edits', 'goals', 'units', 'levels', 'notes', 'days', 'weights'];

export function baseState() {
  return {
    v: 1, created: Date.now(),
    settings: { t: 0, ...DEFAULT_SETTINGS },
    done: {},     // uid -> {on, date, min, t}
    items: {},    // uid#i -> {on, t}         ticks on a card's resource list
    pins: {},     // uid -> {date, time, t} | {del, t}   agendas moved by hand
    edits: {},    // uid -> {title, outcome, min, items, t}
    goals: {},    // goalId -> full goal (custom) | patch of a built-in | {del, t}
    units: {},    // uid -> custom unit | {del, t}
    levels: {},   // goal:track -> {tier, t}   self-assessed level already reached
    notes: {},    // noteId -> {title, body, uid, goal, canvas, t}
    days: {},     // date -> {off, mind, body, outing, t}   days off and capacity overrides
    weights: {},  // goalId -> {w, paused, t}
    metrics: [],  // [{t, id, v, src}]  manual and fetched readings, append-only
    planned: {},  // date -> [uid]   what the plan said on the day itself (first look wins)
  };
}

export const DEFAULT_SETTINGS = {
  start: '2027-01-01', end: '2027-12-31',
  windows: {
    weekday: [
      { s: '06:00', e: '08:00', mode: 'mind' },
      { s: '18:30', e: '19:30', mode: 'body' },
      { s: '20:00', e: '22:00', mode: 'mind' },
    ],
    weekend: [
      { s: '07:30', e: '09:30', mode: 'mind' },
      { s: '10:00', e: '17:00', mode: 'outing' },
      { s: '20:00', e: '21:00', mode: 'mind' },
    ],
    india: [ // every day of the India trip: courses and treks run on weekdays too
      { s: '06:30', e: '08:00', mode: 'mind' },
      { s: '08:30', e: '17:30', mode: 'outing' },
      { s: '20:00', e: '21:00', mode: 'mind' },
    ],
  },
  india: [{ from: '2027-05-10', to: '2027-06-25' }],
  budget: 8000, // of the 10k ceiling; travel to India and to sites is not in the plan, so keep headroom
  accounts: { chesscom: '22g_1aryan', lichess: '', ogs: '', leetcode: 'aryanrawat895', github: 'aryan-winnigson', codeforces: '' },
  maxPerGoal: 3,
};

export let S = load();
// What we already know about where you start, written once on first run.
if (!S.seeded) {
  S.seeded = 1;
  S.levels['calisthenics:calisthenics'] = S.levels['calisthenics:calisthenics'] || { tier: 1, t: 1 };
  if (!S.metrics.some(m => m.id === 'climbing.vgrade')) S.metrics.push({ t: 1, id: 'climbing.vgrade', v: 4, src: 'manual' });
  writeLocal();
}
let listeners = [];
export const onChange = fn => listeners.push(fn);

function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return normalise(JSON.parse(raw));
  } catch (e) {}
  return baseState();
}
function normalise(s) {
  const b = baseState();
  const out = Object.assign(b, s);
  out.settings = { ...DEFAULT_SETTINGS, ...(s.settings || {}) };
  out.settings.windows = { ...DEFAULT_SETTINGS.windows, ...((s.settings || {}).windows || {}) };
  out.settings.accounts = { ...DEFAULT_SETTINGS.accounts, ...((s.settings || {}).accounts || {}) };
  return out;
}
export function writeLocal() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) {}
}

/* Every edit goes through here: stamp it, save it, tell the views, queue a sync. */
export function put(map, key, val) {
  S[map][key] = { ...val, t: Date.now() };
  commit();
}
export function del(map, key) {
  S[map][key] = { del: 1, t: Date.now() };
  commit();
}
export function setSettings(patch) {
  S.settings = { ...S.settings, ...patch, t: Date.now() };
  commit();
}
export function addMetric(id, v, src = 'manual', t = Date.now()) {
  const last = latestMetric(id);
  if (src !== 'manual' && last && last.v === v && last.src === src && t - last.t < 6 * 3600e3) return false;
  S.metrics.push({ t, id, v, src });
  commit();
  return true;
}
export function latestMetric(id) {
  let best = null;
  for (const m of S.metrics) if (m.id === id && (!best || m.t > best.t)) best = m;
  return best;
}
export function markPlanned(date, uids) {
  const cur = S.planned[date];
  if (!cur) { S.planned[date] = uids; commit(false); return; }
  const add = uids.filter(u => !cur.includes(u));
  if (add.length) { S.planned[date] = [...cur, ...add]; commit(false); }
}
export function replaceState(next) {
  S = normalise(next);
  commit(true, { replace: true });
}
export function commit(notify = true, syncOpts) {
  writeLocal();
  if (notify) listeners.forEach(fn => fn());
  scheduleSync(syncOpts && syncOpts.replace ? 300 : 2000, syncOpts);
}
export const live = (map, key) => { const e = S[map][key]; return e && !e.del ? e : null; };

/* ----- merging two copies ----- */
const stable = v => Array.isArray(v) ? v.map(stable)
  : (v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => (o[k] = stable(v[k]), o), {}) : v);
const fingerprint = s => JSON.stringify(stable(s));

export function mergeState(a, b) {
  const out = { ...a };
  for (const m of LWW_MAPS) {
    const A = a[m] || {}, B = b[m] || {}, M = {};
    new Set([...Object.keys(A), ...Object.keys(B)]).forEach(k => {
      const x = A[k], y = B[k];
      M[k] = !x ? y : !y ? x : ((y.t || 0) > (x.t || 0) ? y : x);
    });
    out[m] = M;
  }
  out.settings = (b.settings && (b.settings.t || 0) > (a.settings.t || 0)) ? normalise({ settings: b.settings }).settings : a.settings;
  const mev = new Map();
  [...(a.metrics || []), ...(b.metrics || [])].forEach(e => mev.set(e.t + '|' + e.id + '|' + e.src, e));
  out.metrics = [...mev.values()].sort((x, y) => x.t - y.t);
  out.planned = { ...(b.planned || {}) };
  Object.entries(a.planned || {}).forEach(([d, l]) => {
    out.planned[d] = [...new Set([...(out.planned[d] || []), ...l])];
  });
  out.created = Math.min(a.created || Date.now(), b.created || Date.now());
  out.v = 1;
  return out;
}

/* ----- GitHub gist ----- */
export const sync = { token: null, gistId: null, user: null, state: 'off', note: '', last: 0 };
let etag = null, syncing = false, pending = false, timer = null, backoff = 0, lastRemoteFp = null, mdFn = () => '';
const syncListeners = [];
export const onSync = fn => syncListeners.push(fn);
export const setMarkdown = fn => { mdFn = fn; };
function setSync(state, note = '') { sync.state = state; sync.note = note; syncListeners.forEach(fn => fn()); }

async function gh(path, opts = {}) {
  let r;
  try {
    r = await fetch('https://api.github.com' + path, { ...opts, headers: {
      Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + sync.token,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) } });
  } catch (e) { throw new Error(navigator.onLine ? 'Couldn’t reach GitHub.' : 'You’re offline.'); }
  if (r.status === 401) throw Object.assign(new Error('GitHub rejected this token. It may have been revoked or expired.'), { fatal: true });
  if (r.status === 404 && path.startsWith('/gists/')) throw Object.assign(new Error('The progress gist is gone, or this token can’t read gists.'), { missing: true });
  if (r.status === 403 && !r.headers.get('x-ratelimit-remaining')) throw Object.assign(new Error('This token isn’t allowed to use gists. It needs the gist permission.'), { fatal: true });
  if (r.status === 403 || r.status === 429) throw new Error('GitHub is rate limiting this token; it will try again shortly.');
  if (!r.ok && r.status !== 304) throw new Error('GitHub answered ' + r.status + '.');
  return r;
}
async function findGist() {
  for (let page = 1; page <= 10; page++) {
    const list = await (await gh(`/gists?per_page=100&page=${page}`)).json();
    const hit = list.find(g => g.files && g.files[GIST_DATA]);
    if (hit) return hit.id;
    if (list.length < 100) return null;
  }
  return null;
}
const gistBody = () => JSON.stringify({ description: GIST_DESC, public: false,
  files: { [GIST_DATA]: { content: JSON.stringify(S) }, [GIST_MD]: { content: mdFn() || '# Polymath 2027' } } });

async function pullRemote() {
  const r = await gh('/gists/' + sync.gistId, { headers: etag ? { 'If-None-Match': etag } : {} });
  if (r.status === 304) return undefined;
  etag = r.headers.get('ETag');
  const f = ((await r.json()).files || {})[GIST_DATA];
  if (!f) return null;
  const text = f.truncated ? await (await fetch(f.raw_url)).text() : f.content;
  return normalise(JSON.parse(text));
}
async function pushRemote() {
  await gh('/gists/' + sync.gistId, { method: 'PATCH', body: gistBody() });
  etag = null;
}
export function scheduleSync(ms = 2000, opts) {
  if (!sync.token) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow(opts), ms);
}
export async function syncNow(opts = {}) {
  if (!sync.token) return;
  if (syncing) { pending = true; return; }
  syncing = true; clearTimeout(timer); setSync('busy');
  try {
    if (!sync.gistId) {
      sync.gistId = await findGist();
      if (!sync.gistId) { sync.gistId = (await (await gh('/gists', { method: 'POST', body: gistBody() })).json()).id; etag = null; }
      try { localStorage.setItem(GIST_KEY, sync.gistId); } catch (e) {}
    }
    if (opts.replace) { await pushRemote(); lastRemoteFp = fingerprint(S); }
    else {
      const remote = await pullRemote();
      if (remote === undefined) {
        const mine = fingerprint(S);
        if (mine !== lastRemoteFp) { await pushRemote(); lastRemoteFp = mine; }
      } else if (remote === null) { await pushRemote(); lastRemoteFp = fingerprint(S); }
      else {
        const mine = fingerprint(S), theirs = fingerprint(remote);
        lastRemoteFp = theirs;
        if (mine !== theirs) {
          S = mergeState(S, remote);
          writeLocal();
          const merged = fingerprint(S);
          if (merged !== mine) listeners.forEach(fn => fn());
          if (merged !== theirs) { await pushRemote(); lastRemoteFp = merged; }
        }
      }
    }
    sync.last = Date.now(); backoff = 0; setSync('ok');
  } catch (e) {
    if (e.missing) { sync.gistId = null; etag = null; lastRemoteFp = null; try { localStorage.removeItem(GIST_KEY); } catch (_) {} }
    if (e.fatal) setSync('err', e.message);
    else {
      backoff = Math.min(backoff ? backoff * 2 : 5000, 300000);
      setSync('wait', navigator.onLine ? e.message : 'You’re offline. Everything is saved here and will sync when you’re back.');
      timer = setTimeout(() => syncNow(), backoff);
    }
  } finally {
    syncing = false;
    if (pending) { pending = false; scheduleSync(400); }
  }
}

/* ----- turning sync on, on this device or from a QR code ----- */
export const setupLink = () => location.origin + location.pathname + '#s=' + encodeURIComponent(btoa(sync.token));
const TOKEN_RE = /^(gh[pousr]_|github_pat_)[A-Za-z0-9_]+$/;
let fromLink = false;

export function consumeSetupLink() {
  const m = location.hash.match(/[#&]s=([^&]*)/);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  let tok = '';
  try { tok = atob(decodeURIComponent(m[1])); } catch (e) { return 'bad'; }
  if (!TOKEN_RE.test(tok)) return 'bad';
  try { localStorage.setItem(TOKEN_KEY, tok); localStorage.removeItem(GIST_KEY); localStorage.removeItem(USER_KEY); localStorage.removeItem('poly-no-borrow'); } catch (e) {}
  fromLink = true;
  return 'ok';
}

export async function bootSync() {
  try {
    sync.token = localStorage.getItem(TOKEN_KEY);
    sync.gistId = localStorage.getItem(GIST_KEY);
    sync.user = localStorage.getItem(USER_KEY);
    if (!sync.token && !localStorage.getItem('poly-no-borrow')) {
      const g = localStorage.getItem(GRIND_TOKEN_KEY); // already set up for the grind tracker on this device
      if (g && TOKEN_RE.test(g)) { sync.token = g; sync.borrowed = true; localStorage.setItem(TOKEN_KEY, g); }
    }
  } catch (e) {}
  addEventListener('online', () => { backoff = 0; scheduleSync(500); });
  addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - sync.last > 30000) scheduleSync(500); });
  if (!sync.token) return setSync('off');
  setSync('busy');
  if (!sync.user) {
    try { sync.user = (await (await gh('/user')).json()).login; localStorage.setItem(USER_KEY, sync.user); }
    catch (e) {
      if (e.fatal) { sync.token = null; try { localStorage.removeItem(TOKEN_KEY); } catch (_) {} }
      setSync(e.fatal ? 'err' : 'wait', e.message);
      if (!e.fatal) scheduleSync(10000);
      return;
    }
  }
  await syncNow();
  return fromLink;
}

export async function connect(tok) {
  tok = (tok || '').trim();
  if (!TOKEN_RE.test(tok)) throw new Error('That doesn’t look like a GitHub token.');
  sync.token = tok; setSync('busy');
  try {
    sync.user = (await (await gh('/user')).json()).login;
    localStorage.setItem(TOKEN_KEY, tok); localStorage.setItem(USER_KEY, sync.user); localStorage.removeItem('poly-no-borrow');
    await syncNow();
  } catch (e) {
    sync.token = null; sync.user = null;
    try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); } catch (_) {}
    setSync('off');
    throw e;
  }
}
export function disconnect() {
  sync.token = sync.gistId = sync.user = null; etag = lastRemoteFp = null; sync.last = 0; backoff = 0; clearTimeout(timer);
  try { [TOKEN_KEY, GIST_KEY, USER_KEY].forEach(k => localStorage.removeItem(k)); localStorage.setItem('poly-no-borrow', '1'); } catch (e) {}
  setSync('off');
}
