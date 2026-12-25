/* ===== Knowledge graph and per-session canvas =====
   Two pieces, Obsidian-style:
   - graphView(): every note, the [[concepts]] it links, the ideas drawn on its
     canvas and the goal it belongs to, laid out by a small force simulation.
   - canvasEditor(): a board on each session card. Double-click to add an
     idea, drag to move, drag from the dot to connect, select + Delete to remove.
   Ideas with the same name are the same node in the graph, so what you learn
   in one goal links up with what you learnt in another. */

const LINK_RE = /\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g;
export const conceptsIn = text => [...String(text || '').matchAll(LINK_RE)].map(m => m[1].trim()).filter(Boolean);
const norm = s => s.trim().toLowerCase();

export function buildGraph(notes, goalsById, unitTitle) {
  const nodes = new Map(), edges = [];
  const node = (id, o) => { if (!nodes.has(id)) nodes.set(id, { id, deg: 0, ...o }); return nodes.get(id); };
  const link = (a, b, kind) => { if (a === b) return; edges.push({ a, b, kind }); nodes.get(a).deg++; nodes.get(b).deg++; };
  for (const [id, n] of Object.entries(notes)) {
    if (n.del) continue;
    const hasContent = (n.body && n.body.trim()) || (n.canvas && n.canvas.nodes && n.canvas.nodes.length);
    if (!hasContent) continue;
    const nid = 'n:' + id;
    node(nid, { type: 'note', label: n.title || (n.uid && unitTitle(n.uid)) || 'Note', ref: id, goal: n.goal });
    if (n.goal && goalsById[n.goal]) {
      const g = goalsById[n.goal];
      node('g:' + g.id, { type: 'goal', label: g.name, color: g.color, ref: g.id });
      link(nid, 'g:' + g.id, 'goal');
    }
    const cs = new Set(conceptsIn(n.body).map(norm));
    const labels = {};
    conceptsIn(n.body).forEach(c => { labels[norm(c)] = c; });
    const cv = n.canvas || { nodes: [], edges: [] };
    const cvId = {};
    (cv.nodes || []).forEach(x => { const k = norm(x.text || ''); if (!k) return; cs.add(k); labels[k] = labels[k] || x.text.trim(); cvId[x.id] = k; });
    cs.forEach(k => { node('c:' + k, { type: 'concept', label: labels[k] || k }); link(nid, 'c:' + k, 'mention'); });
    (cv.edges || []).forEach(e => { const a = cvId[e.a], b = cvId[e.b]; if (a && b) link('c:' + a, 'c:' + b, 'idea'); });
  }
  return { nodes: [...nodes.values()], edges };
}

