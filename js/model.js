/* ===== Goals, levels and the scheduler =====
   The plan is never stored. It is worked out afresh from four things: each
   goal's ordered list of sessions, what is already done, what has been moved
   by hand, and the level already reached. So a missed session simply stays at
   the front of its queue and lands on the next day; finishing early pulls the
   whole goal forward; a level already reached skips its sessions. */

import { S, live, latestMetric } from './store.js';

export let BUNDLE = { goals: [] };
export async function loadBundle() {
  const r = await fetch('data/bundle.json', { cache: 'no-cache' });
  BUNDLE = await r.json();
  invalidate();
}

export const TIER_P = [85, 50, 25, 10, 5, 1, 0.1, 0.01];
export const TIER_LABEL = ['Beginner', 'Top 50%', 'Top 25%', 'Top 10%', 'Top 5%', 'Top 1%', 'Top 0.1%', 'Top 0.01%'];
const FOCUS_W = 8;

/* ----- dates ----- */
export const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const todayIso = () => iso(new Date());
export const isWeekend = s => { const w = parse(s).getDay(); return w === 0 || w === 6; };
export const toMin = hm => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
export const toHm = m => `${pad(Math.floor(m / 60) % 24)}:${pad(Math.round(m % 60))}`;
export const inIndia = s => (S.settings.india || []).some(r => r.from <= s && s <= r.to);

/* ----- goals with the person's own edits applied ----- */
let cache = null, planCache = null;
export function invalidate() { cache = null; planCache = null; }

export function goals() {
  if (cache) return cache.goals;
  const list = [];
  const seen = new Set();
  for (const g0 of BUNDLE.goals) {
    seen.add(g0.id);
    const patch = S.goals[g0.id];
    if (patch && patch.del) continue;
    list.push(assemble({ ...g0, ...(patch ? strip(patch) : {}) }, g0.units));
  }
  for (const [id, g] of Object.entries(S.goals)) {
    if (seen.has(id) || g.del || !g.custom) continue;
    list.push(assemble(strip(g), []));
  }
  const byId = Object.fromEntries(list.map(g => [g.id, g]));
  const byUid = {};
  list.forEach(g => g.units.forEach(u => { byUid[u.uid] = u; }));
  cache = { goals: list, byId, byUid };
  return list;
}
const strip = o => { const { t, del, ...rest } = o; return rest; };
export const goal = id => (goals(), cache.byId[id]);
export const unit = uid => (goals(), cache.byUid[uid]);

function assemble(g, baseUnits) {
  const units = [];
  const custom = Object.entries(S.units).filter(([, u]) => !u.del && u.goal === g.id)
    .map(([uid, u]) => ({ ...strip(u), uid, custom: true }));
  const afterMap = {};
  custom.forEach(u => { (afterMap[u.after || '$end'] = afterMap[u.after || '$end'] || []).push(u); });
  const push = u => {
    const uid = u.uid || `${g.id}/${u.id}`;
    const del = S.units[uid];
    if (del && del.del) return;
    const e = S.edits[uid];
    units.push({ track: (g.tracks && g.tracks[0] && g.tracks[0].id) || 'main', tier: 1, mode: 'mind', kind: 'learn', min: 40, items: [], ...u, ...(e ? strip(e) : {}), uid, goal: g.id });
    (afterMap[uid] || []).forEach(push);
  };
  baseUnits.forEach(push);
  (afterMap.$end || []).forEach(push);
  const w = S.weights[g.id];
  return {
    tracks: [{ id: 'main', name: g.name, levels: defaultLevels() }], metrics: [], combine: 'max', glyph: '◆', color: '#9ca3af',
    group: 'Intellectual', comparison: '', summary: '',
    ...g, units,
    weightBase: g.weight ?? 2,
    weight: w && w.w !== undefined ? w.w : (g.weight ?? 2),
    paused: !!(w && w.paused),
  };
}
export const defaultLevels = () => TIER_LABEL.slice(1).map((_, i) => ({ tier: i + 1, text: '', proof: '' }));

