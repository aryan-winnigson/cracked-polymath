/* ===== Polymath 2027: the page =====
   Views: Today · Week · Month · Year · Goals (+ one goal) · Graph · Notes · Settings.
   A session opens as a card in the drawer: outcome, resources, schedule,
   notes and its canvas. */

import * as St from './store.js';
import { S } from './store.js';
import * as M from './model.js';
import { graphView, buildGraph, canvasEditor, conceptsIn } from './graph.js';
import { qrSvg } from './qr.js';
import { refreshLive, LABELS, fmtOgs } from './live.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TYPE_ICON = { video: '▶', book: '📖', problem: '✎', topic: '◇', article: '📄', course: '🎓', drill: '⟳', tool: '🛠', place: '📍', kit: '📦', paper: '📑' };
const MODE_LABEL = { mind: 'Desk', body: 'Training', outing: 'Outing' };
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const fmtDate = (s, o = { weekday: 'long', day: 'numeric', month: 'long' }) => M.parse(s).toLocaleDateString('en-GB', o);
const fmtMin = m => m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ' ' + (m % 60) + 'm' : ''}` : `${m}m`;
const money = v => '$' + Math.round(v).toLocaleString('en-US');

let view = 'today';
const sel = { date: null, goal: null, note: null, graphQ: '', notesQ: '', unitFilter: 'pending' };
let drawer = null; // {kind:'unit', uid, ctx} | {kind:'day', date} | {kind:'newunit'} | {kind:'goalform', id}
let cleanupGraph = null;

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); }
const today = () => M.todayIso();
const viewDate = () => sel.date || clampDate(today());
const clampDate = d => d < S.settings.start ? S.settings.start : d > S.settings.end ? S.settings.end : d;

/* ---------- small renderers ---------- */
function bellSvg(p, color, { w = 260, h = 64, ticks = true } = {}) {
  const z = M.invNorm(1 - p / 100), X = v => (v + 3.3) / 6.6 * w, Y = v => h - 12 - M.normPdf(v) / 0.4 * (h - 18);
  let d = '', a = '';
  for (let v = -3.3; v <= 3.31; v += 0.1) d += (d ? 'L' : 'M') + X(v).toFixed(1) + ' ' + Y(v).toFixed(1);
  const zc = Math.min(3.3, Math.max(-3.3, z));
  a = `M${X(zc)} ${h - 12}`;
  for (let v = zc; v <= 3.31; v += 0.05) a += `L${X(v).toFixed(1)} ${Y(v).toFixed(1)}`;
  a += `L${X(3.3)} ${h - 12}Z`;
  const tk = ticks ? [[50, '50'], [25, '25'], [10, '10'], [5, '5'], [1, '1'], [0.1, '.1']].map(([q, l]) => {
    const x = X(M.invNorm(1 - q / 100)); return `<line x1="${x}" x2="${x}" y1="${h - 12}" y2="${h - 9}" stroke="currentColor" opacity=".4"/><text x="${x}" y="${h - 1}" text-anchor="middle">${l}</text>`;
  }).join('') : '';
  return `<svg class="bell" viewBox="0 0 ${w} ${h}" role="img" aria-label="Top ${p.toFixed(1)}%">
    <path class="area" d="${a}" fill="${color}"/><path class="curve" d="${d}"/>
    <line class="marker" x1="${X(zc)}" x2="${X(zc)}" y1="${Y(zc) - 4}" y2="${h - 12}" stroke="${color}"/>
    <circle cx="${X(zc)}" cy="${Y(zc)}" r="3.5" fill="${color}"/>${tk}</svg>`;
}
function distSvg(ls) {
  const w = 920, h = 230, X = v => 30 + (v + 3) / 7.2 * (w - 60), Y = v => h - 30 - M.normPdf(v) / 0.4 * (h - 70);
  let d = `M${X(-3)} ${h - 30}`;
  for (let v = -3; v <= 4.21; v += 0.05) d += `L${X(v).toFixed(1)} ${Y(v).toFixed(1)}`;
  d += `L${X(4.2)} ${h - 30}Z`;
  const ticks = [[85, 'Beginner'], [50, '50%'], [25, '25%'], [10, '10%'], [5, '5%'], [1, '1%'], [0.1, '0.1%'], [0.01, '0.01%']].map(([q, l]) => {
    const x = X(M.invNorm(1 - q / 100)); return `<line class="axis" x1="${x}" x2="${x}" y1="${h - 30}" y2="${h - 24}"/><text x="${x}" y="${h - 10}" text-anchor="middle">${l}</text>`;
  }).join('');
  // Goals at (nearly) the same level share one marker, so 18 beginners don't stack 18 labels.
  const groups = [];
  [...ls].sort((a, b) => a.z - b.z).forEach(l => { const last = groups[groups.length - 1]; if (last && Math.abs(last.z - l.z) < 0.04) last.items.push(l); else groups.push({ z: l.z, items: [l] }); });
  const lanes = [];
  const dots = groups.map(gr => {
    const z = Math.min(4.2, gr.z), x = X(z), y = Y(z);
    const labels = gr.items.length > 3 ? [{ text: `${gr.items.length} goals`, color: 'var(--ink-2)', id: null, title: gr.items.map(l => l.g.name).join(', ') }]
      : gr.items.map(l => ({ text: `${l.g.glyph} ${l.g.name.split(/[ ,]/)[0]}`, color: l.g.color, id: l.g.id, title: l.g.name }));
    return labels.map((lb, i) => {
      let lane = 0; while (lanes[lane] !== undefined && x - lanes[lane] < 74) lane++; lanes[lane] = x;
      const ly = y - 12 - lane * 13;
      return `<g class="dg" ${lb.id ? `data-goal="${lb.id}"` : ''} style="cursor:${lb.id ? 'pointer' : 'default'}"><title>${esc(lb.title)}</title><line x1="${x}" x2="${x}" y1="${y}" y2="${ly + 3}" stroke="${lb.color}" opacity=".5"/><circle cx="${x}" cy="${y}" r="${gr.items.length > 3 ? 6 : 4.5}" fill="${gr.items.length > 3 ? 'var(--accent)' : lb.color}"/><text x="${x}" y="${ly}" text-anchor="middle" style="fill:${lb.color}">${esc(lb.text)}</text></g>`;
    }).join('');
  }).join('');
  return `<svg class="dist" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet"><path class="curve" d="${d}"/><line class="axis" x1="30" x2="${w - 30}" y1="${h - 30}" y2="${h - 30}"/>${ticks}${dots}</svg>`;
}
function sparkSvg(pts) {
  if (pts.length < 2) return '';
  const w = 300, h = 46, xs = pts.map(p => p.t), ys = pts.map(p => p.v);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const X = t => 4 + (t - x0) / ((x1 - x0) || 1) * (w - 8), Y = v => h - 4 - (v - y0) / ((y1 - y0) || 1) * (h - 8);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline fill="none" stroke="var(--accent)" stroke-width="1.6" points="${pts.map(p => X(p.t).toFixed(1) + ',' + Y(p.v).toFixed(1)).join(' ')}"/></svg>`;
}
function heatmap(from, to, { cell = 12 } = {}) {
  const t = today(); let html = '';
  const start = M.parse(from); const lead = (start.getDay() + 6) % 7;
  const cells = []; for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = from; d <= to; d = M.addDays(d, 1)) cells.push(d);
  const cols = Math.ceil(cells.length / 7);
  let lastM = -1;
  for (let c = 0; c < cols; c++) {
    const first = cells.slice(c * 7, c * 7 + 7).find(Boolean);
    const m = first ? M.parse(first).getMonth() : lastM;
    html += `<span class="ml" style="grid-column:${c + 1}">${m !== lastM && first ? MONTHS[m].slice(0, 3) : ''}</span>`;
    lastM = m;
    for (let r = 0; r < 7; r++) {
      const d = cells[c * 7 + r];
      if (!d) { html += `<span class="c blank" style="grid-column:${c + 1};grid-row:${r + 2}"></span>`; continue; }
      let cls = 'c';
      const min = M.dayMinutes(d);
      if (d > t) cls += ' future';
      else if (min === 0) cls += (S.planned[d] && S.planned[d].length && d < t) ? ' miss' : '';
      else cls += min < 60 ? ' l1' : min < 150 ? ' l2' : min < 240 ? ' l3' : ' l4';
      if (d === t) cls += ' today';
      html += `<button class="${cls}" style="grid-column:${c + 1};grid-row:${r + 2}" data-day="${d}" title="${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtMin(min)} done"></button>`;
    }
  }
  return `<div class="heat-wrap"><div class="heat">${html}</div></div>
  <div class="legend">Less <i style="background:var(--heat-0)"></i><i style="background:var(--heat-1)"></i><i style="background:var(--heat-2)"></i><i style="background:var(--heat-3)"></i><i style="background:var(--heat-4)"></i> More · <i style="box-shadow:inset 0 0 0 1px var(--bad)"></i> planned, nothing done</div>`;
}
function mdRender(src) {
  const lines = String(src || '').split('\n'); let out = '', inList = false, inCode = false;
  const inline = s => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => `<a class="wl" data-concept="${esc(a.trim())}">${esc((b || a).trim())}</a>`)
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  for (const l of lines) {
    if (l.startsWith('```')) { out += inCode ? '</pre>' : '<pre>'; inCode = !inCode; continue; }
    if (inCode) { out += esc(l) + '\n'; continue; }
    const li = l.match(/^\s*[-*] (.*)/);
    if (li) { if (!inList) { out += '<ul>'; inList = true; } out += `<li>${inline(li[1])}</li>`; continue; }
    if (inList) { out += '</ul>'; inList = false; }
    const h = l.match(/^(#{1,3}) (.*)/);
    if (h) out += `<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`;
    else if (l.startsWith('> ')) out += `<blockquote>${inline(l.slice(2))}</blockquote>`;
    else if (l.trim()) out += `<p>${inline(l)}</p>`;
  }
  if (inList) out += '</ul>'; if (inCode) out += '</pre>';
  return out || '<p class="faint">Nothing written yet.</p>';
}

/* ---------- actions ---------- */
function toggleDone(uid, ctxDate) {
  const d = S.done[uid];
  if (d && d.on) St.put('done', uid, { on: false });
  else {
    const t = today();
    const date = ctxDate && ctxDate < t ? ctxDate : t;
    St.put('done', uid, { on: true, date, min: M.unit(uid) ? M.unit(uid).min : 0 });
  }
}
function pin(uid, date, time = null) {
  St.put('pins', uid, { date, time });
  toast(`Moved to ${fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}.`);
}
function unpin(uid) { St.del('pins', uid); toast('Back on automatic scheduling.'); }
function entriesFor(date) {
  const t = today();
  if (date < t) return M.history(date).map(h => ({ u: h.u, status: h.status, doneOn: h.doneOn, start: null }));
  const p = M.plan();
  return (p.days[date] || []).map(x => ({ ...x, status: x.done || M.isDone(x.u.uid) ? 'done' : 'open' }));
}

/* ---------- views ---------- */
function render() {
  if (cleanupGraph) { cleanupGraph(); cleanupGraph = null; }
  $$('#nav button').forEach(b => b.setAttribute('aria-current', b.dataset.v === view || (view === 'goal' && b.dataset.v === 'goals') ? 'page' : 'false'));
  const main = $('#main');
  try { main.innerHTML = (VIEWS[view] || VIEWS.today)(); }
  catch (e) { console.error(e); main.innerHTML = `<div class="empty">Something went wrong drawing this view: ${esc(e.message)}</div>`; }
  (AFTER[view] || (() => {}))(main);
  bindCommon(main);
  if (drawer) renderDrawer();
}

const VIEWS = {
  today() {
    const d = viewDate(), t = today();
    const list = entriesFor(d);
    if (d === t) St.markPlanned(d, list.map(x => x.u.uid));
    const agg = M.aggregate();
    const dayNo = Math.round((M.parse(d) - M.parse(S.settings.start)) / 864e5) + 1;
    const ov = St.live('days', d) || {};
    const focusUnit = list.filter(x => x.status !== 'done').sort((a, b) => M.goal(b.u.goal).weight - M.goal(a.u.goal).weight)[0];
    const focus = ov.focus || (focusUnit ? `${M.goal(focusUnit.u.goal).name}: ${focusUnit.u.outcome}` : '');
    const doneMin = list.filter(x => x.status === 'done').reduce((a, x) => a + x.u.min, 0);
    const planMin = list.reduce((a, x) => a + x.u.min, 0);
    const before = d < S.settings.start;
    return `
    <div class="head"><div><h1>${fmtDate(d)}</h1>
      <div class="sub">${before ? 'Before the plan starts' : `Day ${dayNo} of 365`} ${d === t ? '· today' : d < t ? '· past' : ''} ${M.inIndia(d) ? '· <span class="chip warn">India</span>' : ''} ${ov.off ? '· <span class="chip bad">Day off</span>' : ''}</div></div>
      <div class="row"><button class="btn" data-go-day="${M.addDays(d, -1)}">◀</button><button class="btn" data-go-day="${clampDate(t)}">Today</button><button class="btn" data-go-day="${M.addDays(d, 1)}">▶</button>
      <button class="btn" data-act="dayopts" data-date="${d}">Day settings</button><button class="btn primary" data-act="newunit" data-date="${d}">+ Session</button></div></div>
    <div class="today"><div>
      ${focus ? `<div class="focus"><b>Today’s concrete goal</b>${esc(focus)}</div>` : ''}
      <div class="between small muted" style="margin-bottom:6px"><span>${list.length} sessions · ${fmtMin(planMin)} planned · ${fmtMin(doneMin)} done</span>
      ${d < t ? '<span>Unfinished sessions carry over to the next day automatically.</span>' : '<span>Drag a session onto a day in Week or Month to move it.</span>'}</div>
      <div class="meter"><i style="width:${planMin ? Math.round(doneMin / planMin * 100) : 0}%"></i></div>
      <div class="timeline">${timeline(d, list)}</div>
    </div>
    <div class="grid">
      ${scoreTiles(agg, true)}
      <div class="card"><div class="between"><h2>Last 6 months</h2><button class="btn sm ghost" data-view="year">Year →</button></div><div style="margin-top:10px">${heatmap(M.addDays(t, -182) < S.settings.start && t < S.settings.start ? M.addDays(S.settings.start, -1) : M.addDays(t, -182), t > S.settings.start ? t : S.settings.start)}</div></div>
      ${livePanel()}
      ${budgetCard()}
    </div></div>`;
  },
  week() {
    const d = viewDate(); const mon = M.addDays(d, -((M.parse(d).getDay() + 6) % 7)); const t = today();
    let cols = '';
    for (let i = 0; i < 7; i++) {
      const day = M.addDays(mon, i); const list = entriesFor(day); const ov = St.live('days', day) || {};
      const mins = list.reduce((a, x) => a + x.u.min, 0);
      cols += `<div class="wday ${day === t ? 'today' : ''} ${ov.off ? 'off' : ''}" data-drop="${day}">
        <header data-go-day="${day}"><b>${DOW[i]} ${M.parse(day).getDate()}</b><span>${fmtMin(mins)}</span></header>
        <div class="list">${list.map(x => pill(x, day)).join('') || '<span class="faint small" style="padding:4px">—</span>'}</div></div>`;
    }
    return `<div class="head"><div><h1>Week of ${fmtDate(mon, { day: 'numeric', month: 'long' })}</h1><div class="sub">Drag sessions between days. ↻ carried over · ⌖ moved by hand.</div></div>
      <div class="row"><button class="btn" data-go-week="${M.addDays(mon, -7)}">◀</button><button class="btn" data-go-week="${clampDate(t)}">This week</button><button class="btn" data-go-week="${M.addDays(mon, 7)}">▶</button></div></div>
      <div class="week">${cols}</div>`;
  },
  month() {
    const d = viewDate(); const first = d.slice(0, 8) + '01'; const t = today();
    const lead = (M.parse(first).getDay() + 6) % 7; const gridStart = M.addDays(first, -lead);
    let cells = DOW.map(x => `<div class="dow">${x}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const day = M.addDays(gridStart, i); const other = day.slice(0, 7) !== first.slice(0, 7);
      if (i >= 35 && other) break;
      const list = entriesFor(day); const ov = St.live('days', day) || {};
      const show = list.slice(0, 5);
      cells += `<div class="mday ${other ? 'other' : ''} ${day === t ? 'today' : ''} ${ov.off ? 'off' : ''}" data-drop="${day}" data-go-day="${day}">
        <div class="n"><span>${M.parse(day).getDate()}</span><span class="faint">${list.length || ''}</span></div>
        ${show.map(x => `<div class="mp ${x.status}" draggable="true" data-drag="${x.u.uid}" data-from="${day}" style="--c:${M.goal(x.u.goal).color}" title="${esc(x.u.title)}">${esc(M.goal(x.u.goal).glyph)} ${esc(x.u.title)}</div>`).join('')}
        ${list.length > 5 ? `<div class="more">+${list.length - 5} more</div>` : ''}</div>`;
    }
    const prev = M.addDays(first, -1).slice(0, 8) + '01', next = M.addDays(first, 32).slice(0, 8) + '01';
    return `<div class="head"><div><h1>${MONTHS[M.parse(first).getMonth()]} ${first.slice(0, 4)}</h1><div class="sub">Click a day to open it; drag sessions to move them.</div></div>
      <div class="row"><button class="btn" data-go-month="${prev}">◀</button><button class="btn" data-go-month="${clampDate(t)}">This month</button><button class="btn" data-go-month="${next}">▶</button></div></div>
      <div class="month">${cells}</div>`;
  },
  year() {
    const p = M.plan(); const gs = M.goals();
    const per = {}; Object.entries(p.days).forEach(([d, l]) => { const m = +d.slice(5, 7); l.forEach(x => { per[x.u.goal] = per[x.u.goal] || {}; per[x.u.goal][m] = (per[x.u.goal][m] || 0) + x.u.min; }); });
    const proj = projections();
    const rows = gs.filter(g => !g.paused).map(g => {
      const lv = M.goalLevel(g), pr = proj[g.id];
      return `<tr><td><span class="dot" style="background:${g.color}"></span> <a href="#goal/${g.id}" data-goal="${g.id}">${esc(g.name)}</a></td><td>${M.TIER_LABEL[lv.achieved]}</td><td>${pr ? M.TIER_LABEL[pr] : '—'}</td>
        ${Array.from({ length: 12 }, (_, i) => { const m = (per[g.id] || {})[i + 1] || 0; return `<td title="${fmtMin(m)}" style="background:${m ? g.color : 'transparent'};opacity:${m ? Math.min(1, 0.15 + m / 1500) : 1}"></td>`; }).join('')}</tr>`;
    }).join('');
    return `<div class="head"><div><h1>2027 at a glance</h1><div class="sub">Every day of the year; each square is how much you actually did.</div></div></div>
      <div class="card">${heatmap(S.settings.start, S.settings.end)}</div>
      <div class="card" style="margin-top:14px;overflow-x:auto"><h2>Where the time goes, by month</h2><p class="muted small">Projected from today’s plan. "By Dec 31" is the highest tier whose milestone is scheduled before the year ends.</p>
      <table class="ytable"><thead><tr><th style="text-align:left">Goal</th><th>Now</th><th>By Dec 31</th>${MONTHS.map(m => `<th>${m[0]}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
      <style>.ytable{border-collapse:separate;border-spacing:3px;font-size:12.5px;width:100%}.ytable td,.ytable th{padding:2px 6px;white-space:nowrap}.ytable td:nth-child(n+4){width:4.5%;border-radius:3px;border:1px solid var(--rule)}</style>`;
  },
  goals() {
    const agg = M.aggregate();
    const groups = ['Intellectual', 'Physical', 'Music'];
    const all = M.goals();
    const extra = [...new Set(all.map(g => g.group))].filter(g => !groups.includes(g));
    return `<div class="head"><div><h1>Goals</h1><div class="sub">Where you stand on each, live. Everyone starts on the left of the curve.</div></div>
      <div class="row"><button class="btn" data-act="refresh">↻ Live data</button><button class="btn primary" data-act="newgoal">+ Goal</button></div></div>
      ${scoreTiles(agg)}
      <div class="card" style="margin-bottom:18px"><div class="between"><h2>All goals on one curve</h2><span class="small muted">mean z = ${agg.meanZ.toFixed(2)}</span></div>${distSvg(agg.ls)}</div>
      ${[...groups, ...extra].map(gr => {
        const gs = all.filter(g => g.group === gr); if (!gs.length) return '';
        return `<h2 style="margin:18px 0 10px">${gr}</h2><div class="goal-grid">${gs.map(goalCard).join('')}</div>`;
      }).join('')}`;
  },
  goal() {
    const g = M.goal(sel.goal); if (!g) { view = 'goals'; return VIEWS.goals(); }
    const lv = M.goalLevel(g); const pend = new Set(M.pendingUnits(g).map(u => u.uid));
    const sp = M.spend(); const totalW = M.goals().filter(x => !x.paused).reduce((a, x) => a + x.weight, 0);
    const units = g.units.filter(u => sel.unitFilter === 'all' ? true : sel.unitFilter === 'done' ? M.isDone(u.uid) : pend.has(u.uid));
    const where = {}; Object.entries(M.plan().days).forEach(([d, l]) => l.forEach(x => { if (x.u.goal === g.id) where[x.u.uid] = d; }));
    return `<div class="head"><div class="row" style="gap:12px"><span class="glyph" style="background:${g.color};width:42px;height:42px;font-size:20px">${esc(g.glyph)}</span>
      <div><h1>${esc(g.name)}</h1><div class="sub">${esc(g.comparison)}</div></div></div>
      <div class="row"><button class="btn" data-view="goals">← Goals</button><button class="btn" data-act="editgoal" data-goal="${g.id}">Edit</button><button class="btn" data-act="newunit" data-goal="${g.id}">+ Session</button><button class="btn danger" data-act="delgoal" data-goal="${g.id}">Delete</button></div></div>
      <div class="grid g2">
        <div class="card"><div class="between"><div><div class="small muted">Current level</div><div style="font-size:28px;font-weight:600">${M.TIER_LABEL[lv.achieved]} <span class="muted" style="font-size:15px">→ top ${lv.p < 1 ? lv.p.toFixed(2) : lv.p.toFixed(1)}% now</span></div></div>
          <div style="text-align:right"><div class="small muted">Level score</div><div style="font-size:22px;font-weight:600">${lv.cont.toFixed(2)}<span class="muted" style="font-size:13px"> / 7</span></div></div></div>
          ${bellSvg(lv.p, g.color, { w: 520, h: 120 })}
          ${g.tracks.length > 1 ? `<div class="row small" style="margin-top:6px">${lv.tracks.map(t => `<span class="chip">${esc(t.tr.name)}: ${M.TIER_LABEL[t.achieved]} (${t.cont.toFixed(1)})</span>`).join('')}<span class="faint">combined by ${g.combine}</span></div>` : ''}
        </div>
        <div class="card"><h2>Strategy</h2><p class="muted">${esc(g.summary || 'No strategy written yet.')}</p>
          <label class="f">Share of your time: <b style="color:var(--ink)">${totalW ? Math.round(g.weight / totalW * 100) : 0}%</b> (weight ${g.weight})
            <input type="range" min="0" max="30" step="0.5" value="${g.weight}" data-weight="${g.id}"></label>
          <div class="row" style="margin-top:8px"><label class="row small"><input type="checkbox" data-pause="${g.id}" ${g.paused ? 'checked' : ''}> Paused (drop from the schedule)</label>
          ${g.weight !== g.weightBase ? `<button class="btn sm" data-weight-reset="${g.id}">Reset weight (${g.weightBase})</button>` : ''}
          ${sp.by[g.id] ? `<span class="chip">${money(sp.by[g.id])} budgeted</span>` : ''}</div>
          ${metricsBlock(g)}
        </div>
      </div>
      ${g.tracks.map(tr => {
        const tl = lv.tracks.find(x => x.tr.id === tr.id);
        return `<div class="card" style="margin-top:14px"><div class="between"><h2>${g.tracks.length > 1 ? esc(tr.name) + ' · ' : ''}The ladder</h2><span class="small muted">Tick what you can already do; its sessions drop out of the plan.</span></div>
        <div class="ladder" style="margin-top:10px">${tr.levels.map(l => {
          const got = l.tier <= tl.achieved, nxt = l.tier === tl.achieved + 1;
          const src = got ? (l.tier <= tl.manual ? 'marked' : l.tier <= tl.mile ? 'milestone passed' : 'from live data') : '';
          return `<div class="rung ${got ? 'got' : ''} ${nxt ? 'next' : ''}"><div class="tl">${M.TIER_LABEL[l.tier]}</div>
          <div><div>${esc(l.text)}</div>${l.proof ? `<div class="pf"><b>Proof:</b> ${esc(l.proof)}</div>` : ''}${l.workaround ? `<div class="wk"><b>Workaround:</b> ${esc(l.workaround)}</div>` : ''}</div>
          <div>${got ? `<span class="chip ok">✓ ${src}</span>${l.tier <= tl.manual ? ` <button class="btn sm ghost" data-level="${g.id}:${tr.id}" data-tier="${l.tier - 1}">undo</button>` : ''}` : `<button class="btn sm" data-level="${g.id}:${tr.id}" data-tier="${l.tier}">I can do this</button>`}</div></div>`;
        }).join('')}</div></div>`;
      }).join('')}
      <div class="card" style="margin-top:14px"><div class="between"><h2>Sessions</h2>
        <div class="row">${['pending', 'done', 'all'].map(f => `<button class="btn sm ${sel.unitFilter === f ? 'primary' : ''}" data-ufilter="${f}">${f} (${f === 'all' ? g.units.length : f === 'done' ? g.units.filter(u => M.isDone(u.uid)).length : pend.size})</button>`).join('')}</div></div>
        <div class="ulist" style="margin-top:10px">${units.map(u => {
          const dn = M.isDone(u.uid), sk = !dn && !pend.has(u.uid);
          return `<div class="urow ${dn ? 'done' : ''} ${sk ? 'skip' : ''}" data-open="${u.uid}"><button class="check ${dn ? 'on' : ''}" data-done="${u.uid}">${dn ? '✓' : ''}</button><span class="tier">T${u.tier}${u.kind === 'milestone' ? '★' : ''}</span>
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(u.title)}</span><span class="small faint">${dn ? (S.done[u.uid].date || '') : sk ? 'skipped' : where[u.uid] ? fmtDate(where[u.uid], { day: 'numeric', month: 'short' }) : 'after 2027'} · ${u.min}m</span></div>`;
        }).join('') || '<div class="empty">Nothing here.</div>'}</div></div>`;
  },
  graph() {
    return `<div class="head"><div><h1>Graph</h1><div class="sub">Your notes, the [[concepts]] they link and the ideas on their canvases. Shared ideas join up across goals.</div></div>
      <div class="row"><input type="search" placeholder="Highlight…" value="${esc(sel.graphQ)}" data-graphq style="width:200px"><button class="btn" data-act="newnote">+ Note</button></div></div>
      <div class="graph-host" id="graphHost"></div>`;
  },
  notes() {
    const q = sel.notesQ.toLowerCase();
    const notes = Object.entries(S.notes).filter(([, n]) => !n.del && ((n.body || '').trim() || (n.canvas && n.canvas.nodes && n.canvas.nodes.length) || n.title))
      .map(([id, n]) => ({ id, ...n, title: n.title || (n.uid && M.unit(n.uid) ? M.unit(n.uid).title : 'Untitled') }))
      .filter(n => !q || (n.title + ' ' + (n.body || '')).toLowerCase().includes(q))
      .sort((a, b) => b.t - a.t);
    const cur = sel.note && S.notes[sel.note] && !S.notes[sel.note].del ? sel.note : (notes[0] && notes[0].id);
    return `<div class="head"><div><h1>Notes</h1><div class="sub">Everything you’ve written, from session cards and on its own. Link ideas with [[double brackets]].</div></div>
      <div class="row"><input type="search" placeholder="Search notes…" value="${esc(sel.notesQ)}" data-notesq style="width:220px"><button class="btn primary" data-act="newnote">+ Note</button></div></div>
      <div class="notes"><div class="nlist">${notes.map(n => `<button class="${n.id === cur ? 'on' : ''}" data-note="${n.id}">${esc(n.title)}<small>${n.goal && M.goal(n.goal) ? esc(M.goal(n.goal).name) + ' · ' : ''}${new Date(n.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</small></button>`).join('') || '<div class="empty">No notes yet. Open any session and write what you learnt.</div>'}</div>
      <div id="noteEditor">${cur ? '' : ''}</div></div>`;
  },
  settings() {
    const s = S.settings, sy = St.sync;
    const winRows = kind => (s.windows[kind] || []).map((w, i) => `<div class="row" style="margin-bottom:6px"><input type="time" value="${w.s}" data-win="${kind}:${i}:s"> – <input type="time" value="${w.e}" data-win="${kind}:${i}:e">
      <select data-win="${kind}:${i}:mode">${['mind', 'body', 'outing'].map(m => `<option value="${m}" ${w.mode === m ? 'selected' : ''}>${MODE_LABEL[m]}</option>`).join('')}</select><button class="btn sm ghost" data-winrm="${kind}:${i}">✕</button></div>`).join('');
    const budget = kind => { const b = { mind: 0, body: 0, outing: 0 }; (s.windows[kind] || []).forEach(w => b[w.mode] += M.toMin(w.e) - M.toMin(w.s)); return `${fmtMin(b.mind)} desk · ${fmtMin(b.body)} training · ${fmtMin(b.outing)} outing`; };
    return `<div class="head"><div><h1>Settings</h1><div class="sub">Sync, accounts, your daily rhythm and the year.</div></div></div>
    <div class="grid g2">
      <div class="card"><h2>Sync across devices</h2>
        <p class="muted small">${esc(syncSentence())}</p>
        ${sy.token ? `<div class="row"><button class="btn" data-act="syncnow">Sync now</button>${sy.gistId ? `<a class="btn" href="https://gist.github.com/${esc(sy.gistId)}" target="_blank" rel="noopener">View the gist</a>` : ''}<button class="btn danger" data-act="disconnect">Stop syncing here</button></div>
          <hr><h3>Set up your phone</h3><p class="muted small">Scan this with your phone’s camera. The token rides after the <code>#</code>, which is never sent to a server, and the page erases it from the address bar as soon as it’s stored. Treat the code like a password.</p>
          <div class="row"><button class="btn" data-act="qr">${showQr ? 'Hide' : 'Show'} QR code</button><button class="btn" data-act="copylink">Copy setup link</button></div>${showQr ? `<div class="qr">${qrSvg(St.setupLink())}</div>` : ''}`
        : `<ol class="small muted"><li>Open <a href="https://github.com/settings/tokens/new?scopes=gist&description=Polymath%202027%20sync" target="_blank" rel="noopener">this GitHub page</a> (set to the <code>gist</code> permission only).</li><li>Generate the token and paste it here. Every other device is set up from a QR code.</li></ol>
          <p class="small muted">Already syncing the grind tracker on this device? This page picks up that token by itself.</p>
          <div class="row"><input type="password" id="ghToken" placeholder="ghp_…" style="flex:1" autocomplete="off"><button class="btn primary" data-act="connect">Turn on sync</button></div>`}
      </div>
      <div class="card"><h2>Accounts for live data</h2><p class="muted small">Ratings and counts refresh from these every time you open the page (LeetCode once a day through GitHub Actions — edit <code>data/accounts.json</code> in the repo for that).</p>
        <div class="grid g2">${Object.keys(St.DEFAULT_SETTINGS.accounts).map(k => `<label class="f">${k}<input type="text" value="${esc(s.accounts[k] || '')}" data-acc="${k}" placeholder="username"></label>`).join('')}</div>
        <div class="row" style="margin-top:10px"><button class="btn" data-act="refresh">↻ Refresh now</button></div>
        ${liveReadings()}
      </div>
      <div class="card"><h2>Weekday rhythm</h2><p class="small muted">${budget('weekday')}</p>${winRows('weekday')}<button class="btn sm" data-winadd="weekday">+ window</button></div>
      <div class="card"><h2>Weekend rhythm</h2><p class="small muted">${budget('weekend')}</p>${winRows('weekend')}<button class="btn sm" data-winadd="weekend">+ window</button></div>
      <div class="card"><h2>India-trip rhythm</h2><p class="small muted">${budget('india')} — used on every day inside the India dates below.</p>${winRows('india')}<button class="btn sm" data-winadd="india">+ window</button></div>
      <div class="card"><h2>Time in India</h2><p class="small muted">India-only sessions (NIM course, Bir Billing, ashram study) are placed inside these dates; Japan-only ones outside them.</p>
        ${(s.india || []).map((r, i) => `<div class="row" style="margin-bottom:6px"><input type="date" value="${r.from}" data-india="${i}:from"> → <input type="date" value="${r.to}" data-india="${i}:to"><button class="btn sm ghost" data-indiarm="${i}">✕</button></div>`).join('')}
        <button class="btn sm" data-act="indiaadd">+ trip</button>
        <hr><h3>Days off</h3><p class="small muted">Travel, illness, a holiday: the plan flows around them.</p>
        <div class="row"><input type="date" id="offFrom"> → <input type="date" id="offTo"><button class="btn" data-act="offrange">Take off</button><button class="btn ghost" data-act="onrange">Clear</button></div></div>
      <div class="card"><h2>Year and money</h2>
        <div class="grid g2"><label class="f">Plan starts<input type="date" value="${s.start}" data-set="start"></label><label class="f">Plan ends<input type="date" value="${s.end}" data-set="end"></label>
        <label class="f">Budget (USD)<input type="number" value="${s.budget}" data-set="budget"></label><label class="f">Max sessions/day for a focus goal<input type="number" min="1" max="6" value="${s.maxPerGoal}" data-set="maxPerGoal"></label></div>
        ${budgetCard(true)}
        <hr><h3>Backup</h3><div class="row"><button class="btn" data-act="export">Download backup</button><label class="btn">Restore from file<input type="file" accept="application/json" id="importFile" hidden></label><button class="btn danger" data-act="erase">Erase everything</button></div>
        <p class="small faint">Curriculum built ${esc(M.BUNDLE.built || '')}.</p></div>
    </div>`;
  },
};

function timeline(d, list) {
  if (!list.length) return `<div class="empty">${d < S.settings.start ? 'The plan starts on ' + fmtDate(S.settings.start) + '.' : d < today() ? 'Nothing was planned or done this day.' : 'Nothing planned. Enjoy it, or add a session.'}</div>`;
  const past = d < today();
  const wins = M.dayWindows(d);
  let html = '', lastWin = null;
  const winOf = x => x.start === null || x.start === undefined ? null : wins.find(w => x.start >= M.toMin(w.s) - 1 && x.start < M.toMin(w.e) + 10);
  for (const x of list) {
    const g = M.goal(x.u.goal);
    const w = winOf(x);
    const label = w ? `${w.s}–${w.e} · ${MODE_LABEL[w.mode]}` : (past ? '' : 'After hours');
    if (label && label !== lastWin) { html += `<div class="win">${label}</div>`; lastWin = label; }
    const st = x.status;
    html += `<div class="block ${st}" data-open="${x.u.uid}" data-ctx="${d}" draggable="true" data-drag="${x.u.uid}" data-from="${d}">
      <div class="tm">${x.start !== null && x.start !== undefined ? M.toHm(x.start) + '<br><span class="faint">' + M.toHm(x.end) + '</span>' : fmtMin(x.u.min)}</div>
      <div class="bar" style="background:${g.color}"></div>
      <div style="min-width:0"><div class="tt">${esc(x.u.title)}</div><div class="oc">${esc(x.u.outcome)}</div>
        <div class="meta"><span class="chip"><span class="dot" style="background:${g.color}"></span>${esc(g.name)}</span><span class="chip">T${x.u.tier} ${x.u.kind}</span>${x.u.cost ? `<span class="chip warn">${money(x.u.cost)}</span>` : ''}
        ${x.carried ? `<span class="chip warn">↻ from ${fmtDate(x.carried, { day: 'numeric', month: 'short' })}</span>` : ''}${x.pinned ? '<span class="chip acc">⌖ moved</span>' : ''}${x.over ? '<span class="chip bad">over capacity</span>' : ''}
        ${st === 'missed' ? '<span class="chip bad">missed → carried</span>' : ''}${st === 'done' && x.doneOn && x.doneOn !== d ? `<span class="chip ok">done ${fmtDate(x.doneOn, { day: 'numeric', month: 'short' })}</span>` : ''}</div></div>
      <button class="check ${st === 'done' ? 'on' : ''}" data-done="${x.u.uid}" data-ctx="${d}" title="Mark done">${st === 'done' ? '✓' : ''}</button></div>`;
  }
  return html;
}
function pill(x, day) {
  const g = M.goal(x.u.goal);
  return `<div class="pill ${x.status} ${x.carried ? 'carried' : ''} ${x.pinned ? 'pinned' : ''}" draggable="true" data-drag="${x.u.uid}" data-from="${day}" data-open="${x.u.uid}" data-ctx="${day}" style="--c:${g.color}">
    <span class="pt">${esc(g.glyph)} ${esc(x.u.title)}</span><small>${x.start !== null && x.start !== undefined ? M.toHm(x.start) + ' · ' : ''}${x.u.min}m</small></div>`;
}
function goalCard(g) {
  const lv = M.goalLevel(g);
  const met = (g.metrics || []).map(m => { const v = M.metricValue(g, m); return v !== null ? `${m.label.replace(/\s*\(.*\)\s*/, '')}: ${m.source === 'ogs:rank' ? fmtOgs(v) : v}` : ''; }).filter(Boolean)[0];
  const nextTier = lv.achieved + 1;
  const frac = lv.cont - Math.floor(lv.cont);
  return `<div class="gcard" data-goal="${g.id}" style="${g.paused ? 'opacity:.5' : ''}">
    ${met ? `<span class="live">● ${esc(met)}</span>` : ''}
    <div class="gh"><span class="glyph" style="background:${g.color}">${esc(g.glyph)}</span><div><div class="gn">${esc(g.name)}</div><div class="gl">${M.TIER_LABEL[lv.achieved]} · top ${lv.p < 1 ? lv.p.toFixed(2) : lv.p.toFixed(0)}%${g.paused ? ' · paused' : ''}</div></div></div>
    ${bellSvg(lv.p, g.color)}
    ${nextTier <= 7 ? `<div class="small muted" style="display:flex;justify-content:space-between"><span>→ ${M.TIER_LABEL[nextTier]}</span><span>${Math.round(frac * 100)}%</span></div><div class="meter"><i style="width:${Math.round(frac * 100)}%;background:${g.color}"></i></div>` : ''}
  </div>`;
}
function scoreTiles(agg, compact = false) {
  const t = today(); let streak = 0;
  for (let d = M.dayMinutes(t) > 0 ? t : M.addDays(t, -1); M.dayMinutes(d) > 0; d = M.addDays(d, -1)) streak++;
  const rar = agg.log10Rarity;
  const rarTxt = rar < 0.3 ? '—' : rar < 6 ? '1 in ' + Math.round(10 ** rar).toLocaleString('en-US') : `1 in 10^${rar.toFixed(1)}`;
  const tiles = [
    ['Polymath score', agg.score, `of 1000 · mean level ${(agg.score / 1000 * 7).toFixed(2)}`],
    ['Rarity of the whole profile', rarTxt, 'if your skills were independent'],
    ['Breadth', `${agg.breadth}/${agg.ls.length}`, 'goals at top 25% or better'],
    ['Streak', `${streak}d`, `${fmtMin(M.dayMinutes(t))} done today`],
  ];
  return compact ? `<div class="card"><div class="grid g2">${tiles.map(([k, v, s]) => `<div><div class="small muted">${k}</div><div style="font-size:22px;font-weight:600">${v}</div><div class="small faint">${s}</div></div>`).join('')}</div></div>`
    : `<div class="tiles">${tiles.map(([k, v, s]) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join('')}</div>`;
}
function liveReadings() {
  const latest = {};
  S.metrics.forEach(m => { if (m.id.startsWith('src:') && (!latest[m.id] || m.t > latest[m.id].t)) latest[m.id] = m; });
  const rows = Object.values(latest).sort((a, b) => a.id.localeCompare(b.id));
  if (!rows.length) return '<p class="small faint">No readings yet.</p>';
  return `<table class="small" style="width:100%;margin-top:10px">${rows.map(m => { const k = m.id.slice(4); return `<tr><td class="muted">${esc(LABELS[k] || k)}</td><td style="text-align:right"><b>${k === 'ogs:rank' ? fmtOgs(m.v) : m.v}</b></td><td class="faint" style="text-align:right">${new Date(m.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</td></tr>`; }).join('')}</table>`;
}
function livePanel() {
  return `<div class="card"><div class="between"><h2>Live</h2><button class="btn sm ghost" data-act="refresh">↻</button></div>${liveReadings()}</div>`;
}
function budgetCard(inline = false) {
  const sp = M.spend(); const cap = S.settings.budget || 1; const tot = sp.spent + sp.planned;
  const body = `<div class="between small"><span>${money(sp.spent)} spent · ${money(sp.planned)} still planned in 2027</span><b style="color:${tot > cap ? 'var(--bad)' : 'var(--ink)'}">${money(tot)} / ${money(cap)}</b></div>
    <div class="meter"><i style="width:${Math.min(100, sp.spent / cap * 100)}%"></i></div><div class="meter" style="margin-top:3px"><i style="width:${Math.min(100, tot / cap * 100)}%;opacity:.45"></i></div>
    <div class="row small" style="margin-top:8px">${Object.entries(sp.by).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([gid, v]) => `<span class="chip"><span class="dot" style="background:${(M.goal(gid) || {}).color}"></span>${esc((M.goal(gid) || {}).name || gid)} ${money(v)}</span>`).join('')}</div>`;
  return inline ? `<div style="margin-top:12px">${body}</div>` : `<div class="card"><h2>Budget</h2><div style="margin-top:8px">${body}</div></div>`;
}
function metricsBlock(g) {
  if (!(g.metrics || []).length) return '';
  return `<hr><h3>Live and logged numbers</h3>${g.metrics.map(m => {
    const v = M.metricValue(g, m);
    const hist = S.metrics.filter(x => x.id === M.metricKey(g, m) || (m.source !== 'manual' && x.id === 'src:' + m.source)).sort((a, b) => a.t - b.t);
    return `<div style="margin-top:8px"><div class="between small"><span>${esc(m.label)} ${m.source !== 'manual' ? `<span class="chip ok">live: ${esc(m.source)}</span>` : ''}</span><b style="font-size:16px">${v === null ? '—' : m.source === 'ogs:rank' ? fmtOgs(v) : v} ${esc(m.unit || '')}</b></div>
      ${sparkSvg(hist)}<div class="row"><input type="number" step="any" placeholder="log a new value" data-metric="${g.id}:${m.id}" style="width:140px"><span class="small faint">targets: ${m.thresholds.map((t, i) => t === null ? '' : `${M.TIER_LABEL[i + 1].replace('Top ', '')}=${m.source === 'ogs:rank' ? fmtOgs(t) : t}`).filter(Boolean).join(' · ')}</span></div></div>`;
  }).join('')}`;
}
function projections() {
  const p = M.plan(); const out = {};
  const sched = new Set(); Object.values(p.days).forEach(l => l.forEach(x => sched.add(x.u.uid)));
  M.goals().forEach(g => {
    let best = M.goalLevel(g).achieved;
    g.units.forEach(u => { if (u.kind === 'milestone' && u.grants && (sched.has(u.uid) || M.isDone(u.uid))) best = Math.max(best, g.combine === 'mean' ? best : u.grants); });
    out[g.id] = best;
  });
  return out;
}

/* ---------- after-render hooks ---------- */
let showQr = false;
const AFTER = {
  graph(main) {
    const gs = Object.fromEntries(M.goals().map(g => [g.id, g]));
    const data = buildGraph(S.notes, gs, uid => (M.unit(uid) || {}).title);
    const host = $('#graphHost', main);
    if (!data.nodes.length) { host.innerHTML = '<div class="empty" style="margin:40px">No notes yet. Open a session, write what you learnt with [[links]], or sketch on its canvas — it shows up here.</div>'; return; }
    cleanupGraph = graphView(host, data, {
      filter: sel.graphQ, accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
      onOpen(n) {
        if (n.type === 'goal') { sel.goal = n.ref; go('goal'); }
        else if (n.type === 'note') { const note = S.notes[n.ref]; if (note && note.uid) openUnit(note.uid); else { sel.note = n.ref; go('notes'); } }
        else { sel.notesQ = n.label; go('notes'); }
      },
    });
  },
  notes(main) {
    const host = $('#noteEditor', main); if (!host) return;
    const on = $('.nlist button.on', main); const id = on ? on.dataset.note : null;
    if (!id) { host.innerHTML = ''; return; }
    sel.note = id;
    noteEditor(host, id, { standalone: true });
  },
};

/* ---------- note editor (used in cards and on the Notes page) ---------- */
function noteEditor(host, id, { uid = null, goal = null, standalone = false } = {}) {
  const n = S.notes[id] && !S.notes[id].del ? S.notes[id] : { title: '', body: '', canvas: { nodes: [], edges: [] }, uid, goal };
  let tab = host.dataset.tab || (n.body ? 'preview' : 'write');
  const save = patch => { const cur = S.notes[id] && !S.notes[id].del ? S.notes[id] : { title: '', body: '', canvas: { nodes: [], edges: [] }, uid, goal }; S.notes[id] = { ...cur, ...patch, t: Date.now() }; St.commit(false); };
  const draw = () => {
    host.dataset.tab = tab;
    const cur = S.notes[id] || n;
    const concepts = new Set([...conceptsIn(cur.body), ...((cur.canvas && cur.canvas.nodes) || []).map(x => x.text)].map(s => s.toLowerCase()));
    const back = Object.entries(S.notes).filter(([k, o]) => k !== id && !o.del && [...conceptsIn(o.body), ...((o.canvas && o.canvas.nodes) || []).map(x => x.text)].some(c => concepts.has(c.toLowerCase())));
    host.innerHTML = `${standalone ? `<input type="text" class="ntitle" value="${esc(cur.title || '')}" placeholder="Title" style="width:100%;font-size:18px;font-weight:600;margin-bottom:8px">` : ''}
      <div class="tabs" role="tablist">${['write', 'preview', 'canvas'].map(t => `<button role="tab" aria-selected="${tab === t}" data-tab="${t}">${t === 'write' ? 'Write' : t === 'preview' ? 'Read' : 'Canvas'}</button>`).join('')}</div>
      <div class="nbody" style="margin-top:10px"></div>
      ${back.length ? `<div class="small muted" style="margin-top:10px"><b>Linked notes:</b> ${back.slice(0, 12).map(([k, o]) => `<a href="#" data-backlink="${k}">${esc(o.title || (o.uid && M.unit(o.uid) ? M.unit(o.uid).title : 'note'))}</a>`).join(' · ')}</div>` : ''}
      ${standalone ? `<div class="row" style="margin-top:12px">${cur.uid && M.unit(cur.uid) ? `<button class="btn sm" data-open="${cur.uid}">Open session</button>` : ''}<button class="btn sm danger" data-delnote="${id}">Delete note</button></div>` : ''}`;
    const body = $('.nbody', host);
    if (tab === 'write') {
      body.innerHTML = `<textarea class="note-area" placeholder="What did you learn? What confused you? Link ideas with [[Concept]] — they become nodes in the graph.\n\n# Key idea\n- …\n\n> A question to come back to">${esc(cur.body || '')}</textarea>`;
      const ta = $('textarea', body); let tm;
      ta.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => save({ body: ta.value }), 400); });
      ta.addEventListener('blur', () => save({ body: ta.value }));
    } else if (tab === 'preview') {
      body.innerHTML = `<div class="md">${mdRender(cur.body)}</div>`;
    } else {
      body.innerHTML = `<div class="cvhost"></div><div class="row" style="margin-top:6px">${uid && M.unit(uid) ? '<button class="btn sm" data-seed>Seed from resources</button>' : ''}<span class="small faint">Ideas here join the graph by name.</span></div>`;
      const ed = canvasEditor($('.cvhost', body), cur.canvas, cv => save({ canvas: cv }));
      const seed = $('[data-seed]', body);
      if (seed) seed.onclick = () => { const u = M.unit(uid); [u.title, ...u.items.map(i => i.title)].slice(0, 9).forEach(t => ed.add(t.length > 40 ? t.slice(0, 38) + '…' : t)); };
    }
    $$('[data-tab]', host).forEach(b => b.onclick = () => { tab = b.dataset.tab; draw(); });
    const ti = $('.ntitle', host); if (ti) ti.addEventListener('change', () => { save({ title: ti.value }); render(); });
    $$('[data-backlink]', host).forEach(a => a.onclick = ev => { ev.preventDefault(); const o = S.notes[a.dataset.backlink]; if (o.uid) openUnit(o.uid); else { sel.note = a.dataset.backlink; closeDrawer(); go('notes'); } });
    $$('.wl', host).forEach(a => a.onclick = () => { sel.graphQ = a.dataset.concept; closeDrawer(); go('graph'); });
    $$('[data-open]', host).forEach(b => b.onclick = () => openUnit(b.dataset.open));
    const dn = $('[data-delnote]', host); if (dn) dn.onclick = () => { if (confirm('Delete this note?')) { St.del('notes', id); sel.note = null; render(); } };
  };
  draw();
}

/* ---------- the drawer ---------- */
function openUnit(uid, ctx) { drawer = { kind: 'unit', uid, ctx, edit: false }; renderDrawer(); }
function closeDrawer() { drawer = null; $('#drawer').classList.remove('open'); $('#scrim').hidden = true; $('#drawer').setAttribute('aria-hidden', 'true'); }
function renderDrawer() {
  const el = $('#drawer');
  if (!drawer) return closeDrawer();
  $('#scrim').hidden = false; el.classList.add('open'); el.setAttribute('aria-hidden', 'false');
  const keepScroll = el.scrollTop;
  const keepTab = $('.notehost', el) ? $('.notehost', el).dataset.tab : null;
  if (drawer.kind === 'unit') el.innerHTML = unitCard(drawer);
  else if (drawer.kind === 'day') el.innerHTML = dayCard(drawer.date);
  else if (drawer.kind === 'newunit') el.innerHTML = unitForm(drawer);
  else if (drawer.kind === 'goalform') el.innerHTML = goalForm(drawer.id);
  el.scrollTop = keepScroll;
  bindDrawer(el, keepTab);
}
function unitCard(dr) {
  const u = M.unit(dr.uid);
  if (!u) return `<div class="dhead"><b>Session not found</b><button class="btn x" data-close>✕</button></div>`;
  const g = M.goal(u.goal); const dn = S.done[u.uid] && S.done[u.uid].on;
  const pinE = St.live('pins', u.uid); const where = dn ? null : M.findInPlan(u.uid);
  const date = dn ? S.done[u.uid].date : where ? where.date : (pinE && pinE.date) || '';
  const time = where && where.start !== undefined ? M.toHm(where.start) : (pinE && pinE.time) || '';
  const edited = St.live('edits', u.uid);
  if (dr.edit) {
    return `<div class="dhead"><span class="glyph" style="background:${g.color}">${esc(g.glyph)}</span><b>Edit session</b><button class="btn x" data-close>✕</button></div>
    <div class="dbody">
      <label class="f">Title<input type="text" id="eTitle" value="${esc(u.title)}"></label>
      <label class="f">Concrete outcome (pass/fail)<textarea id="eOutcome" rows="3">${esc(u.outcome)}</textarea></label>
      <div class="grid g3"><label class="f">Minutes<input type="number" id="eMin" value="${u.min}"></label><label class="f">Kind<select id="eMode">${['mind', 'body', 'outing'].map(m => `<option value="${m}" ${u.mode === m ? 'selected' : ''}>${MODE_LABEL[m]}</option>`).join('')}</select></label><label class="f">Tier<input type="number" min="1" max="7" id="eTier" value="${u.tier}"></label></div>
      <label class="f">Resources — one per line: <code>type | title | url | what to learn</code><textarea id="eItems" rows="8">${esc(u.items.map(i => [i.type, i.title, i.url || '', i.learn || ''].join(' | ')).join('\n'))}</textarea></label>
      <div class="row"><button class="btn primary" data-act="saveedit">Save</button><button class="btn" data-act="canceledit">Cancel</button>${edited ? '<button class="btn" data-act="resetedit">Reset to original</button>' : ''}<button class="btn danger" data-act="delunit">Delete session</button></div>
    </div>`;
  }
  return `<div class="dhead"><span class="glyph" style="background:${g.color}">${esc(g.glyph)}</span><div><b>${esc(g.name)}</b><div class="small muted">builds toward ${M.TIER_LABEL[u.tier]} · ${u.kind} · ${MODE_LABEL[u.mode]} · ${u.min} min${u.cost ? ' · ' + money(u.cost) : ''}</div></div>
    <button class="btn x" data-close>✕</button></div>
  <div class="dbody">
    <div class="between"><h2 style="font-size:20px">${esc(u.title)}</h2><button class="check ${dn ? 'on' : ''}" style="width:30px;height:30px" data-done="${u.uid}" data-ctx="${dr.ctx || ''}">${dn ? '✓' : ''}</button></div>
    <div class="outcome"><b>Done means</b>${esc(u.outcome)}</div>
    <div class="card" style="padding:12px"><div class="between"><h3>Schedule</h3><span class="small muted">${dn ? `Done on ${fmtDate(date)}` : where ? (where.carried ? `↻ carried over from ${fmtDate(where.carried, { day: 'numeric', month: 'short' })} · ` : '') + (pinE ? 'moved by hand' : 'placed automatically') : 'Not scheduled in 2027 yet (later in the queue)'}</span></div>
      ${dn ? '' : `<div class="row" style="margin-top:8px"><input type="date" id="pDate" value="${date}" min="${S.settings.start}" max="${S.settings.end}"><input type="time" id="pTime" value="${time}"><button class="btn primary sm" data-act="pinset">Move here</button>
        <button class="btn sm" data-shift="1">+1 day</button><button class="btn sm" data-shift="7">+1 week</button><button class="btn sm" data-shift="30">+1 month</button>${pinE ? '<button class="btn sm ghost" data-act="unpin">Back to automatic</button>' : ''}</div>`}</div>
    <div><div class="between"><h3>Resources and exactly what to get from each</h3><button class="btn sm ghost" data-act="edit">Edit</button></div>
    <div class="items" style="margin-top:8px">${u.items.map((it, i) => { const on = St.live('items', u.uid + '#' + i); return `<label class="item ${on && on.on ? 'on' : ''}"><input type="checkbox" data-item="${u.uid}#${i}" ${on && on.on ? 'checked' : ''}><span class="ty" title="${it.type}">${TYPE_ICON[it.type] || '•'}</span>
      <div><div class="it">${it.url ? `<a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title)}</a>` : esc(it.title)}</div>${it.learn ? `<div class="il">${esc(it.learn)}</div>` : ''}</div></label>`; }).join('') || '<div class="faint small">No resources listed. Use Edit to add some.</div>'}</div></div>
    <div><div class="between"><h3>Notes</h3><span class="small faint">[[links]] and canvas ideas feed the graph</span></div><div class="notehost" style="margin-top:8px"></div></div>
    <div class="row small"><button class="btn sm ghost" data-goal="${g.id}">Open ${esc(g.name)} →</button></div>
  </div>`;
}
function dayCard(date) {
  const ov = St.live('days', date) || {}; const b = M.dayBudget(date);
  return `<div class="dhead"><b>${fmtDate(date)}</b><button class="btn x" data-close>✕</button></div>
  <div class="dbody">
    <label class="f">Today’s concrete goal (leave empty to use the top session’s outcome)<input type="text" id="dFocus" value="${esc(ov.focus || '')}"></label>
    <label class="row"><input type="checkbox" id="dOff" ${ov.off ? 'checked' : ''}> Day off — the plan flows around it</label>
    <div class="grid g3"><label class="f">Desk minutes<input type="number" id="dMind" placeholder="${b.mind}" value="${ov.mind ?? ''}"></label><label class="f">Training minutes<input type="number" id="dBody" placeholder="${b.body}" value="${ov.body ?? ''}"></label><label class="f">Outing minutes<input type="number" id="dOuting" placeholder="${b.outing}" value="${ov.outing ?? ''}"></label></div>
    <div class="row"><button class="btn primary" data-act="savday">Save</button><button class="btn" data-act="resetday">Reset day</button></div>
    <hr><h3>Move this whole day</h3><p class="small muted">Pins every open session of this day onto another day.</p>
    <div class="row"><input type="date" id="dMove" value="${M.addDays(date, 1)}"><button class="btn" data-act="moveday">Move all</button></div>
  </div>`;
}
function unitForm(dr) {
  const gs = M.goals();
  return `<div class="dhead"><b>New session</b><button class="btn x" data-close>✕</button></div>
  <div class="dbody">
    <label class="f">Goal<select id="nGoal">${gs.map(g => `<option value="${g.id}" ${dr.goal === g.id ? 'selected' : ''}>${esc(g.glyph)} ${esc(g.name)}</option>`).join('')}</select></label>
    <label class="f">Title<input type="text" id="nTitle" placeholder="e.g. Strang L5: transposes, permutations, spaces"></label>
    <label class="f">Concrete outcome (pass/fail)<textarea id="nOutcome" rows="2" placeholder="e.g. Solve 18.06 pset 2 problems 1–4, check against solutions, ≥3 correct"></textarea></label>
    <div class="grid g3"><label class="f">Minutes<input type="number" id="nMin" value="40"></label><label class="f">Kind<select id="nMode">${['mind', 'body', 'outing'].map(m => `<option value="${m}">${MODE_LABEL[m]}</option>`).join('')}</select></label><label class="f">Tier<input type="number" id="nTier" min="1" max="7" value="1"></label></div>
    <div class="grid g2"><label class="f">Day (optional — empty puts it at the end of the goal’s queue)<input type="date" id="nDate" value="${dr.date || ''}"></label><label class="f">Time (optional)<input type="time" id="nTime"></label></div>
    <label class="f">Resources — one per line: <code>type | title | url | what to learn</code><textarea id="nItems" rows="5" placeholder="video | 3Blue1Brown: Essence of LA ch.3 | https://… | matrices as linear maps"></textarea></label>
    <div class="row"><button class="btn primary" data-act="createunit">Add session</button></div>
  </div>`;
}
function goalForm(id) {
  const g = id ? M.goal(id) : null;
  const lv = g ? g.tracks[0].levels : M.defaultLevels();
  return `<div class="dhead"><b>${g ? 'Edit goal' : 'New goal'}</b><button class="btn x" data-close>✕</button></div>
  <div class="dbody">
    <div class="grid g3"><label class="f">Name<input type="text" id="gName" value="${esc(g ? g.name : '')}"></label><label class="f">Glyph<input type="text" id="gGlyph" maxlength="2" value="${esc(g ? g.glyph : '◆')}"></label><label class="f">Colour<input type="color" id="gColor" value="${g ? g.color : '#8b7cf6'}" style="height:32px"></label></div>
    <div class="grid g2"><label class="f">Group<input type="text" id="gGroup" list="groups" value="${esc(g ? g.group : 'Intellectual')}"><datalist id="groups"><option>Intellectual</option><option>Physical</option><option>Music</option></datalist></label><label class="f">Weight (share of time)<input type="number" step="0.5" id="gWeight" value="${g ? g.weight : 2}"></label></div>
    <label class="f">Compared with…<input type="text" id="gComp" value="${esc(g ? g.comparison : '')}"></label>
    <label class="f">Strategy<textarea id="gSum" rows="2">${esc(g ? g.summary : '')}</textarea></label>
    ${g && g.tracks.length > 1 ? '<p class="small muted">This goal has several tracks; edit the first track’s ladder below.</p>' : ''}
    <h3>Ladder</h3>${lv.map(l => `<div class="grid g2" style="gap:6px"><label class="f">${M.TIER_LABEL[l.tier]}<input type="text" data-lt="${l.tier}" value="${esc(l.text)}"></label><label class="f">Proof<input type="text" data-lp="${l.tier}" value="${esc(l.proof || '')}"></label></div>`).join('')}
    <div class="row"><button class="btn primary" data-act="savegoal" data-goal="${id || ''}">${g ? 'Save' : 'Create goal'}</button>${g && S.goals[g.id] && !g.custom ? '<button class="btn" data-act="resetgoal">Reset to original</button>' : ''}</div>
  </div>`;
}
const parseItems = txt => txt.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
  const [type, title, url, learn] = l.split('|').map(s => (s || '').trim());
  return { type: TYPE_ICON[type] ? type : 'topic', title: title || type, ...(url && /^https?:/.test(url) ? { url } : {}), ...(learn ? { learn } : {}) };
});

function bindDrawer(el, keepTab) {
  $$('[data-close]', el).forEach(b => b.onclick = closeDrawer);
  bindCommon(el);
  const dr = drawer;
  if (dr.kind === 'unit') {
    const host = $('.notehost', el);
    if (host) { if (keepTab) host.dataset.tab = keepTab; const u = M.unit(dr.uid); noteEditor(host, 'u:' + dr.uid, { uid: dr.uid, goal: u.goal }); }
    $$('[data-item]', el).forEach(c => c.onchange = () => St.put('items', c.dataset.item, { on: c.checked }));
    $$('[data-shift]', el).forEach(b => b.onclick = () => {
      const base = $('#pDate', el).value || clampDate(today());
      pin(dr.uid, clampDate(M.addDays(base < today() ? today() : base, +b.dataset.shift)), null);
    });
  }
  const act = {
    pinset() { const d = $('#pDate', el).value; if (!d) return toast('Pick a day first.'); pin(dr.uid, d, $('#pTime', el).value || null); },
    unpin() { unpin(dr.uid); },
    edit() { dr.edit = true; renderDrawer(); },
    canceledit() { dr.edit = false; renderDrawer(); },
    saveedit() {
      St.put('edits', dr.uid, { title: $('#eTitle', el).value.trim(), outcome: $('#eOutcome', el).value.trim(), min: Math.max(5, +$('#eMin', el).value || 40), mode: $('#eMode', el).value, tier: Math.min(7, Math.max(1, +$('#eTier', el).value || 1)), items: parseItems($('#eItems', el).value) });
      dr.edit = false; toast('Saved.');
    },
    resetedit() { St.del('edits', dr.uid); dr.edit = false; toast('Back to the original.'); },
    delunit() { if (!confirm('Delete this session? It leaves the plan on every device.')) return; St.del('units', dr.uid); St.del('pins', dr.uid); closeDrawer(); toast('Session deleted.'); },
    savday() {
      const v = id => { const x = $(id, el).value; return x === '' ? undefined : +x; };
      St.put('days', dr.date, { off: $('#dOff', el).checked, focus: $('#dFocus', el).value.trim(), mind: v('#dMind'), body: v('#dBody'), outing: v('#dOuting') });
      closeDrawer(); toast('Day updated.');
    },
    resetday() { St.del('days', dr.date); closeDrawer(); },
    moveday() {
      const to = $('#dMove', el).value; if (!to) return;
      const list = entriesFor(dr.date).filter(x => x.status !== 'done');
      list.forEach(x => { S.pins[x.u.uid] = { date: to, time: null, t: Date.now() }; });
      St.commit(); closeDrawer(); toast(`${list.length} sessions moved to ${fmtDate(to, { day: 'numeric', month: 'short' })}.`);
    },
    createunit() {
      const goal = $('#nGoal', el).value, title = $('#nTitle', el).value.trim();
      if (!title) return toast('Give it a title.');
      const uid = `${goal}/c-${Date.now().toString(36)}`;
      St.put('units', uid, { goal, id: uid.split('/')[1], title, outcome: $('#nOutcome', el).value.trim() || title, min: +$('#nMin', el).value || 40, mode: $('#nMode', el).value, kind: 'practice', tier: +$('#nTier', el).value || 1, track: (M.goal(goal).tracks[0] || {}).id || 'main', items: parseItems($('#nItems', el).value) });
      const d = $('#nDate', el).value; if (d) St.put('pins', uid, { date: d, time: $('#nTime', el).value || null });
      drawer = { kind: 'unit', uid }; toast('Session added.'); renderDrawer();
    },
    savegoal() {
      const id = $('[data-act="savegoal"]', el).dataset.goal;
      const name = $('#gName', el).value.trim(); if (!name) return toast('Name it first.');
      const levels = M.defaultLevels().map(l => ({ tier: l.tier, text: $(`[data-lt="${l.tier}"]`, el).value.trim(), proof: $(`[data-lp="${l.tier}"]`, el).value.trim() }));
      const meta = { name, glyph: $('#gGlyph', el).value.trim() || '◆', color: $('#gColor', el).value, group: $('#gGroup', el).value.trim() || 'Intellectual', comparison: $('#gComp', el).value.trim(), summary: $('#gSum', el).value.trim() };
      const w = +$('#gWeight', el).value;
      if (id) {
        const g = M.goal(id);
        const tracks = g.tracks.map((tr, i) => i === 0 ? { ...tr, levels: tr.levels.map((l, j) => ({ ...l, text: levels[j].text || l.text, proof: levels[j].proof || l.proof })) } : tr);
        const prev = S.goals[id] && !S.goals[id].del ? S.goals[id] : {};
        St.put('goals', id, { ...prev, ...meta, tracks });
        if (w !== g.weight) St.put('weights', id, { w, paused: g.paused });
        toast('Goal saved.');
      } else {
        let gid = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'goal';
        while (M.goal(gid)) gid += '-2';
        St.put('goals', gid, { custom: 1, id: gid, ...meta, weight: w, combine: 'max', tracks: [{ id: 'main', name, levels }], metrics: [] });
        sel.goal = gid; view = 'goal'; toast('Goal created. Add its first sessions.');
      }
      closeDrawer(); render();
    },
    resetgoal() { St.del('goals', drawer.id); closeDrawer(); toast('Goal reset.'); },
  };
  $$('[data-act]', el).forEach(b => { if (act[b.dataset.act]) b.onclick = () => act[b.dataset.act](); });
}

/* ---------- event wiring shared by the page and the drawer ---------- */
function go(v) { view = v; location.hash = v === 'goal' ? 'goal/' + sel.goal : v; render(); window.scrollTo(0, 0); }
function bindCommon(root) {
  $$('[data-view]', root).forEach(b => b.onclick = () => go(b.dataset.view));
  $$('[data-go-day]', root).forEach(b => b.addEventListener('click', ev => { if (ev.target.closest('[data-open]') && ev.target.closest('[data-open]') !== b) return; sel.date = b.dataset.goDay; closeDrawer(); go('today'); }));
  $$('[data-go-week]', root).forEach(b => b.onclick = () => { sel.date = b.dataset.goWeek; render(); });
  $$('[data-go-month]', root).forEach(b => b.onclick = () => { sel.date = b.dataset.goMonth; render(); });
  $$('[data-day]', root).forEach(b => b.onclick = () => { sel.date = b.dataset.day; go('today'); });
  $$('[data-goal]', root).forEach(b => b.addEventListener('click', ev => { if (b.tagName === 'BUTTON' && b.dataset.act) return; ev.preventDefault(); sel.goal = b.dataset.goal; closeDrawer(); go('goal'); }));
  $$('svg .dg[data-goal]', root).forEach(g => g.onclick = () => { sel.goal = g.dataset.goal; go('goal'); });
  $$('[data-open]', root).forEach(b => b.addEventListener('click', ev => { if (ev.target.closest('[data-done]')) return; ev.stopPropagation(); openUnit(b.dataset.open, b.dataset.ctx); }));
  $$('[data-done]', root).forEach(b => b.addEventListener('click', ev => { ev.stopPropagation(); toggleDone(b.dataset.done, b.dataset.ctx || null); }));
  $$('[data-level]', root).forEach(b => b.onclick = () => St.put('levels', b.dataset.level, { tier: +b.dataset.tier }));
  $$('[data-ufilter]', root).forEach(b => b.onclick = () => { sel.unitFilter = b.dataset.ufilter; render(); });
  $$('[data-weight]', root).forEach(r => r.onchange = () => { const g = M.goal(r.dataset.weight); St.put('weights', g.id, { w: +r.value, paused: g.paused }); });
  $$('[data-weight-reset]', root).forEach(b => b.onclick = () => St.del('weights', b.dataset.weightReset));
  $$('[data-pause]', root).forEach(c => c.onchange = () => { const g = M.goal(c.dataset.pause); St.put('weights', g.id, { w: g.weight, paused: c.checked }); });
  $$('[data-metric]', root).forEach(i => i.onchange = () => { if (i.value === '') return; St.addMetric(i.dataset.metric.replace(':', '.'), +i.value); toast('Logged.'); });
  $$('[data-note]', root).forEach(b => b.onclick = () => { sel.note = b.dataset.note; render(); });
  const gq = $('[data-graphq]', root); if (gq) gq.onchange = () => { sel.graphQ = gq.value; render(); };
  const nq = $('[data-notesq]', root); if (nq) nq.oninput = () => { sel.notesQ = nq.value; clearTimeout(nq.t); nq.t = setTimeout(() => { render(); const x = $('[data-notesq]'); x.focus(); x.setSelectionRange(x.value.length, x.value.length); }, 250); };
  // settings fields
  $$('[data-acc]', root).forEach(i => i.onchange = () => { St.setSettings({ accounts: { ...S.settings.accounts, [i.dataset.acc]: i.value.trim() } }); refreshLive(true).then(r => { if (r.changed) render(); }); });
  $$('[data-set]', root).forEach(i => i.onchange = () => St.setSettings({ [i.dataset.set]: i.type === 'number' ? +i.value : i.value }));
  $$('[data-win]', root).forEach(i => i.onchange = () => { const [k, n, f] = i.dataset.win.split(':'); const w = JSON.parse(JSON.stringify(S.settings.windows)); w[k][+n][f] = i.value; St.setSettings({ windows: w }); });
  $$('[data-winrm]', root).forEach(b => b.onclick = () => { const [k, n] = b.dataset.winrm.split(':'); const w = JSON.parse(JSON.stringify(S.settings.windows)); w[k].splice(+n, 1); St.setSettings({ windows: w }); });
  $$('[data-winadd]', root).forEach(b => b.onclick = () => { const k = b.dataset.winadd; const w = JSON.parse(JSON.stringify(S.settings.windows)); w[k].push({ s: '12:00', e: '12:40', mode: 'mind' }); St.setSettings({ windows: w }); });
  $$('[data-india]', root).forEach(i => i.onchange = () => { const [n, f] = i.dataset.india.split(':'); const r = JSON.parse(JSON.stringify(S.settings.india)); r[+n][f] = i.value; St.setSettings({ india: r }); });
  $$('[data-indiarm]', root).forEach(b => b.onclick = () => { const r = [...S.settings.india]; r.splice(+b.dataset.indiarm, 1); St.setSettings({ india: r }); });
  const imp = $('#importFile', root); if (imp) imp.onchange = importFile;
  const tok = $('#ghToken', root); if (tok) tok.onkeydown = e => { if (e.key === 'Enter') ACT.connect(); };
  $$('[data-act]', root).forEach(b => { if (ACT[b.dataset.act] && !b.closest('#drawer')) b.onclick = () => ACT[b.dataset.act](b); });
  // drag and drop between days
  $$('[data-drag]', root).forEach(p => {
    p.addEventListener('dragstart', ev => { ev.dataTransfer.setData('text/plain', p.dataset.drag); ev.dataTransfer.effectAllowed = 'move'; p.classList.add('dragging'); });
    p.addEventListener('dragend', () => p.classList.remove('dragging'));
  });
  $$('[data-drop]', root).forEach(z => {
    z.addEventListener('dragover', ev => { ev.preventDefault(); z.classList.add('drop'); });
    z.addEventListener('dragleave', () => z.classList.remove('drop'));
    z.addEventListener('drop', ev => {
      ev.preventDefault(); z.classList.remove('drop');
      const uid = ev.dataTransfer.getData('text/plain'); if (!uid || !M.unit(uid)) return;
      const d = z.dataset.drop;
      if (d < today()) return toast('That day is past. Drop it on today or later.');
      if (M.isDone(uid)) return toast('That one is already done.');
      pin(uid, d, null);
    });
  });
}
const ACT = {
  dayopts(b) { drawer = { kind: 'day', date: b.dataset.date }; renderDrawer(); },
  newunit(b) { drawer = { kind: 'newunit', date: b.dataset.date && b.dataset.date >= today() ? b.dataset.date : '', goal: b.dataset.goal || sel.goal }; renderDrawer(); },
  newgoal() { drawer = { kind: 'goalform', id: null }; renderDrawer(); },
  editgoal(b) { drawer = { kind: 'goalform', id: b.dataset.goal }; renderDrawer(); },
  delgoal(b) { const g = M.goal(b.dataset.goal); if (!confirm(`Delete “${g.name}” and drop its sessions from the plan? Your notes stay.`)) return; St.del('goals', g.id); go('goals'); toast('Goal deleted.'); },
  newnote() { const id = 'n-' + Date.now().toString(36); S.notes[id] = { title: 'Untitled note', body: '', canvas: { nodes: [], edges: [] }, t: Date.now() }; St.commit(false); sel.note = id; sel.notesQ = ''; go('notes'); },
  async refresh() { toast('Fetching live numbers…'); const r = await refreshLive(true); render(); toast(r.errors && r.errors.length ? `Updated; couldn’t reach ${r.errors.join(', ')}.` : 'Live numbers updated.'); },
  async connect() { try { await St.connect($('#ghToken').value); toast(`Sync is on. Progress lives in a secret gist on @${St.sync.user}.`); render(); } catch (e) { toast(e.message); } },
  disconnect() { if (!confirm('Stop syncing on this device? Nothing is deleted.')) return; St.disconnect(); render(); },
  syncnow() { St.syncNow(); },
  qr() { showQr = !showQr; render(); },
  async copylink() { try { await navigator.clipboard.writeText(St.setupLink()); toast('Setup link copied. It carries your token: treat it like a password.'); } catch (e) { toast('Couldn’t copy. Use the QR code.'); } },
  indiaadd() { St.setSettings({ india: [...(S.settings.india || []), { from: '2027-10-01', to: '2027-10-31' }] }); },
  offrange() { const a = $('#offFrom').value, b = $('#offTo').value || a; if (!a) return toast('Pick the first day.'); for (let d = a; d <= b; d = M.addDays(d, 1)) S.days[d] = { ...(St.live('days', d) || {}), off: true, t: Date.now() }; St.commit(); toast('Days off set.'); },
  onrange() { const a = $('#offFrom').value, b = $('#offTo').value || a; if (!a) return; for (let d = a; d <= b; d = M.addDays(d, 1)) if (S.days[d]) S.days[d] = { ...S.days[d], off: false, t: Date.now() }; St.commit(); toast('Cleared.'); },
  export() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' })); a.download = `polymath-2027-${today()}.json`; a.click(); },
  erase() { if (prompt('Type erase to delete all progress here' + (St.sync.token ? ' and in your synced gist.' : '.')) !== 'erase') return; St.replaceState(St.baseState()); toast('Erased.'); },
};
function importFile(ev) {
  const f = ev.target.files[0]; if (!f) return;
  f.text().then(t => { const d = JSON.parse(t); if (!d || !d.v) throw new Error('not a backup'); if (!confirm('Replace everything here (and in the gist) with this file?')) return; St.replaceState(d); toast('Restored.'); }).catch(e => toast('Couldn’t read that file: ' + e.message));
}
function syncSentence() {
  const s = St.sync;
  if (!s.token) return 'Not syncing. Progress is saved in this browser only.';
  if (s.state === 'err') return s.note;
  if (s.state === 'wait') return s.note;
  if (s.state === 'busy') return 'Syncing with your gist…';
  return `Synced as @${s.user || '…'}${s.last ? ' · ' + new Date(s.last).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''}${s.borrowed ? ' · using the grind tracker’s token' : ''}.`;
}
function paintSync() {
  const p = $('#syncPill'); const s = St.sync;
  p.dataset.s = s.token ? s.state : 'off';
  $('span', p).textContent = !s.token ? 'This device only' : ({ ok: 'Synced', busy: 'Syncing…', wait: 'Waiting to sync', err: 'Sync problem', off: 'This device only' })[s.state];
  p.title = syncSentence();
}

/* ---------- markdown mirror in the gist ---------- */
St.setMarkdown(() => {
  try {
    const agg = M.aggregate();
    const lines = [`# Polymath 2027`, '', `Score ${agg.score}/1000 · breadth ${agg.breadth}/${agg.ls.length} · updated ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`, '', '| Goal | Level | Top % | Done |', '|---|---|---|---|'];
    agg.ls.forEach(l => lines.push(`| ${l.g.name} | ${M.TIER_LABEL[l.achieved]} | ${l.p.toFixed(1)} | ${l.g.units.filter(u => M.isDone(u.uid)).length}/${l.g.units.length} |`));
    lines.push('', '## Recently done', '');
    Object.entries(S.done).filter(([, d]) => d.on).sort((a, b) => b[1].t - a[1].t).slice(0, 60).forEach(([uid, d]) => { const u = M.unit(uid); if (u) lines.push(`- ${d.date} · ${M.goal(u.goal).name}: ${u.title}`); });
    return lines.join('\n');
  } catch (e) { return '# Polymath 2027'; }
});

/* ---------- boot ---------- */
function applyTheme() { const t = localStorage.getItem('poly-theme'); if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }
async function boot() {
  applyTheme();
  $('#themeBtn').onclick = () => { const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'); localStorage.setItem('poly-theme', cur === 'dark' ? 'light' : 'dark'); applyTheme(); render(); };
  $$('#nav button').forEach(b => b.onclick = () => { if (b.dataset.v === 'today') sel.date = null; closeDrawer(); go(b.dataset.v); });
  $('#scrim').onclick = closeDrawer;
  $('#syncPill').onclick = () => go('settings');
  addEventListener('keydown', e => { if (e.key === 'Escape' && drawer && !e.target.closest('input,textarea,[contenteditable="true"]')) closeDrawer(); });
  const link = St.consumeSetupLink();
  const h = location.hash.slice(1);
  if (h.startsWith('goal/')) { sel.goal = h.slice(5); view = 'goal'; } else if (VIEWS[h]) view = h;
  $('#main').innerHTML = '<div class="empty">Loading the curriculum…</div>';
  try { await M.loadBundle(); } catch (e) { $('#main').innerHTML = `<div class="empty">Couldn’t load the curriculum (${esc(e.message)}).</div>`; return; }
  St.onChange(() => { M.invalidate(); render(); });
  St.onSync(paintSync);
  addEventListener('hashchange', () => { const x = location.hash.slice(1); if (x.startsWith('goal/')) { const id = x.slice(5); if (view !== 'goal' || sel.goal !== id) { sel.goal = id; view = 'goal'; render(); } } else if (VIEWS[x] && x !== view) { view = x; render(); } });
  render();
  paintSync();
  St.bootSync().then(fromLink => { paintSync(); if (link === 'bad') toast('That setup link didn’t contain a usable token.'); else if (fromLink) toast(`This device is now syncing as @${St.sync.user}.`); });
  refreshLive().then(r => { if (r.changed) { M.invalidate(); render(); } });
  setInterval(() => { refreshLive().then(r => { if (r.changed) { M.invalidate(); render(); } }); }, 30 * 60e3);
  let lastDay = today();
  setInterval(() => { if (today() !== lastDay) { lastDay = today(); M.invalidate(); render(); } }, 60e3);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
