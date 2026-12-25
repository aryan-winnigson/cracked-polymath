/* ===== A small QR encoder =====
   Byte mode, error correction level M, versions 1 to 10, which is ample for a
   setup link. It is written out here rather than fetched from anywhere so the
   token in the link is only ever drawn on your own screen. */

const QR_EC = { // version: [EC codewords per block, blocks and data codewords in group 1, then group 2]
  1:[10,1,16,0,0], 2:[16,1,28,0,0], 3:[26,1,44,0,0], 4:[18,2,32,0,0], 5:[24,2,43,0,0],
  6:[16,4,27,0,0], 7:[18,4,31,0,0], 8:[22,2,38,2,39], 9:[22,3,36,2,37], 10:[26,4,43,1,44]};
const QR_ALIGN = {1:[], 2:[6,18], 3:[6,22], 4:[6,26], 5:[6,30], 6:[6,34], 7:[6,22,38], 8:[6,24,42], 9:[6,26,46], 10:[6,28,50]};

const GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
(() => { let x = 1; for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x = (x << 1) ^ (x & 0x80 ? 0x11D : 0); }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]; })();
const gfMul = (a, b) => a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0;

function rsGen(n) {
  let p = [1];
  for (let i = 0; i < n; i++) {
    const q = new Array(p.length + 1).fill(0);
    for (let j = 0; j < p.length; j++) { q[j] ^= p[j]; q[j + 1] ^= gfMul(p[j], GF_EXP[i]); }
    p = q;
  }
  return p;
}
function rsEncode(data, n) {
  const gen = rsGen(n), res = new Uint8Array(n);
  for (const d of data) {
    const factor = d ^ res[0];
    res.copyWithin(0, 1); res[n - 1] = 0;
    if (factor) for (let i = 0; i < n; i++) res[i] ^= gfMul(gen[i + 1], factor);
  }
  return res;
}

const QR_MASK = [
  (r, c) => (r + c) % 2 === 0,
  (r, c) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => (r * c) % 2 + (r * c) % 3 === 0,
  (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0,
  (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0];

function qrPenalty(m) {
  const n = m.length;
  let score = 0, dark = 0;
  const line = get => {
    let run = 1, prev = get(0);
    for (let i = 1; i < n; i++) {
      const v = get(i);
      if (v === prev) { run++; if (run === 5) score += 3; else if (run > 5) score++; }
      else { run = 1; prev = v; }
    }
  };
  for (let i = 0; i < n; i++) { line(j => m[i][j]); line(j => m[j][i]); }
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++)
    if (m[r][c] === m[r][c+1] && m[r][c] === m[r+1][c] && m[r][c] === m[r+1][c+1]) score += 3;
  const FINDERISH = [1,0,1,1,1,0,1,0,0,0,0];
  const hunt = get => {
    for (let i = 0; i + 11 <= n; i++) {
      let fwd = true, back = true;
      for (let k = 0; k < 11; k++) {
        if (get(i + k) !== FINDERISH[k]) fwd = false;
        if (get(i + k) !== FINDERISH[10 - k]) back = false;
      }
      if (fwd || back) score += 40;
    }
  };
  for (let i = 0; i < n; i++) { hunt(j => m[i][j]); hunt(j => m[j][i]); }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) dark++;
  score += 10 * Math.floor(Math.abs(dark * 100 / (n * n) - 50) / 5);
  return score;
}