/* ----- metrics ----- */
export const metricKey = (g, m) => `${g.id}.${m.id}`;
export function metricValue(g, m) {
  const own = latestMetric(metricKey(g, m));                    // typed in by hand
  const fed = m.source && m.source !== 'manual' ? latestMetric('src:' + m.source) : null; // fetched live
  const r = !own ? fed : !fed ? own : (fed.t > own.t ? fed : own);
  return r ? r.v : null;
}
function metricLevel(m, v) {
  if (v === null || v === undefined || isNaN(v)) return null;
  const th = m.thresholds;
  const base = m.source === 'ogs:rank' ? -29 : (m.base ?? 0);
  let lvl = 0, lo = base;
  for (let i = 0; i < 7; i++) {
    if (th[i] === null || th[i] === undefined) break;
    if (v >= th[i]) { lvl = i + 1; lo = th[i]; continue; }
    return lvl + Math.max(0, Math.min(0.99, (v - lo) / (th[i] - lo)));
  }
  return lvl;
}

/* ----- levels ----- */
export const isDone = uid => { const d = S.done[uid]; return !!(d && d.on); };

export function trackLevel(g, tr) {
  const manual = (live('levels', `${g.id}:${tr.id}`) || {}).tier || 0;
  let mile = 0;
  g.units.forEach(u => { if (u.track === tr.id && u.kind === 'milestone' && u.grants && isDone(u.uid)) mile = Math.max(mile, u.grants); });
  let met = null;
  (g.metrics || []).filter(m => m.track === tr.id).forEach(m => {
    const l = metricLevel(m, metricValue(g, m));
    if (l !== null) met = Math.max(met ?? 0, l);
  });
  const achieved = Math.max(manual, mile, met !== null ? Math.floor(met) : 0);
  const next = g.units.filter(u => u.track === tr.id && u.tier === achieved + 1);
  const frac = next.length ? next.filter(u => isDone(u.uid)).length / next.length * 0.95 : 0;
  const cont = Math.min(7, Math.max(achieved + frac, met ?? 0));
  return { achieved, cont, manual, mile, met };
}
export function goalLevel(g) {
  const ls = g.tracks.map(tr => ({ tr, ...trackLevel(g, tr) }));
  let cont, achieved;
  if (g.combine === 'mean') { cont = ls.reduce((a, b) => a + b.cont, 0) / ls.length; achieved = Math.floor(cont + 1e-9); }
  else { const top = ls.reduce((a, b) => b.cont > a.cont ? b : a, ls[0]); cont = top.cont; achieved = Math.max(...ls.map(l => l.achieved)); }
  const p = percentile(cont);
  return { tracks: ls, cont, achieved, p, z: invNorm(1 - p / 100) };
}
export function percentile(L) {
  L = Math.max(0, Math.min(7, L));
  const i = Math.floor(L), f = L - i;
  if (i >= 7) return TIER_P[7];
  const a = Math.log10(TIER_P[i]), b = Math.log10(TIER_P[i + 1]);
  return 10 ** (a + (b - a) * f);
}
export function invNorm(p) { // Acklam's rational approximation
  p = Math.min(1 - 1e-9, Math.max(1e-9, p));
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
  const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const pl = 0.02425;
  let q, r;
  if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  q = p - 0.5; r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
export const normPdf = z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);

export function aggregate() {
  const gs = goals().filter(g => !g.paused);
  const ls = gs.map(g => ({ g, ...goalLevel(g) }));
  const n = ls.length || 1;
  const score = Math.round(ls.reduce((a, l) => a + l.cont, 0) / n / 7 * 1000);
  const meanZ = ls.reduce((a, l) => a + l.z, 0) / n;
  // How rare is this whole profile, if the skills were independent?
  const log10Rarity = ls.filter(l => l.cont >= 1).reduce((a, l) => a - Math.log10(l.p / 100), 0);
  return { ls, score, meanZ, log10Rarity, breadth: ls.filter(l => l.achieved >= 2).length };
}

