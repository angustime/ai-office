// 會動的魚缸。全部用程式畫，位置由時間算出來。座標以 1920×1080 背景為準。
const X = 674, Y = 176, TW = 206, TH = 104, SURFACE = Y + 13, SAND = Y + TH - 11, FLOOR = 326;
const INK = '#2b2320';
// 顏色、花紋色、大小、高度、游動中心和幅度、速度、起始位置
const FISH = [
  { c: '#f08a3c', s: '#fff6e8', r: 10, y: 222, x: 772, a: 78, v: 0.34, p: 0 },
  { c: '#4f8fd0', s: '#f6d351', r: 11, y: 241, x: 782, a: 74, v: 0.27, p: 2.2 },
  { c: '#f4c94a', s: '#fff3c4', r: 8, y: 206, x: 790, a: 66, v: 0.45, p: 4 },
  { c: '#e06a6a', s: '#ffd9cf', r: 7, y: 254, x: 760, a: 60, v: 0.5, p: 1.1 },
  ...[0, 1, 2].map((i) => ({ c: '#58c2c4', s: '#e9556b', r: 5, y: 213 + (i % 2) * 8, x: 770, a: 76, v: 0.4, p: 5.2 - i * 0.16 })),
];
const WEEDS = [[690, 56, '#5f8f46'], [699, 40, '#7fae55'], [708, 62, '#4f7d42'], [758, 34, '#7fae55'], [818, 46, '#6c9a4b'], [848, 66, '#4f7d42'], [857, 48, '#7fae55'], [866, 58, '#5f8f46']];
const BUBBLES = [[727, 0.1, 2.2], [731, 0.5, 1.6], [724, 0.8, 1.4], [836, 0.3, 1.8], [833, 0.75, 1.4]];