function qrEncode(text) {
  const bytes = new TextEncoder().encode(text);
  let ver = 0;
  for (let v = 1; v <= 10; v++) {
    const [, g1b, g1d, g2b, g2d] = QR_EC[v];
    if (bytes.length * 8 + 4 + (v < 10 ? 8 : 16) <= (g1b * g1d + g2b * g2d) * 8) { ver = v; break; }
  }
  if (!ver) return null; // longer than this encoder handles

  const [ecLen, g1b, g1d, g2b, g2d] = QR_EC[ver];
  const totalData = g1b * g1d + g2b * g2d;
  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(4, 4);                               // byte mode
  push(bytes.length, ver < 10 ? 8 : 16);
  bytes.forEach(b => push(b, 8));
  for (let i = 0; i < 4 && bits.length < totalData * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; data.length < totalData; i++) data.push(i % 2 ? 0x11 : 0xEC);

  const blocks = [], ecs = [];
  let off = 0;
  for (let i = 0; i < g1b + g2b; i++) {
    const len = i < g1b ? g1d : g2d;
    const blk = data.slice(off, off + len); off += len;
    blocks.push(blk); ecs.push(rsEncode(blk, ecLen));
  }
  const stream = [];
  for (let i = 0; i < Math.max(g1d, g2d); i++) blocks.forEach(b => { if (i < b.length) stream.push(b[i]); });
  for (let i = 0; i < ecLen; i++) ecs.forEach(b => stream.push(b[i]));

  const size = ver * 4 + 17;
  const m = Array.from({length:size}, () => new Array(size).fill(0));
  const fn = Array.from({length:size}, () => new Array(size).fill(false));
  const put = (r, c, v) => { if (r >= 0 && c >= 0 && r < size && c < size) { m[r][c] = v; fn[r][c] = true; } };

  [[0,0],[0,size-7],[size-7,0]].forEach(([br, bc]) => {
    for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) {
      const ring = i >= 0 && i <= 6 && j >= 0 && j <= 6 && (i === 0 || i === 6 || j === 0 || j === 6);
      const core = i >= 2 && i <= 4 && j >= 2 && j <= 4;
      put(br + i, bc + j, ring || core ? 1 : 0);
    }
  });
  for (let i = 8; i < size - 8; i++) { put(6, i, i % 2 ? 0 : 1); put(i, 6, i % 2 ? 0 : 1); }
  const ap = QR_ALIGN[ver], last = ap[ap.length - 1];
  ap.forEach(r => ap.forEach(c => {
    // Only the three that would sit on a finder pattern are left out. The ones
    // crossing the timing line are drawn, and overwrite it where they meet.
    if ((r === 6 && c === 6) || (r === 6 && c === last) || (r === last && c === 6)) return;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++)
      put(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) === 1 ? 0 : 1);
  }));
  for (let i = 0; i < 9; i++) { put(8, i, 0); put(i, 8, 0); }
  for (let i = 0; i < 8; i++) { put(8, size - 1 - i, 0); put(size - 1 - i, 8, 0); }
  put(size - 8, 8, 1); // the module that is always dark
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
    const vb = (ver << 12) | (rem & 0xFFF);
    for (let i = 0; i < 18; i++) {
      const bit = (vb >>> i) & 1, r = Math.floor(i / 3), c = size - 11 + i % 3;
      put(r, c, bit); put(c, r, bit);
    }
  }

  let bi = 0;
  const flat = [];
  stream.forEach(b => { for (let i = 7; i >= 0; i--) flat.push((b >> i) & 1); });
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // the vertical timing line is not part of the zigzag
    for (let v = 0; v < size; v++) {
      const row = upward ? size - 1 - v : v;
      for (let k = 0; k < 2; k++) {
        const col = right - k;
        if (fn[row][col]) continue;
        m[row][col] = bi < flat.length ? flat[bi++] : 0;
      }
    }
    upward = !upward;
  }

  const apply = mask => m.map((row, r) => row.map((v, c) => fn[r][c] ? v : v ^ (QR_MASK[mask](r, c) ? 1 : 0)));
  let best = null, bestScore = Infinity, bestMask = 0;
  for (let mask = 0; mask < 8; mask++) {
    const cand = apply(mask), s = qrPenalty(cand);
    if (s < bestScore) { bestScore = s; best = cand; bestMask = mask; }
  }
  let rem = bestMask; // EC level M is 0b00, so the five data bits are just the mask
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const fb = (((bestMask << 10) | (rem & 0x3FF)) ^ 0x5412) & 0x7FFF;
  const bit = i => (fb >>> i) & 1;
  for (let i = 0; i <= 5; i++) best[i][8] = bit(i);
  best[7][8] = bit(6); best[8][8] = bit(7); best[8][7] = bit(8);
  for (let i = 9; i < 15; i++) best[8][14 - i] = bit(i);
  for (let i = 0; i < 8; i++) best[8][size - 1 - i] = bit(i);
  for (let i = 8; i < 15; i++) best[size - 15 + i][8] = bit(i);
  best[size - 8][8] = 1;
  return best;
}

function qrSvg(text, px = 190) {
  const m = qrEncode(text);
  if (!m) return '<p class="muted">That link is too long to turn into a QR code. Use the copy button instead.</p>';
  const n = m.length, quiet = 4, total = n + quiet * 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  return `<svg viewBox="0 0 ${total} ${total}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="Setup QR code">
    <rect width="${total}" height="${total}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

export { qrSvg };