export function graphView(host, data, { onOpen, accent = '#a78bfa', filter = '' } = {}) {
  host.innerHTML = '';
  const cv = document.createElement('canvas');
  cv.className = 'graph-canvas';
  host.appendChild(cv);
  const ctx = cv.getContext('2d');
  const N = data.nodes.map((n, i) => ({ ...n, x: Math.cos(i * 2.4) * (40 + i * 3), y: Math.sin(i * 2.4) * (40 + i * 3), vx: 0, vy: 0 }));
  const idx = new Map(N.map((n, i) => [n.id, i]));
  const E = data.edges.map(e => ({ a: idx.get(e.a), b: idx.get(e.b), kind: e.kind })).filter(e => e.a !== undefined && e.b !== undefined);
  const nbr = N.map(() => new Set());
  E.forEach(e => { nbr[e.a].add(e.b); nbr[e.b].add(e.a); });
  let view = { x: 0, y: 0, k: Math.max(0.5, Math.min(2, 2.2 - N.length / 120)) }, alpha = 1, hover = -1, drag = null, pan = null, raf = 0, W = 0, H = 0;
  const q = norm(filter);
  const radius = n => n.type === 'goal' ? 9 + Math.sqrt(n.deg) * 1.4 : n.type === 'note' ? 4 + Math.sqrt(n.deg) : 3 + Math.sqrt(n.deg) * 1.2;
  const css = getComputedStyle(document.documentElement);
  const col = { ink: css.getPropertyValue('--ink').trim() || '#ddd', dim: css.getPropertyValue('--ink-3').trim() || '#777', line: css.getPropertyValue('--rule').trim() || '#444', note: css.getPropertyValue('--ink-2').trim() || '#aaa' };

  function resize() {
    const r = host.getBoundingClientRect(); W = r.width; H = Math.max(320, r.height);
    const dpr = devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  function step() {
    const n = N.length;
    for (let i = 0; i < n; i++) {
      const a = N[i];
      for (let j = i + 1; j < n; j++) {
        const b = N[j]; let dx = a.x - b.x, dy = a.y - b.y; let d2 = dx * dx + dy * dy + 0.01;
        if (d2 > 90000) continue;
        const f = 900 / d2 * alpha; const d = Math.sqrt(d2);
        dx /= d; dy /= d; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
      }
    }
    for (const e of E) {
      const a = N[e.a], b = N[e.b]; const dx = b.x - a.x, dy = b.y - a.y; const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const L = e.kind === 'goal' ? 70 : 45; const f = (d - L) * 0.02 * alpha;
      a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f;
    }
    for (const p of N) {
      p.vx -= p.x * 0.004 * alpha; p.vy -= p.y * 0.004 * alpha;
      if (drag && N[drag.i] === p) continue;
      p.vx *= 0.82; p.vy *= 0.82; p.x += p.vx; p.y += p.vy;
    }
    alpha *= 0.985;
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.save(); ctx.translate(W / 2 + view.x, H / 2 + view.y); ctx.scale(view.k, view.k);
    const hl = hover >= 0 ? nbr[hover] : null;
    for (const e of E) {
      const a = N[e.a], b = N[e.b];
      const on = hl && (e.a === hover || e.b === hover);
      ctx.strokeStyle = on ? accent : col.line; ctx.globalAlpha = hl && !on ? 0.25 : (e.kind === 'idea' ? 0.9 : 0.6);
      ctx.lineWidth = (on ? 1.6 : 0.8) / Math.sqrt(view.k);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    N.forEach((p, i) => {
      const r = radius(p);
      const match = q && norm(p.label).includes(q);
      const faded = (hl && i !== hover && !hl.has(i)) || (q && !match);
      ctx.globalAlpha = faded ? 0.2 : 1;
      ctx.fillStyle = p.type === 'goal' ? (p.color || accent) : p.type === 'note' ? col.note : (i === hover || match ? accent : col.dim);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      if (i === hover || match) { ctx.strokeStyle = accent; ctx.lineWidth = 2 / view.k; ctx.stroke(); }
      const showLabel = p.type === 'goal' || N.length < 80 || view.k > 1.1 || i === hover || (hl && hl.has(i)) || match || p.deg > 4;
      if (showLabel) {
        ctx.fillStyle = col.ink; ctx.font = `${(p.type === 'goal' ? 12 : 10.5) / Math.max(0.7, view.k) * Math.min(view.k, 1.4)}px system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.fillText(p.label.length > 38 ? p.label.slice(0, 36) + '…' : p.label, p.x, p.y + r + 11 / view.k);
      }
    });
    ctx.restore(); ctx.globalAlpha = 1;
  }
  function loop() { if (alpha > 0.01 || drag) { step(); } draw(); raf = requestAnimationFrame(loop); }
  const world = (ev) => { const r = cv.getBoundingClientRect(); return { x: (ev.clientX - r.left - W / 2 - view.x) / view.k, y: (ev.clientY - r.top - H / 2 - view.y) / view.k }; };
  const pick = (ev) => { const w = world(ev); let best = -1, bd = Infinity; N.forEach((p, i) => { const d = Math.hypot(p.x - w.x, p.y - w.y); if (d < radius(p) + 5 / view.k && d < bd) { bd = d; best = i; } }); return best; };
  const pointers = new Map(); let pinch = null, moved = false;
  cv.addEventListener('pointerdown', ev => {
    cv.setPointerCapture(ev.pointerId); pointers.set(ev.pointerId, ev); moved = false;
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), k: view.k }; drag = pan = null; return; }
    const i = pick(ev);
    if (i >= 0) { drag = { i }; alpha = Math.max(alpha, 0.3); } else pan = { x: ev.clientX - view.x, y: ev.clientY - view.y };
  });
  cv.addEventListener('pointermove', ev => {
    if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, ev);
    if (pinch && pointers.size === 2) { const [a, b] = [...pointers.values()]; view.k = Math.min(4, Math.max(0.2, pinch.k * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch.d)); return; }
    if (drag) { const w = world(ev); const p = N[drag.i]; p.x = w.x; p.y = w.y; p.vx = p.vy = 0; moved = true; return; }
    if (pan) { view.x = ev.clientX - pan.x; view.y = ev.clientY - pan.y; moved = true; return; }
    const h = pick(ev); if (h !== hover) { hover = h; cv.style.cursor = h >= 0 ? 'pointer' : 'grab'; }
  });
  const up = ev => {
    pointers.delete(ev.pointerId);
    if (pointers.size < 2) pinch = null;
    if (drag && !moved && onOpen) onOpen(N[drag.i]);
    drag = null; pan = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', ev => { ev.preventDefault(); const f = Math.exp(-ev.deltaY * 0.0015); view.k = Math.min(4, Math.max(0.2, view.k * f)); }, { passive: false });
  const ro = new ResizeObserver(resize); ro.observe(host);
  resize(); for (let i = 0; i < 120; i++) step(); loop();
  return () => { cancelAnimationFrame(raf); ro.disconnect(); };
}

/* ----- the board on a session card ----- */
export function canvasEditor(host, value, onChange) {
  const st = { nodes: [...((value && value.nodes) || [])], edges: [...((value && value.edges) || [])] };
  let sel = null, link = null, dragN = null;
  host.innerHTML = `<div class="board" tabindex="0"><svg class="board-svg"><defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs><g class="edges"></g><line class="ghost" x1="0" y1="0" x2="0" y2="0"/></svg><div class="board-nodes"></div><p class="board-hint">Double-click to add an idea · drag the dot to connect · select + Delete to remove</p></div>`;
  const board = host.querySelector('.board'), svg = host.querySelector('svg'), eg = svg.querySelector('.edges'), ghost = svg.querySelector('.ghost'), layer = host.querySelector('.board-nodes');
  const save = () => onChange({ nodes: st.nodes, edges: st.edges });
  const pos = ev => { const r = board.getBoundingClientRect(); return { x: ev.clientX - r.left + board.scrollLeft, y: ev.clientY - r.top + board.scrollTop }; };
  const center = n => { const el = layer.querySelector(`[data-id="${n.id}"]`); const w = el ? el.offsetWidth : 80, h = el ? el.offsetHeight : 30; return { x: n.x + w / 2, y: n.y + h / 2, w, h }; };
  function edgePoint(n, toward) { const c = center(n); const dx = toward.x - c.x, dy = toward.y - c.y; const s = Math.min(Math.abs((c.w / 2 + 4) / (dx || 1e-6)), Math.abs((c.h / 2 + 4) / (dy || 1e-6))); return { x: c.x + dx * s, y: c.y + dy * s }; }
  function drawEdges() {
    eg.innerHTML = '';
    st.edges.forEach((e, i) => {
      const a = st.nodes.find(n => n.id === e.a), b = st.nodes.find(n => n.id === e.b); if (!a || !b) return;
      const p = edgePoint(a, center(b)), q = edgePoint(b, center(a));
      const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      Object.entries({ x1: p.x, y1: p.y, x2: q.x, y2: q.y }).forEach(([k, v]) => l.setAttribute(k, v));
      l.setAttribute('marker-end', 'url(#arr)'); l.setAttribute('class', 'edge' + (sel && sel.edge === i ? ' sel' : ''));
      l.addEventListener('pointerdown', ev => { ev.stopPropagation(); sel = { edge: i }; render(); board.focus(); });
      eg.appendChild(l);
    });
    const max = st.nodes.reduce((m, n) => ({ x: Math.max(m.x, n.x + 240), y: Math.max(m.y, n.y + 100) }), { x: 0, y: 0 });
    svg.setAttribute('width', Math.max(board.clientWidth, max.x)); svg.setAttribute('height', Math.max(board.clientHeight, max.y));
  }
  function render() {
    layer.innerHTML = '';
    st.nodes.forEach(n => {
      const el = document.createElement('div');
      el.className = 'bnode' + (sel && sel.node === n.id ? ' sel' : ''); el.dataset.id = n.id;
      el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
      el.innerHTML = `<span class="btext"></span><i class="bport" title="Drag to connect"></i>`;
      el.querySelector('.btext').textContent = n.text;
      el.addEventListener('pointerdown', ev => {
        if (ev.target.classList.contains('bport')) { ev.stopPropagation(); link = { from: n.id }; board.setPointerCapture(ev.pointerId); return; }
        if (ev.target.isContentEditable) return;
        ev.stopPropagation(); sel = { node: n.id }; const p = pos(ev); dragN = { n, dx: p.x - n.x, dy: p.y - n.y, moved: false };
        board.setPointerCapture(ev.pointerId); layer.querySelectorAll('.bnode').forEach(x => x.classList.toggle('sel', x.dataset.id === n.id)); board.focus();
      });
      el.addEventListener('dblclick', ev => { ev.stopPropagation(); edit(el, n); });
      layer.appendChild(el);
    });
    drawEdges();
  }
  function edit(el, n) {
    const t = el.querySelector('.btext'); t.contentEditable = 'true'; t.focus();
    document.getSelection().selectAllChildren(t);
    const done = () => { t.contentEditable = 'false'; const v = t.textContent.trim(); if (v) n.text = v; else { st.nodes = st.nodes.filter(x => x !== n); st.edges = st.edges.filter(e => e.a !== n.id && e.b !== n.id); } save(); render(); };
    t.addEventListener('blur', done, { once: true });
    t.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); t.blur(); } ev.stopPropagation(); });
  }
  board.addEventListener('pointermove', ev => {
    if (dragN) { const p = pos(ev); dragN.n.x = Math.max(0, p.x - dragN.dx); dragN.n.y = Math.max(0, p.y - dragN.dy); dragN.moved = true; const el = layer.querySelector(`[data-id="${dragN.n.id}"]`); el.style.left = dragN.n.x + 'px'; el.style.top = dragN.n.y + 'px'; drawEdges(); }
    if (link) { const a = st.nodes.find(n => n.id === link.from); const c = center(a); const p = pos(ev); Object.entries({ x1: c.x, y1: c.y, x2: p.x, y2: p.y }).forEach(([k, v]) => ghost.setAttribute(k, v)); ghost.style.display = 'block'; }
  });
  board.addEventListener('pointerup', ev => {
    if (dragN) { if (dragN.moved) save(); dragN = null; }
    if (link) {
      ghost.style.display = 'none';
      const target = document.elementFromPoint(ev.clientX, ev.clientY);
      const el = target && target.closest('.bnode');
      if (el && el.dataset.id !== link.from && !st.edges.some(e => e.a === link.from && e.b === el.dataset.id)) { st.edges.push({ a: link.from, b: el.dataset.id }); save(); render(); }
      link = null;
    }
  });
  board.addEventListener('pointerdown', ev => { if (ev.target === board || ev.target.tagName === 'svg' || ev.target === layer) { sel = null; render(); } });
  board.addEventListener('dblclick', ev => {
    if (ev.target.closest('.bnode')) return;
    const p = pos(ev); const n = { id: Math.random().toString(36).slice(2, 9), x: Math.max(0, p.x - 40), y: Math.max(0, p.y - 14), text: 'idea' };
    st.nodes.push(n); save(); render(); edit(layer.querySelector(`[data-id="${n.id}"]`), n);
  });
  board.addEventListener('keydown', ev => {
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && sel) {
      if (sel.node) { st.nodes = st.nodes.filter(n => n.id !== sel.node); st.edges = st.edges.filter(e => e.a !== sel.node && e.b !== sel.node); }
      if (sel.edge !== undefined) st.edges.splice(sel.edge, 1);
      sel = null; save(); render(); ev.preventDefault();
    }
  });
  render();
  return { add(text) { const n = { id: Math.random().toString(36).slice(2, 9), x: 20 + (st.nodes.length % 3) * 240, y: 20 + Math.floor(st.nodes.length / 3) * 70, text }; st.nodes.push(n); save(); render(); } };
}
