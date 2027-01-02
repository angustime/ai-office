import test from 'node:test';
import assert from 'node:assert/strict';
import { qr } from '../js/qr.js';

// 照標準把格子讀回來：去遮罩、取出資料、檢查糾錯碼
function read(m) {
  const N = 33, fixed = (y, x) => (y < 9 && x < 9) || (y < 9 && x > N - 9) || (y > N - 9 && x < 9) || y === 6 || x === 6 || (Math.abs(y - 26) < 3 && Math.abs(x - 26) < 3);
  let s = '';
  for (let col = N - 1, up = true; col > 0; col -= 2, up = !up) {
    if (col === 6) col--;
    for (let i = 0; i < N; i++) for (const x of [col, col - 1]) { const y = up ? N - 1 - i : i; if (!fixed(y, x)) s += m[y][x] !== ((x + y) % 2 === 0) ? '1' : '0'; }
  }
  const all = s.match(/.{8}/g).slice(0, 100).map((b) => parseInt(b, 2));
  const times = (a, b) => { let r = 0; for (; b; b >>= 1) { if (b & 1) r ^= a; a = a & 128 ? (a << 1) ^ 0x11d : a << 1; } return r; };
  let root = 1;
  for (let i = 0; i < 20; i++) { assert.equal(all.reduce((sum, v) => times(sum, root) ^ v, 0), 0, `糾錯碼 ${i}`); root = times(root, 2); }
  const bits = s.slice(0, 640), len = parseInt(bits.slice(4, 12), 2);
  assert.equal(bits.slice(0, 4), '0100');
  return Buffer.from(Array.from({ length: len }, (_, i) => parseInt(bits.slice(12 + i * 8, 20 + i * 8), 2))).toString();
}

test('QR code 讀回來是同一個網址', () => {
  for (const u of ['https://claude.ai/code', 'https://gemini.google.com/app', `https://claude.ai/chat/${'a'.repeat(36)}`, 'x'.repeat(78)]) {
    const m = qr(u);
    assert.ok(m.flat().every((v) => typeof v === 'boolean'));
    assert.equal(read(m), u);
    // 兩份格式資訊（容錯 L、遮罩 0）要一樣
    const a = [0, 1, 2, 3, 4, 5, 7, 8].map((x) => m[8][x]).concat([7, 5, 4, 3, 2, 1, 0].map((y) => m[y][8]));
    const b = [32, 31, 30, 29, 28, 27, 26].map((y) => m[y][8]).concat([25, 26, 27, 28, 29, 30, 31, 32].map((x) => m[8][x]));
    for (const f of [a, b]) assert.equal(f.map(Number).join(''), '111011111000100');
  }
  assert.equal(qr('x'.repeat(79)), null);
});