/* ----- is a unit still worth scheduling? ----- */
function skipped(g, u, lv) {
  if (isDone(u.uid)) return true;
  const tl = lv[u.track];
  if (tl && u.tier <= tl.achieved) return true;
  if (u.skipIf) {
    const m = (g.metrics || []).find(x => x.id === u.skipIf.metric);
    const v = m ? metricValue(g, m) : null;
    if (v !== null && ((u.skipIf.gte !== undefined && v >= u.skipIf.gte) || (u.skipIf.lte !== undefined && v <= u.skipIf.lte))) return true;
  }
  return false;
}
export function pendingUnits(g) {
  const lv = Object.fromEntries(g.tracks.map(tr => [tr.id, trackLevel(g, tr)]));
  return g.units.filter(u => !skipped(g, u, lv));
}

/* ----- capacity of a day ----- */
export function dayWindows(date) {
  const ov = live('days', date) || {};
  if (ov.windows) return ov.windows;
  const W = S.settings.windows;
  if (inIndia(date) && W.india && W.india.length) return W.india;
  return W[isWeekend(date) ? 'weekend' : 'weekday'] || [];
}
export function dayBudget(date) {
  const ov = live('days', date) || {};
  const b = { mind: 0, body: 0, outing: 0 };
  if (ov.off) return b;
  dayWindows(date).forEach(w => { b[w.mode] = (b[w.mode] || 0) + toMin(w.e) - toMin(w.s); });
  ['mind', 'body', 'outing'].forEach(k => { if (ov[k] !== undefined && ov[k] !== null && ov[k] !== '') b[k] = +ov[k]; });
  return b;
}

