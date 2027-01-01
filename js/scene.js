// 辦公室畫面：用 canvas 畫背景、角色和前景；名牌和對話框用 HTML，才能點。
import { W, H, NODES, FOREGROUND, BOARD, route, MEETING_SEATS, DESKS, SEATED, STROLL_SPOTS } from './map.js';
import { STATUS, mainLink, hash } from './status.js';

const SCALE = 0.58, CELL = 256, AX = 128, AY = 224, SPEED = 95, STEP_MS = 140;
const FRAME = { stand: 0, walk: 1, typing: 5, coffee: 6, raise: 7 };
const SEAT_CUT = 150; // 坐著時只畫到腰部（素材格子內的 y）
const SHEETS = ['claude', 'chatgpt', 'gemini', 'muse', 'codex', 'claude-code'];
const START = { claude: 'M0', chatgpt: 'T0', gemini: 'B1' };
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
  const actors = new Map();
  const deskOf = new Map(); // 人 → 座位，在場期間不換位子
  let boardText = null, firstLoad = true;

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
    // 走到一半改目的地時，先走到原本的下一個點，才不會穿牆
    const from = a.path.length ? a.path[0] : a.node;
    const rest = route(from, node);
    a.path = a.path.length ? [from, ...rest] : rest;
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

  function next(a, now) {
    if (a.home && a.node !== a.home) return goHome(a);
    if (still.matches) { a.until = Infinity; return; }
    const busy = (n) => [...actors.values()].some((b) => b !== a && b.goal === n);
    const free = (list) => list.filter((n) => !busy(n) && n !== a.node);
    const coffee = free(['CF1', 'CF2']), toilet = free(['WC']), r = Math.random();
    if (r < (a.home ? 0.6 : 0.35) && coffee.length) visit(a, pick(coffee), 'coffee', 7, 13);
    else if (r < (a.home ? 1 : 0.5) && toilet.length) visit(a, 'WC', 'stand', 5, 9, true);
    else if (a.home) a.until = now + 15000; // 都有人用，等一下再去
    else visit(a, pick(free(STROLL_SPOTS)), Math.random() < 0.3 ? 'coffee' : 'stand', 4, 9);
  }

  // 依目前名單更新人物。回傳沒有空桌可坐的人
  function setPeople(people) {
    const here = new Set(people.map((p) => p.id)), overflow = [];
    for (const p of people) if (p.place !== 'desk') deskOf.delete(p.id);
    for (const id of deskOf.keys()) if (!here.has(id)) deskOf.delete(id);
    for (const p of people) {
      let home = null;
      if (p.place === 'meeting') home = MEETING_SEATS[p.id];
      else if (p.place === 'office') home = 'BOSS';
      else if (p.place === 'desk') {
        if (!deskOf.has(p.id)) {
          const used = new Set(deskOf.values()), start = hash(p.id) % DESKS.length;
          const spot = DESKS.map((_, i) => DESKS[(start + i) % DESKS.length]).find((d) => !used.has(d));
          if (spot) deskOf.set(p.id, spot);
        }
        home = deskOf.get(p.id) || null;
        if (!home) overflow.push(p);
      }
      const worker = !(p.id in MEETING_SEATS);
      if (worker && !home) { actors.get(p.id)?.el.remove(); actors.delete(p.id); continue; }
      // 剛打開網頁時直接就定位；之後新來的人從門口走進來
      const a = actors.get(p.id) || createActor(p, firstLoad || still.matches ? home || START[p.id] : 'EX');
      a.sheet = sheets[p.look];
      a.mode = p.mode;
      a.place = p.place;
      a.leaving = false;
      const key = `${p.place}|${home}|${p.mode === 'waiting'}`;
      if (a.key !== key) {
        a.key = key;
        a.home = home;
        if (home) goHome(a);
        else if (!a.path.length || a.until === Infinity) { a.path = a.path.slice(0, 1); a.arrive = null; a.hidden = false; a.until = firstLoad ? performance.now() + rand(0, 3000) : 0; a.pose = 'stand'; }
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
    if (p.mode === 'working') { a.bubble.append(dots(), ' 工作中'); return; }
    const href = mainLink(p.task);
    const link = document.createElement(href ? 'a' : 'span');
    if (href) { link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
    const head = document.createElement('b');
    head.textContent = STATUS[p.task.status].text + (p.count > 1 ? `（${p.count} 件）` : '') + (href ? ' ↗' : '');
    const title = document.createElement('span');
    title.textContent = p.task.title;
    link.append(head, title);
    a.bubble.append(link);
  }

  function dots() {
    const d = document.createElement('i');
    d.className = 'dots';
    d.append(...[0, 1, 2].map(() => document.createElement('u')));
    return d;
  }

  function update(a, dt, now) {
    a.t += dt * 1000;
    if (a.path.length) {
      const [tx, ty] = NODES[a.path[0]];
      const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy), step = SPEED * dt;
      if (Math.abs(dx) > 4) a.flip = dx > 0;
      if (d <= step) {
        a.x = tx; a.y = ty; a.node = a.path.shift();
        if (!a.path.length) { const f = a.arrive; a.arrive = null; f?.(); }
      } else { a.x += dx / d * step; a.y += dy / d * step; }
    } else if (!a.leaving && now >= a.until) next(a, now);
  }

  function drawActor(a) {
    if (a.hidden) return;
    const walking = a.path.length > 0;
    const frame = walking ? FRAME.walk + Math.floor(a.t / STEP_MS) % 4 : FRAME[a.pose];
    const seated = !walking && SEATED.has(a.node);
    const h = seated ? SEAT_CUT : CELL;
    const bob = !walking && a.mode === 'working' && !still.matches ? Math.sin(a.t / 160) * 1.2 : 0;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, (1070 - a.y) / 70)); // 走出大門時淡出
    ctx.translate(a.x, a.y + bob);
    ctx.scale(a.flip ? -SCALE : SCALE, SCALE);
    ctx.drawImage(a.sheet, frame % 4 * CELL, Math.floor(frame / 4) * CELL, CELL, h, -AX, -AY, CELL, h);
    ctx.restore();
  }

  function drawBoard() {
    if (!boardText) return;
    const { tl, tr, bl } = BOARD, w = 258, h = 166;
    ctx.save();
    ctx.transform((tr[0] - tl[0]) / w, (tr[1] - tl[1]) / w, (bl[0] - tl[0]) / h, (bl[1] - tl[1]) / h, tl[0], tl[1]);
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    ctx.fillStyle = '#4a4038';
    const font = '"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif';
    boardText.forEach((line, i) => {
      ctx.font = `${i ? 400 : 700} ${i ? 19 : 22}px ${font}`;
      ctx.fillText(line, 14, 34 + i * 27);
    });
    ctx.restore();
  }

  function render() {
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ctx.drawImage(bg, 0, 0, W, H);
    drawBoard();
    const items = [...layers.map((l) => ({ y: l.y, draw: () => ctx.drawImage(l.img, l.x, l.top) })), ...[...actors.values()].map((a) => ({ y: a.y, draw: () => drawActor(a) }))];
    items.sort((p, q) => p.y - q.y).forEach((i) => i.draw());
    for (const a of actors.values()) {
      a.el.style.left = `${a.x / W * 100}%`;
      a.el.style.top = `${a.y / H * 100}%`;
      a.el.style.zIndex = Math.round(a.y) + (a.mode === 'waiting' ? 2000 : 0);
      a.el.classList.toggle('away', a.hidden);
      a.el.classList.toggle('seated', !a.path.length && SEATED.has(a.node));
      a.el.classList.toggle('at-desk', !a.path.length && DESKS.includes(a.node));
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
    render();
    requestAnimationFrame(tick);
  });

  return {
    setPeople,
    setBoard(lines) { boardText = lines; },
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
