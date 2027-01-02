// 三扇會動的門：會議室、主管室（玻璃門，往外開）、洗手間（往裡開）。
// 關著時就是背景圖原本的樣子；有人要走過去時才畫打開的門。
import { W, H, DOORS } from './map.js';

const INK = '#1d1816', FRAME = '#5d554f';
const path = (g, poly) => { g.beginPath(); poly.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); };
const sheet = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
// 只留下 poly 範圍內的圖，縮成剛好的大小
function crop(img, poly) {
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), x = Math.floor(Math.min(...xs)), y = Math.floor(Math.min(...ys));
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = Math.ceil(Math.max(...xs)) - x; c.height = Math.ceil(Math.max(...ys)) - y;
  g.translate(-x, -y); path(g, poly); g.clip(); g.drawImage(img, 0, 0, W, H);
  return { c, x, y };
}
// 玻璃門打開後看到的樣子：把原圖的門把和門的下框，用旁邊的地板補起來
function emptied(bg, { hole, handle, sill }) {
  const c = sheet(), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bg, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H), at = (x, y) => (y * W + x) * 4;
  const copy = (x, y, x2, y2) => { for (let i = 0; i < 3; i++) d.data[at(x, y) + i] = d.data[at(x2, y2) + i]; };
  const [hx, hy, hx2, hy2] = handle;
  for (let y = hy; y <= hy2; y++) for (let x = hx; x <= hx2; x++) copy(x, y, hx * 2 - x - 1, y);
  const [x1, y1, x2, y2, thick] = sill;
  for (let x = x1; x <= x2; x++) {
    const top = Math.round(y1 + (y2 - y1) * (x - x1) / (x2 - x1)), half = top + Math.floor(thick / 2);
    for (let y = top; y <= top + thick; y++) copy(x, y, x, y < half ? 2 * top - y - 1 : 2 * (top + thick) - y + 1);
  }
  g.putImageData(d, 0, 0);
  return crop(c, hole);
}

export function createDoors(bg) {
  const doors = DOORS.map((d) => ({ ...d, open: 0, want: false, pic: d.glass ? emptied(bg, d) : crop(bg, d.hole) }));
  const put = (ctx, { c, x, y }) => ctx.drawImage(c, x, y);

  function glass(ctx, d) {
    const t = d.open * 1.36, [x, y] = d.hinge, [ux, uy] = d.along, [vx, vy] = d.out;
    const ex = x + ux * Math.cos(t) + vx * Math.sin(t), ey = y + uy * Math.cos(t) + vy * Math.sin(t), h = d.tall;
    const leaf = [[x, y], [ex, ey], [ex, ey - h], [x, y - h]];
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    path(ctx, leaf); ctx.fillStyle = 'rgba(226, 226, 208, .3)'; ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.stroke();
    ctx.strokeStyle = FRAME; ctx.lineWidth = 2.6; ctx.stroke();
    const px = x + (ex - x) * 0.8, py = y + (ey - y) * 0.8 - h * 0.34;
    ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - 34); ctx.stroke();
    ctx.restore();
  }

  function washroom(ctx, d, drawInside) {
    const [x] = d.hinge, t = d.open * 1.25, [[, top], , [, low], [, base]] = d.hole;
    ctx.save();
    path(ctx, d.hole); ctx.clip();
    ctx.fillStyle = '#d9ccb4'; ctx.fillRect(x - 5, top - 40, 80, 200);
    ctx.fillStyle = '#b39b7d'; ctx.fillRect(x - 5, low - 22, 80, 60);
    ctx.fillStyle = '#8d775d'; ctx.fillRect(x - 5, low - 24, 80, 2.5);
    drawInside();
    // 門板就是原圖的門，往裡轉時變窄
    ctx.transform(Math.cos(t), -0.28 * Math.sin(t), 0, 1, x - x * Math.cos(t), 0.28 * Math.sin(t) * x);
    put(ctx, d.pic);
    ctx.fillStyle = `rgba(20, 22, 12, ${0.28 * d.open})`; ctx.fillRect(x, top - 40, 60, base - top + 40);
    ctx.restore();
  }

  return {
    of: (id) => doors.find((d) => d.id === id),
    tick(dt) { for (const d of doors) { d.open = Math.max(0, Math.min(1, d.open + (d.want ? dt : -dt) / 0.4)); d.want = false; } },
    // 背景畫完後：打開的玻璃門，先補上門後面的樣子
    under(ctx) { for (const d of doors) if (d.glass && d.open) put(ctx, d.pic); },
    items: (ctx, drawInside) => doors.filter((d) => d.open).map((d) => ({ y: d.y, draw: () => (d.glass ? glass(ctx, d) : washroom(ctx, d, drawInside)) })),
  };
}

// 把前景的牆切成兩份：門框以外的部分（永遠在），和關著的門
export function splitWall(layer, door) {
  const part = (mode) => {
    const c = document.createElement('canvas'); c.width = layer.img.width; c.height = layer.img.height;
    const g = c.getContext('2d');
    g.drawImage(layer.img, 0, 0); g.globalCompositeOperation = mode; g.translate(-layer.x, -layer.top); path(g, door.hole); g.fill();
    return c;
  };
  return { wall: part('destination-out'), shut: part('destination-in') };
}
