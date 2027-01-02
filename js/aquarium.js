// 會動的立體魚缸。用程式畫：前面大、後面小，從斜上方看得到水面和砂地的深度。座標以 1920×1080 背景為準。
const INK = '#2b2320', L = 675, R = 879, FLOOR = 327;
const TOP = 190, BOTTOM = 284, INSET = 19, RISE = 21; // 前玻璃的上下緣；後玻璃往內縮、往上移
const lerp = (a, b, t) => a + (b - a) * t;
// 缸內位置 → 畫面：x、y 是 0～1（左右、上下），z 是 0（最前）～1（最後）
const at = (x, y, z) => [lerp(lerp(L, L + INSET, z), lerp(R, R - INSET, z), x), lerp(lerp(TOP, TOP - RISE, z), lerp(BOTTOM, BOTTOM - RISE, z), y)];
const SURFACE = 0.11, SAND = 0.93;

const FISH = [
  { c: ['#ffb066', '#ea7430', '#b94d1c'], s: '#fff6e8', r: 11, y: 0.44, v: 0.42, p: 0, w: 0.36 },
  { c: ['#7db9f0', '#3f7fc6', '#274f8c'], s: '#f6d351', r: 12.5, y: 0.66, v: 0.33, p: 2.4, w: 0.34 },
  { c: ['#ffe48a', '#f0bd33', '#b98512'], s: '#fffbe0', r: 9, y: 0.3, v: 0.52, p: 4.2, w: 0.3 },
  { c: ['#ff9d93', '#dc5a55', '#9d3434'], s: '#ffe0d8', r: 8, y: 0.79, v: 0.56, p: 1.2, w: 0.32 },
  ...[0, 1, 2, 3].map((i) => ({ c: ['#a5ecec', '#45b5bb', '#257f8c'], s: '#f0596e', r: 5, y: 0.36 + (i % 2) * 0.08, v: 0.46, p: 5.6 - i * 0.17, w: 0.37 })),
];
// 水草：左右、前後、高度、顏色（暗、亮）
const WEEDS = [[0.1, 0.85, 0.6, 0], [0.17, 0.9, 0.44, 1], [0.38, 0.9, 0.38, 1], [0.62, 0.92, 0.5, 0], [0.8, 0.9, 0.66, 1], [0.88, 0.8, 0.52, 0], [0.06, 0.25, 0.5, 1], [0.12, 0.12, 0.34, 0], [0.93, 0.2, 0.56, 0], [0.87, 0.08, 0.32, 1]];
const GREEN = [['#3f6b35', '#6f9c4e'], ['#587f35', '#93bd5c']];
const ROCKS = [[0.3, 0.5, 11], [0.37, 0.35, 7], [0.7, 0.55, 10], [0.64, 0.38, 6]];
const BUBBLES = [[0.27, 0.6, 0.1, 2.3], [0.29, 0.6, 0.45, 1.6], [0.26, 0.6, 0.8, 1.9], [0.74, 0.7, 0.3, 1.9], [0.75, 0.7, 0.7, 1.4]];

const quad = (c, ...p) => { c.beginPath(); p.forEach(([x, y]) => c.lineTo(x, y)); c.closePath(); };
const shade = (c, a, b, ...stops) => { const g = c.createLinearGradient(...a, ...b); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };

