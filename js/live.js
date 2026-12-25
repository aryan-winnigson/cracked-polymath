/* ===== Live numbers from the platforms you play and practise on =====
   Chess.com, Lichess, OGS, GitHub and Codeforces answer the browser directly.
   LeetCode doesn't allow that, so a GitHub Action fetches it (and the rest)
   once a day into data/live.json, which is read here too. Every reading is
   stored as a metric `src:<platform>:<field>`, so goals pick them up at once. */

import { S, addMetric } from './store.js';

const J = async (url) => { const r = await fetch(url, { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error(r.status); return r.json(); };

const FETCHERS = {
  async chesscom(u) {
    const d = await J(`https://api.chess.com/pub/player/${encodeURIComponent(u.toLowerCase())}/stats`);
    const out = {};
    ['chess_blitz', 'chess_rapid', 'chess_bullet', 'chess_daily'].forEach(k => { if (d[k] && d[k].last) out['chesscom:' + k] = d[k].last.rating; });
    if (d.tactics && d.tactics.highest) out['chesscom:tactics'] = d.tactics.highest.rating;
    return out;
  },
  async lichess(u) {
    const d = await J(`https://lichess.org/api/user/${encodeURIComponent(u)}`);
    const out = {};
    ['blitz', 'rapid', 'bullet', 'classical', 'puzzle'].forEach(k => { if (d.perfs && d.perfs[k] && d.perfs[k].games !== 0) out['lichess:' + k] = d.perfs[k].rating; });
    return out;
  },
  async ogs(u) {
    const d = await J(`https://online-go.com/api/v1/players?username=${encodeURIComponent(u)}`);
    const p = (d.results || [])[0];
    if (!p || !p.ratings || !p.ratings.overall) return {};
    const rating = p.ratings.overall.rating;
    const rank = Math.log(rating / 525) * 23.15; // OGS: 0 = 30 kyu, 30 = 1 dan
    return { 'ogs:rank': Math.round((rank - 29) * 10) / 10, 'ogs:rating': Math.round(rating) };
  },
  async github(u) {
    const d = await J(`https://api.github.com/users/${encodeURIComponent(u)}`);
    return { 'github:public_repos': d.public_repos, 'github:followers': d.followers };
  },
  async codeforces(u) {
    const d = await J(`https://codeforces.com/api/user.info?handles=${encodeURIComponent(u)}`);
    const p = (d.result || [])[0];
    return p && p.rating ? { 'codeforces:rating': p.rating, 'codeforces:max': p.maxRating } : {};
  },
};

export const LABELS = {
  'chesscom:chess_blitz': 'Chess.com blitz', 'chesscom:chess_rapid': 'Chess.com rapid', 'chesscom:chess_bullet': 'Chess.com bullet',
  'chesscom:chess_daily': 'Chess.com daily', 'chesscom:tactics': 'Chess.com puzzles (best)',
  'lichess:blitz': 'Lichess blitz', 'lichess:rapid': 'Lichess rapid', 'lichess:bullet': 'Lichess bullet', 'lichess:classical': 'Lichess classical', 'lichess:puzzle': 'Lichess puzzles',
  'ogs:rank': 'OGS rank', 'ogs:rating': 'OGS rating',
  'leetcode:solved': 'LeetCode solved', 'leetcode:easy': 'LeetCode easy', 'leetcode:medium': 'LeetCode medium', 'leetcode:hard': 'LeetCode hard',
  'github:public_repos': 'GitHub public repos', 'github:followers': 'GitHub followers', 'github:contributions': 'GitHub contributions (last year)',
  'codeforces:rating': 'Codeforces rating', 'codeforces:max': 'Codeforces max',
};
export const fmtOgs = v => v >= 1 ? `${Math.floor(v)} dan` : `${Math.max(1, Math.ceil(1 - v))} kyu`;

let last = 0;
export async function refreshLive(force = false) {
  if (!force && Date.now() - last < 20 * 60e3) return { changed: false };
  last = Date.now();
  const acc = S.settings.accounts || {};
  const results = {}, errors = [];
  // The daily snapshot first, so anything fetched live below overrides it.
  try {
    const snap = await J('data/live.json?ts=' + Math.floor(Date.now() / 600e3));
    const t = snap.fetched ? Date.parse(snap.fetched) : Date.now() - 864e5;
    Object.entries(snap.values || {}).forEach(([k, v]) => { if (typeof v === 'number') results[k] = { v, t, src: 'daily' }; });
  } catch (e) {}
  await Promise.all(Object.entries(FETCHERS).map(async ([k, fn]) => {
    if (!acc[k]) return;
    try { Object.entries(await fn(acc[k])).forEach(([key, v]) => { if (typeof v === 'number') results[key] = { v, t: Date.now(), src: 'live' }; }); }
    catch (e) { errors.push(k); }
  }));
  let changed = false;
  for (const [k, r] of Object.entries(results)) changed = addMetric('src:' + k, r.v, r.src, r.t) || changed;
  return { changed, errors, values: results };
}
