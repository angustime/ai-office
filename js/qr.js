// 產生 QR code（固定版本 4、容錯 L、遮罩 0，最多 78 個字元，夠放網址）。回傳 33×33 的黑白格，太長時回傳 null。
const N = 33, DATA = 80, EC = 20;
const EXP = [1], LOG = [];
for (let i = 1; i < 255; i++) EXP[i] = EXP[i - 1] * 2 ^ (EXP[i - 1] > 127 ? 0x11d : 0);
EXP.forEach((v, i) => { LOG[v] = i; });
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function errorCodes(data) {
  let gen = [1];
  for (let i = 0; i < EC; i++) gen = [...gen, 0].map((v, k) => v ^ mul(gen[k - 1] || 0, EXP[i]));
  const rest = [...data, ...Array(EC).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = rest[i]; gen.forEach((g, k) => { rest[i + k] ^= mul(g, f); }); }
  return rest.slice(data.length);
}

export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)];
  if (bytes.length > DATA - 2) return null;
  const bits = [4, 4, bytes.length, 8, ...bytes.flatMap((b) => [b, 8])];
  let s = '';
  for (let i = 0; i < bits.length; i += 2) s += bits[i].toString(2).padStart(bits[i + 1], '0');
  s += '0000';
  const data = s.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let pad = 0xec; data.length < DATA; pad ^= 0xec ^ 0x11) data.push(pad);
  const stream = [...data, ...errorCodes(data)].map((b) => b.toString(2).padStart(8, '0')).join('');

  const m = Array.from({ length: N }, () => Array(N).fill(null));
  const ring = (cy, cx, r, dark) => {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (m[cy + y]?.[cx + x] !== undefined) m[cy + y][cx + x] = dark(Math.max(Math.abs(x), Math.abs(y)));
  };
  for (const [y, x] of [[3, 3], [3, N - 4], [N - 4, 3]]) ring(y, x, 4, (d) => d !== 2 && d !== 4);
  ring(26, 26, 2, (d) => d !== 1);
  for (let i = 8; i < N - 8; i++) m[6][i] = m[i][6] = i % 2 === 0;
  const format = '111011111000100'; // 容錯 L、遮罩 0
  for (let i = 0; i < 15; i++) {
    const on = format[i] === '1';
    m[8][i < 6 ? i : i < 8 ? i + 1 : N - 15 + i] = on;
    m[i < 7 ? N - 1 - i : i < 9 ? 15 - i : 14 - i][8] = on;
  }
  m[8][N - 8] = format[7] === '1';
  m[N - 8][8] = true;
  let k = 0;
  for (let right = N - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < N; i++) {
      const y = up ? N - 1 - i : i;
      for (const x of [right, right - 1]) if (m[y][x] === null) m[y][x] = (stream[k++] === '1') !== ((x + y) % 2 === 0);
    }
  }
  return m;
}