// 不會動的部分只畫一次存起來
let base = null;
const SCALE = 3, OX = L - 14, OY = 158, OW = R - L + 28, OH = FLOOR - OY + 14;
function still() {
  const img = document.createElement('canvas');
  img.width = OW * SCALE; img.height = OH * SCALE;
  const c = img.getContext('2d');
  c.scale(SCALE, SCALE); c.translate(-OX, -OY);
  c.lineJoin = 'round';
  // 地上和牆上的影子
  c.filter = 'blur(4px)'; c.fillStyle = 'rgba(110, 66, 44, .32)';
  c.fillRect(L + 2, FLOOR - 5, R - L + 6, 10); c.fillRect(R - 6, 200, 11, 112);
  c.filter = 'none';
  // 底櫃
  const top = BOTTOM + 8;
  c.fillStyle = shade(c, [L, 0], [R, 0], '#8b9169', '#737956', '#595f43'); c.strokeStyle = INK; c.lineWidth = 2.6;
  c.beginPath(); c.roundRect(L + 3, top, R - L - 6, FLOOR - top, 2); c.fill(); c.stroke();
  const w = (R - L - 18) / 3;
  for (let i = 0; i < 3; i++) {
    const x = L + 9 + i * w;
    c.fillStyle = 'rgba(255, 255, 255, .1)'; c.fillRect(x + 1, top + 5, w - 3, FLOOR - top - 10);
    c.strokeStyle = 'rgba(43, 35, 32, .6)'; c.lineWidth = 1.2; c.strokeRect(x + 1, top + 5, w - 3, FLOOR - top - 10);
    c.strokeStyle = 'rgba(255, 255, 255, .28)'; c.beginPath(); c.moveTo(x + 2.4, FLOOR - 7); c.lineTo(x + 2.4, top + 6.4); c.lineTo(x + w - 4, top + 6.4); c.stroke();
    c.fillStyle = '#d9ad7a'; c.strokeStyle = INK; c.lineWidth = 0.8; c.beginPath(); c.roundRect(i ? x + 5 : x + w - 10, top + 12, 3.5, 9, 1.5); c.fill(); c.stroke();
  }
  c.fillStyle = 'rgba(40, 32, 24, .28)'; c.fillRect(L + 4, top, R - L - 8, 4);
  // 後玻璃、兩側玻璃
  quad(c, at(0, 0, 1), at(1, 0, 1), at(1, 1, 1), at(0, 1, 1)); c.fillStyle = shade(c, [0, TOP - RISE], [0, BOTTOM - RISE], '#a9dde3', '#5fa9bf', '#3f86a3'); c.fill();
  quad(c, at(0, 0, 0), at(0, 0, 1), at(0, 1, 1), at(0, 1, 0)); c.fillStyle = shade(c, [L, 0], [L + INSET, 0], '#9fd5dd', '#4b93ac'); c.fill();
  quad(c, at(1, 0, 0), at(1, 0, 1), at(1, 1, 1), at(1, 1, 0)); c.fillStyle = shade(c, [R, 0], [R - INSET, 0], '#7dbccb', '#397c97'); c.fill();
  // 砂地：前亮後暗，加上砂粒
  quad(c, at(0, SAND, 0), at(1, SAND, 0), at(1, SAND - 0.04, 1), at(0, SAND - 0.04, 1)); c.fillStyle = shade(c, [0, BOTTOM - RISE - 8], [0, BOTTOM - 6], '#b79f78', '#e2c897', '#f6e2b5'); c.fill();
  quad(c, at(0, SAND, 0), at(1, SAND, 0), at(1, 1, 0), at(0, 1, 0)); c.fillStyle = shade(c, [0, BOTTOM - 7], [0, BOTTOM], '#ecd3a1', '#c9a970'); c.fill();
  for (let i = 0; i < 90; i++) { const z = (i * 0.37) % 1, [x, y] = at((i * 0.618) % 1, SAND - 0.03 * z, z); c.fillStyle = i % 3 ? 'rgba(140, 104, 58, .45)' : 'rgba(255, 250, 230, .8)'; c.beginPath(); c.arc(x, y, lerp(0.9, 0.5, z), 0, 7); c.fill(); }
  c.strokeStyle = 'rgba(30, 70, 88, .55)'; c.lineWidth = 1.2;
  for (const x of [0, 1]) { c.beginPath(); c.moveTo(...at(x, 0, 1)); c.lineTo(...at(x, 1, 1)); c.lineTo(...at(x, 1, 0)); c.stroke(); }
  return img;
}

function weed(c, [x, z, h, kind], t) {
  const k = lerp(1, 0.72, z), [bx, by] = at(x, SAND - 0.02 * z, z), H = h * 88 * k;
  const pos = (s) => [bx + Math.sin(t * 1.1 + x * 40 + s * 1.9) * 6 * s * k, by - H * s];
  const [dark, light] = GREEN[kind];
  c.fillStyle = 'rgba(70, 50, 30, .25)'; c.beginPath(); c.ellipse(bx + 2, by, 6 * k, 2 * k, 0, 0, 7); c.fill();
  c.strokeStyle = dark; c.lineWidth = 2 * k;
  c.beginPath(); for (let s = 0; s <= 1.001; s += 0.1) c.lineTo(...pos(s)); c.stroke();
  for (let s = 0.16, i = 0; s <= 1; s += 0.13, i++) for (const side of [-1, 1]) {
    const [px, py] = pos(s), size = (1.15 - s * 0.45) * k;
    c.save(); c.translate(px, py); c.rotate(side * -0.55); c.scale(side * size, size);
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(5, -4.5, 11, -0.5); c.quadraticCurveTo(5, 3, 0, 0);
    c.fillStyle = side < 0 ? light : dark; c.fill();
    c.strokeStyle = 'rgba(30, 48, 24, .6)'; c.lineWidth = 0.6; c.stroke(); c.restore();
  }
}

