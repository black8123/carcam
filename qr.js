/* QRコードを作るだけの小さな部品（JIS X 0510。バイトモード、誤り訂正レベルL、型番1〜40）。外へは何も送らない。
   makeQR(文字列) は、黒い所が true の正方形の表を返す。長すぎて入らないときは null */
(function () {
  'use strict';
  const PER = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
  const NUM = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25];
  const raw = v => { let r = (16 * v + 128) * v + 64; if (v > 1) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v > 6) r -= 36; } return r; };
  const room = v => Math.floor(raw(v) / 8) - PER[v] * NUM[v];
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
  function divisor(n) { const r = new Array(n).fill(0); r[n - 1] = 1; let root = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = mul(r[j], root); if (j + 1 < n) r[j] ^= r[j + 1]; } root = mul(root, 2); } return r; }
  function rest(data, div) { const r = div.map(() => 0); data.forEach(b => { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); }); return r; }
  const bit = (x, i) => ((x >>> i) & 1) === 1;
  const MASK = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
  // 読みにくさの点数。同じ色の続き、2×2のかたまり、目印と紛らわしい並び、黒の割合
  function score(m) {
    const n = m.length; let s = 0, dark = 0;
    for (let a = 0; a < n; a++) for (const get of [i => m[a][i], i => m[i][a]]) { let run = 0, was = null, line = ''; for (let i = 0; i < n; i++) { const c = get(i); line += c ? 1 : 0; if (c === was) { run++; if (run === 5) s += 3; else if (run > 5) s++; } else { was = c; run = 1; } } for (const p of ['10111010000', '00001011101']) for (let i = line.indexOf(p); i >= 0; i = line.indexOf(p, i + 1)) s += 40; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (m[y][x]) dark++; if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) s += 3; }
    return s + Math.floor(Math.abs(dark * 20 / (n * n) - 10)) * 10;
  }
  window.makeQR = text => {
    const data = [...new TextEncoder().encode(text)]; let v = 1; while (v <= 40 && 4 + (v < 10 ? 8 : 16) + data.length * 8 > room(v) * 8) v++; if (v > 40) return null;
    const bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >>> i) & 1); }; put(4, 4); put(data.length, v < 10 ? 8 : 16); data.forEach(b => put(b, 8));
    const cap = room(v) * 8; put(0, Math.min(4, cap - bits.length)); while (bits.length % 8) bits.push(0); for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) put(p, 8);
    const words = []; for (let i = 0; i < bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    // 誤り訂正の符号を付けて、かたまりごとに交互に並べる
    const nb = NUM[v], ec = PER[v], all = Math.floor(raw(v) / 8), short = nb - all % nb, len = Math.floor(all / nb), div = divisor(ec), blocks = []; let k = 0;
    for (let i = 0; i < nb; i++) { const d = words.slice(k, k + len - ec + (i < short ? 0 : 1)); k += d.length; blocks.push({ d, e: rest(d, div) }); }
    const out = []; for (let i = 0; i <= len - ec; i++) blocks.forEach(b => { if (i < b.d.length) out.push(b.d[i]); }); for (let i = 0; i < ec; i++) blocks.forEach(b => out.push(b.e[i]));
    const n = v * 4 + 17, m = Array.from({ length: n }, () => new Array(n).fill(false)), fix = Array.from({ length: n }, () => new Array(n).fill(false)), set = (x, y, c) => { m[y][x] = c; fix[y][x] = true; };
    for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    [[3, 3], [n - 4, 3], [3, n - 4]].forEach(([cx, cy]) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const r = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy; if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, r !== 2 && r !== 4); } });
    const pos = []; if (v > 1) { const c = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (c * 2 - 2)) * 2; for (let p = n - 7; pos.length < c - 1; p -= step) pos.unshift(p); pos.unshift(6); }
    pos.forEach((x, i) => pos.forEach((y, j) => { if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
    const format = mask => { const d = 1 << 3 | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = (d << 10 | r) ^ 0x5412; for (let i = 0; i <= 5; i++) set(8, i, bit(b, i)); set(8, 7, bit(b, 6)); set(8, 8, bit(b, 7)); set(7, 8, bit(b, 8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(b, i)); for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(b, i)); for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(b, i)); set(8, n - 8, true); };
    format(0);
    if (v > 6) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = v << 12 | r; for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, c = Math.floor(i / 3); set(a, c, bit(b, i)); set(c, a, bit(b, i)); } }
    let i = 0; for (let right = n - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) { const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - vert : vert; if (!fix[y][x] && i < out.length * 8) { m[y][x] = bit(out[i >>> 3], 7 - (i & 7)); i++; } } }
    const flip = k => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fix[y][x] && MASK[k](x, y) === 0) m[y][x] = !m[y][x]; };
    let best = 0, low = Infinity; for (let k = 0; k < 8; k++) { flip(k); format(k); const s = score(m); if (s < low) { low = s; best = k; } flip(k); } flip(best); format(best);
    return m;
  };
})();