/* ----- the scheduler ----- */
export function plan() {
  const key = todayIso();
  if (planCache && planCache.key === key && cache) return planCache;
  goals();
  const today = todayIso();
  const start = today > S.settings.start ? today : S.settings.start;
  const end = S.settings.end;
  const days = {};

  // Hand-moved sessions. Overdue ones land on today, marked as carried over.
  const pinned = {};
  for (const [uid, p] of Object.entries(S.pins)) {
    if (p.del || !p.date) continue;
    const u = unit(uid);
    if (!u || isDone(uid)) continue;
    const date = p.date < start ? start : p.date;
    (pinned[date] = pinned[date] || []).push({ u, time: p.date < start ? null : p.time, carried: p.date < start ? p.date : null, pinned: true });
  }

  // Where each still-open session was first planned, so carried ones can say so.
  const firstPlanned = {};
  Object.keys(S.planned).sort().forEach(d => {
    if (d >= start) return;
    S.planned[d].forEach(uid => { if (!firstPlanned[uid]) firstPlanned[uid] = d; });
  });

  // One queue per goal per mode, in the goal's own order.
  const Q = {};
  const gs = goals().filter(g => !g.paused && g.weight > 0);
  gs.forEach(g => {
    Q[g.id] = { mind: [], body: [], outing: [] };
    pendingUnits(g).forEach(u => {
      if (S.pins[u.uid] && !S.pins[u.uid].del) return;
      // Long desk blocks (timed exams, deep build sessions) only fit a weekend's long window.
      const q = u.mode === 'mind' && u.min > 90 ? 'outing' : (Q[g.id][u.mode] ? u.mode : 'mind');
      Q[g.id][q].push(u);
    });
  });
  const alloc = Object.fromEntries(['mind', 'body', 'outing'].map(m => [m, Object.fromEntries(gs.map(g => [g.id, 0]))]));
  const LOOK = 6;
  // A test or milestone waits until everything before it on its track has a day.
  const order = {}, openBefore = {};
  gs.forEach(g => pendingUnits(g).forEach((u, i) => { order[u.uid] = i; }));
  const unscheduled = new Set(Object.keys(order));
  // Nothing runs more than one tier ahead of the earliest open work on its track.
  const blocked = u => {
    const g = goal(u.goal), my = order[u.uid], gate = u.kind === 'milestone' || u.kind === 'test';
    return g.units.some(v => v !== u && v.track === u.track && order[v.uid] !== undefined && unscheduled.has(v.uid) &&
      (v.tier < u.tier - 1 || (gate && order[v.uid] < my)));
  };
  const budgetCapRaw = S.settings.budget || Infinity;
  // Money: never plan past the budget. Sessions that would cost too much wait in the queue.
  let money = 0;
  goals().forEach(g => g.units.forEach(u => { if (u.cost && isDone(u.uid)) money += u.cost; }));
  // Small costs (books, fees) are never held back, so set their money aside first.
  gs.forEach(g => pendingUnits(g).forEach(u => { if (u.cost && u.cost <= 100) money += u.cost; }));
  // Big purchases are funded tier by tier across all goals (everyone's tier 1 before
  // anyone's tier 2), higher-priority goals first within a tier, until the money runs out.
  const funded = new Set();
  {
    const big = [];
    gs.forEach(g => pendingUnits(g).forEach(u => { if (u.cost > 100) big.push({ u, w: g.weight }); }));
    big.sort((a, b) => a.u.tier - b.u.tier || b.w - a.w);
    let m = money;
    for (const { u } of big) if (m + u.cost <= budgetCapRaw) { funded.add(u.uid); m += u.cost; }
  }


  for (let d = start; d <= end; d = addDays(d, 1)) {
    const ov = live('days', d) || {};
    const budget = dayBudget(d);
    const india = inIndia(d), month = parse(d).getMonth() + 1;
    const list = [];
    const count = {};
    if (d === today) {
      // Sessions already ticked off today keep their place and use up the day.
      for (const [uid, dn] of Object.entries(S.done)) {
        if (!dn.on || dn.date !== today) continue;
        const u = unit(uid); if (!u) continue;
        const p = S.pins[uid];
        list.push({ u, done: true, time: p && !p.del && p.date === today ? p.time : null });
        budget[u.mode] = (budget[u.mode] || 0) - u.min;
        count[u.goal] = (count[u.goal] || 0) + 1;
        if (alloc[u.mode] && alloc[u.mode][u.goal] !== undefined) alloc[u.mode][u.goal] += u.min;
      }
    }
    (pinned[d] || []).forEach(p => {
      list.push(p);
      unscheduled.delete(p.u.uid);
      budget[p.u.mode] = (budget[p.u.mode] || 0) - p.u.min;
      count[p.u.goal] = (count[p.u.goal] || 0) + 1;
    });
    if (!ov.off) {
      const fits = u => (!u.months || u.months.includes(month)) &&
        (!u.where || u.where === 'any' || (u.where === 'india') === india);
      let longDesk = 0;
      const fill = (mode, queueMode, slack) => {
        let guard = 0;
        while (budget[mode] >= 15 && guard++ < 40) {
          let best = null, bestScore = Infinity, bestIdx = -1;
          for (const g of gs) {
            const cap = g.weight >= FOCUS_W ? S.settings.maxPerGoal : (queueMode === 'mind' ? 1 : 1);
            if ((count[g.id] || 0) >= cap) continue;
            const q = Q[g.id][queueMode];
            for (let i = 0; i < Math.min(LOOK, q.length); i++) {
              const u = q[i];
              if (!fits(u) || u.min > budget[mode] + slack || blocked(u)) continue;
              if (u.cost > 100 && !funded.has(u.uid)) continue; // books and exam fees always go ahead
              if (mode === 'outing' && u.mode === 'mind' && longDesk >= 1) continue;
              const sc = alloc[mode][g.id] / g.weight;
              if (sc < bestScore) { best = g; bestScore = sc; bestIdx = i; }
              break;
            }
          }
          if (!best) break;
          const u = Q[best.id][queueMode].splice(bestIdx, 1)[0];
          list.push({ u, slot: mode, carried: firstPlanned[u.uid] || null });
          unscheduled.delete(u.uid);
          if (u.cost > 100) money += u.cost;
          if (mode === 'outing' && u.mode === 'mind') longDesk++;
          alloc[mode][best.id] += u.min;
          budget[mode] -= u.min;
          count[best.id] = (count[best.id] || 0) + 1;
        }
      };
      fill('mind', 'mind', 10);
      fill('body', 'body', 10);
      if (budget.outing > 0) {
        fill('outing', 'outing', 60);
        if (budget.outing >= 45) fill('outing', 'body', 15); // nothing outdoors fits: train instead
      }
    }
    days[d] = timeBlocks(d, list);
  }
  planCache = { key, days, start, end };
  return planCache;
}