function rock(c, [x, z, r]) {
  const [px, py] = at(x, SAND - 0.03 * z, z);
  c.fillStyle = 'rgba(80, 56, 34, .35)'; c.beginPath(); c.ellipse(px + 3, py + 1, r * 1.15, r * 0.36, 0, 0, 7); c.fill();
  const g = c.createRadialGradient(px - r * 0.35, py - r * 0.75, r * 0.1, px, py - r * 0.3, r * 1.15);
  g.addColorStop(0, '#e6dccd'); g.addColorStop(0.5, '#a89c8c'); g.addColorStop(1, '#665c52');
  c.fillStyle = g; c.strokeStyle = 'rgba(43, 35, 32, .75)'; c.lineWidth = 1.1;
  c.beginPath(); c.moveTo(px - r, py); c.bezierCurveTo(px - r, py - r * 0.9, px - r * 0.3, py - r * 1.2, px + r * 0.25, py - r); c.bezierCurveTo(px + r * 0.9, py - r * 0.8, px + r * 1.1, py - r * 0.2, px + r, py); c.quadraticCurveTo(px, py + r * 0.35, px - r, py); c.fill(); c.stroke();
}

function fish(c, f, t) {
  const k = t * f.v + f.p, z = 0.5 - Math.cos(k) * 0.34, turn = Math.cos(k); // 繞著缸游：往右時在前面，往左時在後面
  const [x, y] = at(0.5 + Math.sin(k) * f.w, f.y + Math.sin(t * 0.8 + f.p * 3) * 0.03, z);
  const r = f.r * lerp(1.1, 0.68, z), wag = Math.sin(t * 7 + f.p * 5);
  const [gx, gy] = at(0.5 + Math.sin(k) * f.w, SAND - 0.03 * z, z);
  c.fillStyle = 'rgba(70, 50, 30, .16)'; c.beginPath(); c.ellipse(gx, gy, r * 0.8, r * 0.2, 0, 0, 7); c.fill();
  c.save();
  c.translate(x, y);
  c.scale((turn < 0 ? -1 : 1) * Math.max(0.28, Math.min(1, Math.abs(turn) * 1.9)), 1);
  c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = Math.max(0.7, r * 0.1);
  const [light, mid, dark] = f.c;
  c.fillStyle = mid;
  c.beginPath(); c.moveTo(-r * 0.78, 0); c.quadraticCurveTo(-r * 1.3, -r * 0.3, -r * 1.75, r * (-0.72 + wag * 0.16)); c.quadraticCurveTo(-r * 1.4, r * wag * 0.1, -r * 1.7, r * (0.66 + wag * 0.16)); c.quadraticCurveTo(-r * 1.25, r * 0.28, -r * 0.78, 0); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(-r * 0.62, -r * 0.42); c.quadraticCurveTo(-r * 0.15, -r * 1.15, r * 0.42, -r * 0.46); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(-r * 0.3, r * 0.5); c.quadraticCurveTo(-r * 0.4, r * 0.95, -r * 0.62, r * 0.85); c.lineTo(-r * 0.5, r * 0.42); c.fill(); c.stroke();
  const body = () => { c.beginPath(); c.moveTo(r * 1.02, r * 0.02); c.bezierCurveTo(r * 0.75, -r * 0.72, -r * 0.45, -r * 0.8, -r * 0.92, -r * 0.08); c.bezierCurveTo(-r * 0.5, r * 0.78, r * 0.7, r * 0.72, r * 1.02, r * 0.02); };
  const g = c.createRadialGradient(r * 0.15, -r * 0.35, r * 0.05, 0, 0, r * 1.05);
  g.addColorStop(0, light); g.addColorStop(0.5, mid); g.addColorStop(1, dark);
  body(); c.fillStyle = g; c.fill();
  c.save(); body(); c.clip(); c.globalAlpha = 0.9; c.strokeStyle = f.s; c.lineWidth = r * 0.2;
  for (const sx of [0.3, -0.35]) { c.beginPath(); c.moveTo(r * sx, -r); c.quadraticCurveTo(r * (sx + 0.22), 0, r * sx, r); c.stroke(); }
  c.globalAlpha = 0.45; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(r * 0.1, -r * 0.38, r * 0.5, r * 0.1, -0.06, 0, 7); c.fill();
  c.restore();
  body(); c.stroke();
  c.fillStyle = light; c.beginPath(); c.ellipse(-r * 0.05, r * 0.16, r * 0.26, r * 0.13, 0.5 + wag * 0.3, 0, 7); c.fill(); c.lineWidth *= 0.7; c.stroke();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(r * 0.64, -r * 0.12, r * 0.17, 0, 7); c.fill();
  c.fillStyle = INK; c.beginPath(); c.arc(r * 0.68, -r * 0.12, r * 0.11, 0, 7); c.fill();
  c.restore();
}

