// 辦公室畫面：用 canvas 畫背景、角色和前景；名牌和對話框用 HTML，才能點。
import { W, H, NODES, FOREGROUND, BOARDS, DOORS, depthOf, MEETING_SEATS, OWN_SEATS, DESKS, SEATED } from './map.js';
import { STATUS, hash } from './status.js';
import { drawAquarium } from './aquarium.js';
import { walk } from './walk.js';
import { createDoors, splitWall } from './doors.js';

const SCALE = 0.58, CELL = 256, AX = 128, AY = 224, BACK_CUT = 190, SPEED = 95, STEP_MS = 140;
// 每張角色圖 4 欄 3 列：站、走 1～4、（只有 Claude：坐姿背面）、咖啡、舉手；第 3 列是坐姿
const FRAME = { stand: 0, walk: 1, sitBack: 5, coffee: 6, raise: 7, sit: 8, type: 9, sitRaise: 11 };
const SHEETS = ['claude', 'chatgpt', 'gemini', 'angus', 'worker-1', 'worker-2'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rand = (a, b) => a + Math.random() * (b - a);

const loadImage = (src) => new Promise((ok, no) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => no(new Error(`圖片載入失敗：${src}`));
  i.src = src;
});

export async function createScene({ canvas, overlay, onPerson }) {
  const ctx = canvas.getContext('2d');
  const [bg, ...images] = await Promise.all([loadImage('assets/office_background.webp'), ...SHEETS.map((n) => loadImage(`assets/sprites/${n}.webp`))]);
  const sheets = Object.fromEntries(SHEETS.map((n, i) => [n, images[i]]));
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const layers = FOREGROUND.map((f) => ({ y: f.y, ...cutOut(bg, f) }));
  const doors = createDoors(bg);
  for (const d of DOORS) { const l = layers.find((x) => x.y === d.wall); if (l) Object.assign(l, splitWall(l, d), { door: doors.of(d.id) }); }
  const inWashroom = (a) => a.y < 340 && a.x > 940 && a.x < 1020;
  const actors = new Map();
  const deskOf = new Map(); // 人 → 座位，在場期間不換位子
  let firstLoad = true;

  function createActor(p, node) {
    const el = document.createElement('div');
    el.className = 'actor';
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.hidden = true;
    const hit = document.createElement('button');
    hit.className = 'hit';
    hit.type = 'button';
    hit.addEventListener('click', () => onPerson(p.id));
    const name = document.createElement('span');
    name.className = 'name';
    el.append(bubble, hit, name);
    overlay.append(el);
    const a = { id: p.id, el, bubble, hit, name, node, x: NODES[node][0], y: NODES[node][1], path: [], flip: false, pose: 'stand', hidden: false, until: 0, arrive: null, goal: null, home: null, leaving: false, t: Math.random() * 1000 };
    actors.set(p.id, a);
    return a;
  }

  function goTo(a, node, onArrive) {
    // 走到一半改目的地：在走道上就直接重新找路；正在過門或進座位時，先走完這一小段
    const [now] = a.path;
    a.path = !now ? walk(a.node, node) : now.hall ? walk([a.x, a.y], node) : [now, ...walk(now.node, node)];
    a.goal = node;
    a.hidden = false;
    a.pose = 'stand';
    a.until = Infinity;
    a.arrive = onArrive;
    if (still.matches) {
      [a.x, a.y] = NODES[node]; a.node = node; a.path = [];
    }
    if (!a.path.length) { a.node = node; a.arrive = null; onArrive(); }
  }

  // 回到座位。開會和等 Angus 處理時會留在位子上，其他時候坐一陣子就去休息
  function goHome(a) {
    goTo(a, a.home, () => {
      a.flip = false;
      a.pose = a.mode === 'waiting' ? 'raise' : 'stand';
      a.until = a.mode === 'waiting' || a.place === 'meeting' || still.matches ? Infinity : performance.now() + rand(40, 90) * 1000;
    });
  }

  function visit(a, node, pose, min, max, hide = false) {
    goTo(a, node, () => { a.pose = pose; a.hidden = hide; a.until = performance.now() + rand(min, max) * 1000; });
  }

  // 在座位、咖啡吧、洗手間之間走動；常駐的 AI 也會去 Angus 的辦公室
  function next(a, now) {
    if (a.node !== a.home) return goHome(a);
    if (still.matches) { a.until = Infinity; return; }
    const free = (n) => ![...actors.values()].some((b) => b !== a && b.goal === n);
    const trips = [], coffee = ['CF1', 'CF2'].filter(free);
    if (coffee.length) trips.push(() => visit(a, pick(coffee), 'coffee', 7, 13));
    if (free('WCI')) trips.push(() => visit(a, 'WCI', 'stand', 5, 9, true));
    if (a.id in OWN_SEATS && a.id !== 'angus' && actors.get('angus')?.place === 'seat' && free('V')) trips.push(() => visit(a, 'V', 'stand', 6, 12));
    if (trips.length) pick(trips)();
    else a.until = now + 15000; // 都有人，等一下再去
  }

  // 依目前名單更新人物。回傳沒有空桌可坐的人
  function setPeople(people) {
    const here = new Set(people.map((p) => p.id)), overflow = [];
    for (const p of people) if (p.place !== 'desk') deskOf.delete(p.id);
    for (const id of deskOf.keys()) if (!here.has(id)) deskOf.delete(id);
    for (const p of people) {
      let home = null;
      if (p.place === 'meeting') home = MEETING_SEATS[p.id];
      else if (p.place === 'seat') home = OWN_SEATS[p.id];
      else if (p.place === 'desk') {
        if (!deskOf.has(p.id)) {
          const used = new Set(deskOf.values()), start = hash(p.id) % DESKS.length;
          const spot = DESKS.map((_, i) => DESKS[(start + i) % DESKS.length]).find((d) => !used.has(d));
          if (spot) deskOf.set(p.id, spot);
        }
        home = deskOf.get(p.id) || null;
        if (!home) overflow.push(p);
      }
      if (!home) { actors.get(p.id)?.el.remove(); actors.delete(p.id); continue; }
      // 剛打開網頁時直接就定位；之後新來的人從門口走進來
      const a = actors.get(p.id) || createActor(p, firstLoad || still.matches ? home : 'EX');
      a.sheet = sheets[p.look];
      a.mode = p.mode;
      a.place = p.place;
      a.leaving = false;
      const key = `${p.place}|${home}|${p.mode === 'waiting'}`;
      if (a.key !== key) {
        a.key = key;
        a.home = home;
        goHome(a);
      }
      drawLabels(a, p);
    }
    for (const a of actors.values()) {
      if (here.has(a.id) || a.leaving) continue;
      a.leaving = true; // 收工：走出大門再消失
      a.key = a.home = null;
      a.mode = 'idle';
      a.bubble.hidden = true;
      goTo(a, 'EX', () => { a.el.remove(); actors.delete(a.id); });
    }
    firstLoad = false;
    return overflow;
  }

  function drawLabels(a, p) {
    a.el.style.setProperty('--c', p.color);
    a.hit.setAttribute('aria-label', `${p.project ? `${p.project}，` : ''}${p.name} 的狀態`);
    a.name.replaceChildren();
    if (p.project) { const b = document.createElement('b'); b.textContent = p.project; a.name.append(b); }
    a.name.append(p.name);

    a.bubble.replaceChildren();
    a.bubble.className = `bubble ${p.mode}`;
    a.el.classList.toggle('needs', p.mode === 'waiting');
    a.bubble.hidden = p.mode === 'idle';
    if (p.mode === 'idle') return;
    if (p.mode === 'meeting') { a.bubble.append(dots()); return; }
    if (p.mode === 'working') { a.bubble.append(dots(), ` ${p.task?.status === 'checking' ? '審查中' : '工作中'}`); return; }
    // 點對話框和點人物一樣，在網頁裡打開回報和回覆
    const open = document.createElement('button');
    open.type = 'button';
    open.addEventListener('click', () => onPerson(p.id));
    const head = document.createElement('b');
    head.textContent = STATUS[p.task.status].text + (p.count > 1 ? `（${p.count} 件）` : '');
    const title = document.createElement('span');
    title.textContent = p.task.title;
    open.append(head, title);
    a.bubble.append(open);
  }

  function dots() {
    const d = document.createElement('i');
    d.className = 'dots';
    d.append(...[0, 1, 2].map(() => document.createElement('u')));
    return d;
  }

  function update(a, dt, now) {
    a.t += dt * 1000;
    a.wait = false;
    if (a.path.length) {
      // 快走到門口就開門；門還沒開好時先停在門前
      const [to, then] = a.path, door = to.door && doors.of(to.door), soon = door || (then?.door && doors.of(then.door));
      if (door || (soon && Math.hypot(to.x - a.x, to.y - a.y) < 55)) soon.want = true;
      if (door && door.open < 0.85 && !a.passing) { a.wait = true; return; }
      a.passing = !!door;
      const { x: tx, y: ty } = to;
      const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy), step = SPEED * dt;
      if (Math.abs(dx) > 4) a.flip = dx > 0;
      if (d <= step) {
        a.x = tx; a.y = ty; a.path.shift(); a.passing = false; if (to.node) a.node = to.node;
        if (!a.path.length) { const f = a.arrive; a.arrive = null; f?.(); }
      } else { a.x += dx / d * step; a.y += dy / d * step; }
    } else if (!a.leaving && now >= a.until) next(a, now);
  }

  function drawActor(a) {
    const walking = a.path.length > 0 && !a.wait;
    const seated = !a.path.length && SEATED.has(a.node);
    let frame = walking ? FRAME.walk + Math.floor(a.t / STEP_MS) % 4 : FRAME[a.wait ? 'stand' : a.pose], flip = a.flip, h = CELL;
    if (seated) {
      frame = a.node === 'S4' ? FRAME.sitBack : a.mode === 'waiting' ? FRAME.sitRaise
        : a.mode === 'working' ? FRAME.type + (still.matches ? 0 : Math.floor(a.t / 260) % 2) : FRAME.sit;
      if (a.node === 'S4') h = BACK_CUT; // 背面坐姿：小腿在桌子底下，不畫
      flip = a.id === 'angus' && a.node !== 'BOSS'; // 坐姿圖：Angus 朝左下，其他人朝右下
    }
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, (1070 - a.y) / 70)); // 走出大門時淡出
    ctx.translate(a.x, a.y);
    ctx.scale(flip ? -SCALE : SCALE, SCALE);
    ctx.drawImage(a.sheet, frame % 4 * CELL, Math.floor(frame / 4) * CELL, CELL, h, -AX, -AY, CELL, h);
    ctx.restore();
  }

  function drawBoard({ title, x, y, w, h, base }) {
    const wood = (px, py, pw, ph) => { ctx.fillStyle = '#d0a271'; ctx.strokeStyle = '#2b2320'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 3); ctx.fill(); ctx.stroke(); };
    ctx.save();
    ctx.fillStyle = 'rgba(120, 70, 45, .16)';
    ctx.beginPath(); ctx.ellipse(x + w / 2, base - 2, w / 2, 6, 0, 0, 7); ctx.fill();
    for (const lx of [x + 16, x + w - 22]) {
      wood(lx, y + h, 6, base - y - h - 5);
      wood(lx - 9, base - 8, 24, 5);
      ctx.fillStyle = '#2b2320';
      for (const cx of [lx - 6, lx + 12]) { ctx.beginPath(); ctx.arc(cx, base, 3, 0, 7); ctx.fill(); }
    }
    wood(x - 5, y - 5, w + 10, h + 10);
    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(x, y, w, h);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);
    wood(x + w / 2 - 20, y + h + 2, 40, 5);
    // 板上只畫標題和示意的字，點開才看完整內容
    ctx.fillStyle = '#3d352f';
    ctx.textBaseline = 'middle';
    ctx.font = '800 15px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif';
    ctx.fillText(title, x + 9, y + 14);
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#a89a8d';
    [112, 88, 104, 70].forEach((len, i) => { ctx.beginPath(); ctx.moveTo(x + 11, y + 28 + i * 9.5); ctx.lineTo(x + 11 + len, y + 28 + i * 9.5); ctx.stroke(); });
    ctx.restore();
  }

  function render() {
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ctx.drawImage(bg, 0, 0, W, H);
    drawAquarium(ctx, still.matches ? 0 : performance.now());
    doors.under(ctx);
    const all = [...actors.values()], seen = all.filter((a) => !a.hidden && !inWashroom(a));
    const items = [...BOARDS.map((b) => ({ y: b.base, draw: () => drawBoard(b) })), ...layers.flatMap((l) => (l.door ? [l.wall, ...(l.door.open ? [] : [l.shut])] : [l.img]).map((img) => ({ y: l.y, draw: () => ctx.drawImage(img, l.x, l.top) }))), ...doors.items(ctx, () => all.filter(inWashroom).forEach(drawActor)), ...seen.map((a) => ({ y: a.node === 'S4' && !a.path.length ? 436 : depthOf(a.x, a.y), draw: () => drawActor(a) }))];
    items.sort((p, q) => p.y - q.y).forEach((i) => i.draw());
    for (const a of actors.values()) {
      a.el.style.left = `${a.x / W * 100}%`;
      a.el.style.top = `${a.y / H * 100}%`;
      a.el.style.zIndex = Math.round(a.y) + (a.mode === 'waiting' ? 2000 : 0);
      a.el.classList.toggle('away', a.hidden || inWashroom(a));
      a.el.classList.toggle('seated', !a.path.length && SEATED.has(a.node));
      a.el.classList.toggle('at-desk', !a.path.length && /^D\d$/.test(a.node));
      a.el.classList.toggle('on-break', !!a.home && (a.path.length > 0 || a.node !== a.home));
    }
  }

  function resize() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.min(W, Math.round(r.width * dpr));
    canvas.height = Math.round(canvas.width * H / W);
    ctx.imageSmoothingQuality = 'high';
    overlay.style.setProperty('--u', `${r.width / W}px`);
  }
  new ResizeObserver(() => { resize(); render(); }).observe(canvas);
  resize();

  let last = performance.now();
  requestAnimationFrame(function tick(now) {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    for (const a of [...actors.values()]) update(a, dt, now);
    doors.tick(dt);
    render();
    requestAnimationFrame(tick);
  });

  return {
    setPeople,
    xOf: (id) => (actors.has(id) ? actors.get(id).x / W : 0.5),
  };
}

// 依多邊形和線條，從背景切出要蓋在角色前面的部分
function cutOut(bg, { polys = [], lines = [] }) {
  const xs = [...polys.flat().map((p) => p[0]), ...lines.flatMap((l) => [l[1], l[3]])];
  const ys = [...polys.flat().map((p) => p[1]), ...lines.flatMap((l) => [l[2], l[4]])];
  const x = Math.floor(Math.min(...xs)) - 8, top = Math.floor(Math.min(...ys)) - 8;
  const img = document.createElement('canvas');
  img.width = Math.ceil(Math.max(...xs)) + 8 - x;
  img.height = Math.ceil(Math.max(...ys)) + 8 - top;
  const g = img.getContext('2d');
  g.translate(-x, -top);
  for (const p of polys) { g.beginPath(); p.forEach(([a, b]) => g.lineTo(a, b)); g.closePath(); g.fill(); }
  for (const [w, x1, y1, x2, y2] of lines) { g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
  g.globalCompositeOperation = 'source-in';
  g.drawImage(bg, 0, 0, W, H);
  return { img, x, top };
}