/* Lay a day's sessions into its time windows. Sessions with a fixed time keep it. */
export function timeBlocks(date, list) {
  const wins = dayWindows(date).map(w => ({ ...w, s: toMin(w.s), e: toMin(w.e) })).sort((a, b) => a.s - b.s);
  const fixed = list.filter(x => x.time).map(x => ({ ...x, start: toMin(x.time) }));
  const busy = fixed.map(x => [x.start, x.start + x.u.min]);
  const out = [...fixed];
  const cursor = wins.map(w => w.s);
  const order = { mind: 0, body: 1, outing: 2 };
  const loose = list.filter(x => !x.time).sort((a, b) => (order[a.u.mode] - order[b.u.mode]));
  let lateCursor = wins.length ? Math.max(...wins.map(w => w.e)) : 18 * 60;
  for (const x of loose) {
    const mode = x.slot || x.u.mode;
    let placed = false;
    for (let i = 0; i < wins.length && !placed; i++) {
      const w = wins[i];
      if (w.mode !== mode && !(mode === 'body' && w.mode === 'outing' && !wins.some(v => v.mode === 'body'))) continue;
      let c = cursor[i];
      for (const [a, b] of busy.sort((p, q) => p[0] - q[0])) if (c < b && c + x.u.min > a) c = b;
      if (c + x.u.min <= w.e + (mode === 'outing' ? 120 : 20)) { out.push({ ...x, start: c }); busy.push([c, c + x.u.min]); cursor[i] = c + x.u.min; placed = true; }
    }
    if (!placed) { out.push({ ...x, start: lateCursor, over: true }); lateCursor += x.u.min; }
  }
  return out.sort((a, b) => a.start - b.start).map(x => ({ ...x, end: x.start + x.u.min }));
}

/* ----- what actually happened on a past day ----- */
export function history(date) {
  const doneHere = Object.entries(S.done).filter(([, d]) => d.on && d.date === date).map(([uid]) => uid);
  const plannedHere = S.planned[date] || [];
  const uids = [...new Set([...plannedHere, ...doneHere])];
  return uids.map(uid => {
    const u = unit(uid);
    if (!u) return null;
    const d = S.done[uid];
    const status = d && d.on ? (d.date === date ? 'done' : (d.date < date ? 'done' : 'carried')) : 'missed';
    return { u, status, doneOn: d && d.on ? d.date : null };
  }).filter(Boolean);
}
export function dayMinutes(date) {
  let m = 0;
  for (const [uid, d] of Object.entries(S.done)) if (d.on && d.date === date) { const u = unit(uid); m += d.min || (u ? u.min : 0); }
  return m;
}

/* ----- money ----- */
export function spend() {
  const p = plan();
  let spent = 0, planned = 0;
  const by = {};
  goals().forEach(g => g.units.forEach(u => {
    if (!u.cost) return;
    if (isDone(u.uid)) { spent += u.cost; by[g.id] = (by[g.id] || 0) + u.cost; }
  }));
  Object.values(p.days).forEach(list => list.forEach(x => { if (x.u.cost) { planned += x.u.cost; by[x.u.goal] = (by[x.u.goal] || 0) + x.u.cost; } }));
  return { spent, planned, by };
}

/* ----- where a session sits in the plan ----- */
export function findInPlan(uid) {
  const p = plan();
  for (const [d, list] of Object.entries(p.days)) { const x = list.find(e => e.u.uid === uid); if (x) return { date: d, ...x }; }
  return null;
}