export function drawAquarium(c, ms) {
  const t = ms / 1000;
  base ??= still();
  c.save();
  c.lineJoin = c.lineCap = 'round';
  c.drawImage(base, OX, OY, OW, OH);

  // 缸內東西依前後順序畫，越後面越被水色蓋淡
  const things = [...WEEDS.map((w) => [w[1], () => weed(c, w, t)]), ...ROCKS.map((r) => [r[1], () => rock(c, r)]), ...FISH.map((f) => [0.5 - Math.cos(t * f.v + f.p) * 0.34, () => fish(c, f, t)])].sort((a, b) => b[0] - a[0]);
  c.save();
  c.beginPath(); c.rect(L, TOP - RISE, R - L, BOTTOM - TOP + RISE); c.clip();
  for (const [z, draw] of things) { c.globalAlpha = 1 - z * 0.32; draw(); }
  c.globalAlpha = 1;
  c.strokeStyle = 'rgba(255, 255, 255, .9)'; c.fillStyle = 'rgba(255, 255, 255, .25)'; c.lineWidth = 0.9;
  for (const [x, z, p, r] of BUBBLES) { const k = (t * 0.2 + p) % 1, [bx, by] = at(x, lerp(SAND - 0.05, SURFACE, k), z); c.beginPath(); c.arc(bx + Math.sin(t * 2 + p * 9) * 2, by, r * (0.7 + k * 0.4), 0, 7); c.fill(); c.stroke(); }
  // 從水面照下來的光
  for (let i = 0; i < 4; i++) {
    const x = 0.14 + i * 0.22 + Math.sin(t * 0.35 + i * 2) * 0.03;
    quad(c, at(x, SURFACE, 0.6), at(x + 0.07, SURFACE, 0.6), at(x + 0.02, SAND, 0.3), at(x - 0.1, SAND, 0.3));
    c.fillStyle = shade(c, [0, TOP - 10], [0, BOTTOM - 14], 'rgba(255, 255, 235, .24)', 'rgba(255, 255, 235, 0)'); c.fill();
  }
  // 水面：看得到上面那一片
  const wave = (x, z) => { const [px, py] = at(x, SURFACE, z); return [px, py + Math.sin(x * 16 + t * 1.7 + z * 3) * 0.9]; };
  c.beginPath(); for (let i = 0; i <= 20; i++) c.lineTo(...wave(i / 20, 0)); for (let i = 20; i >= 0; i--) c.lineTo(...wave(i / 20, 1)); c.closePath();
  c.fillStyle = shade(c, [0, TOP - RISE + 10], [0, TOP + 10], 'rgba(190, 236, 240, .8)', 'rgba(225, 249, 249, .62)'); c.fill();
  c.strokeStyle = 'rgba(255, 255, 255, .85)'; c.lineWidth = 1.3; c.beginPath(); for (let i = 0; i <= 20; i++) c.lineTo(...wave(i / 20, 0)); c.stroke();
  c.lineWidth = 0.9; c.strokeStyle = 'rgba(255, 255, 255, .6)';
  for (let i = 0; i < 6; i++) { const z = 0.2 + (i % 3) * 0.28, x = ((i * 0.19 + t * 0.012) % 0.86) + 0.03; c.beginPath(); for (let j = 0; j <= 4; j++) c.lineTo(...wave(x + j * 0.022, z)); c.stroke(); }
  // 前玻璃反光
  c.fillStyle = shade(c, [0, TOP], [0, BOTTOM], 'rgba(255, 255, 255, .32)', 'rgba(255, 255, 255, .03)');
  for (const [x, w] of [[0.1, 0.07], [0.2, 0.025], [0.84, 0.04]]) { quad(c, at(x + 0.12, 0, 0), at(x + 0.12 + w, 0, 0), at(x + w, 1, 0), at(x, 1, 0)); c.fill(); }
  c.restore();

  // 缸框：後緣細、前緣粗，上面是一圈立體的邊
  const bar = (a, b, w) => { c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = w; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); c.strokeStyle = '#6d625a'; c.lineWidth = w * 0.34; c.beginPath(); c.moveTo(a[0], a[1] - w * 0.1); c.lineTo(b[0], b[1] - w * 0.1); c.stroke(); };
  bar(at(0, 0, 1), at(1, 0, 1), 3.6); bar(at(0, 0, 1), at(0, 0, 0), 4.2); bar(at(1, 0, 1), at(1, 0, 0), 4.2);
  bar(at(0, 0, 0), at(0, 1, 0), 4); bar(at(1, 0, 0), at(1, 1, 0), 4); bar(at(0, 0, 0), at(1, 0, 0), 5.4);
  // 木頭底座
  c.fillStyle = shade(c, [0, BOTTOM - 1], [0, BOTTOM + 9], '#f0cb9d', '#d3a06c', '#a87546'); c.strokeStyle = INK; c.lineWidth = 2.2;
  c.beginPath(); c.roundRect(L - 3, BOTTOM - 1, R - L + 6, 10, 2); c.fill(); c.stroke();
  c.restore();
}