export function drawAquarium(ctx, ms) {
  const t = ms / 1000;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  const box = (x, y, w, h, fill, r = 2, line = 2.6) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = line; ctx.stroke(); };

  // 影子和底櫃
  ctx.fillStyle = 'rgba(120, 70, 45, .2)';
  ctx.beginPath(); ctx.ellipse(X + TW / 2, FLOOR + 1, TW / 2 + 3, 7, 0, 0, 7); ctx.fill();
  box(X + 3, Y + TH + 6, TW - 6, FLOOR - Y - TH - 6, '#747a58');
  ctx.strokeStyle = 'rgba(43, 35, 32, .45)'; ctx.lineWidth = 1.4;
  for (const x of [X + TW / 3, X + TW * 2 / 3]) { ctx.beginPath(); ctx.moveTo(x, Y + TH + 10); ctx.lineTo(x, FLOOR - 3); ctx.stroke(); }
  ctx.fillStyle = '#d0a271';
  for (const x of [X + TW / 3 - 9, X + TW / 3 + 5, X + TW * 2 / 3 + 5]) ctx.fillRect(x, Y + TH + 20, 4, 9);
  box(X - 1, Y + TH, TW + 2, 8, '#e3b98a', 2, 2.2);

  // 水
  const water = ctx.createLinearGradient(0, SURFACE, 0, SAND);
  water.addColorStop(0, '#cdeef0'); water.addColorStop(1, '#7cbccb');
  ctx.fillStyle = '#eaf5f2'; ctx.fillRect(X, Y, TW, TH);
  ctx.save();
  ctx.beginPath(); ctx.rect(X + 2, Y + 2, TW - 4, TH - 3); ctx.clip();
  ctx.fillStyle = water;
  ctx.beginPath(); ctx.moveTo(X, Y + TH);
  for (let x = X; x <= X + TW; x += 6) ctx.lineTo(x, SURFACE + Math.sin(x / 15 + t * 1.6) * 1.1);
  ctx.lineTo(X + TW, Y + TH); ctx.fill();

  // 砂、石頭、水草
  ctx.fillStyle = '#ecd2a2';
  ctx.beginPath(); ctx.moveTo(X, Y + TH); ctx.lineTo(X, SAND + 1); ctx.quadraticCurveTo(X + 60, SAND - 6, X + 112, SAND + 1); ctx.quadraticCurveTo(X + 160, SAND + 5, X + TW, SAND - 3); ctx.lineTo(X + TW, Y + TH); ctx.fill();
  const weed = ([x, h, c]) => {
    const sway = (k) => Math.sin(t * 1.1 + x * 0.3 + k * 1.8) * 5 * k;
    ctx.strokeStyle = c; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(x, SAND + 4);
    for (let k = 0.1; k <= 1.001; k += 0.1) ctx.lineTo(x + sway(k), SAND + 4 - h * k);
    ctx.stroke();
    ctx.fillStyle = c;
    for (let k = 0.25; k <= 1; k += 0.15) for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + sway(k) + s * 4, SAND + 3 - h * k, 4.6, 1.9, s * -0.6, 0, 7); ctx.fill(); }
  };
  WEEDS.slice(0, 5).forEach(weed);
  for (const [x, r, c] of [[738, 9, '#a59a8c'], [750, 6, '#c3b7a6'], [805, 8, '#b3a797']]) { ctx.fillStyle = c; ctx.strokeStyle = 'rgba(43, 35, 32, .55)'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.ellipse(x, SAND + 2, r, r * 0.7, 0, 0, 7); ctx.fill(); ctx.stroke(); }

  for (const f of FISH) fish(ctx, f, t);
  WEEDS.slice(5).forEach(weed);
  ctx.strokeStyle = 'rgba(255, 255, 255, .9)'; ctx.lineWidth = 1;
  for (const [x, p, r] of BUBBLES) {
    const k = (t * 0.22 + p) % 1;
    ctx.beginPath(); ctx.arc(x + Math.sin(t * 2 + p * 9) * 2, SAND - k * (SAND - SURFACE - 3), r, 0, 7); ctx.stroke();
  }
  // 玻璃反光
  ctx.fillStyle = 'rgba(255, 255, 255, .2)';
  for (const [x, w] of [[X + 24, 13], [X + 44, 5]]) { ctx.beginPath(); ctx.moveTo(x + 34, Y); ctx.lineTo(x + 34 + w, Y); ctx.lineTo(x + w, Y + TH); ctx.lineTo(x, Y + TH); ctx.fill(); }
  ctx.restore();

  ctx.beginPath(); ctx.roundRect(X, Y, TW, TH, 3); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
  box(X - 2, Y - 7, TW + 4, 9, '#4a423c', 3, 2.2);
  ctx.restore();
}

function fish(ctx, f, t) {
  const k = t * f.v + f.p, turn = Math.cos(k);
  const wag = Math.sin(t * 7 + f.p * 5) * 0.35;
  ctx.save();
  ctx.translate(f.x + Math.sin(k) * f.a, f.y + Math.sin(t * 0.9 + f.p * 3) * 4);
  ctx.scale(Math.sign(turn || 1) * Math.max(0.15, Math.min(1, Math.abs(turn) * 4)), 1); // 到兩端時轉身
  ctx.fillStyle = f.c; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(0.9, f.r * 0.13);
  const r = f.r;
  ctx.beginPath(); ctx.moveTo(-r * 0.8, 0); ctx.lineTo(-r * 1.7, r * (-0.6 + wag)); ctx.lineTo(-r * 1.45, r * wag * 0.6); ctx.lineTo(-r * 1.7, r * (0.6 + wag)); ctx.closePath(); ctx.fill(); ctx.stroke(); // 尾巴
  ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.45); ctx.quadraticCurveTo(0, -r * 1.1, r * 0.35, -r * 0.45); ctx.fill(); ctx.stroke(); // 背鰭
  ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.6, 0, 0, 7); ctx.fill();
  ctx.save(); ctx.clip(); ctx.fillStyle = f.s; ctx.fillRect(r * 0.12, -r, r * 0.24, r * 2); ctx.fillRect(-r * 0.5, -r, r * 0.2, r * 2); ctx.restore();
  ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.6, 0, 0, 7); ctx.stroke();
  ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(r * 0.62, -r * 0.1, Math.max(0.9, r * 0.12), 0, 7); ctx.fill();
  ctx.restore();
}
