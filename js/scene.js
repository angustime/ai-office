// 辦公室畫面：用 canvas 畫背景、角色和前景；名牌和對話框用 HTML，才能點。
import { W, H, NODES, FOREGROUND, BOARD, route, MEETING_SEATS, DESKS, SEATED, WAIT_SPOTS, STROLL_SPOTS } from './map.js';
import { AGENTS, STATUS, mainLink } from './status.js';

const SCALE = 0.58, CELL = 256, AX = 128, AY = 224, SPEED = 95, STEP_MS = 140;
const FRAME = { stand: 0, walk: 1, typing: 5, coffee: 6, raise: 7 };
const SEAT_CUT = 150; // 坐著時只畫到腰部（素材格子內的 y）
const START = { claude: 'M0', chatgpt: 'T0', gemini: 'B1', muse: 'CF2', codex: 'MC', 'claude-code': 'MD' };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rand = (a, b) => a + Math.random() * (b - a);

const loadImage = (src) => new Promise((ok, no) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => no(new Error(`圖片載入失敗：${src}`));
  i.src = src;
});

export async function createScene({ canvas, overlay, onAgent }) {
  const ctx = canvas.getContext('2d');
  const [bg, ...sheets] = await Promise.all([loadImage('assets/office_background.webp'), ...AGENTS.map((a) => loadImage(`assets/sprites/${a.id}.webp`))]);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const layers = FOREGROUND.map((f) => ({ y: f.y, ...cutOut(bg, f) }));
  let boardText = null;

  const actors = AGENTS.map((a, i) => {
    const el = document.createElement('div');
    el.className = 'actor';
    el.style.setProperty('--c', a.color);
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.hidden = true;
    const hit = document.createElement('button');
    hit.className = 'hit';
    hit.type = 'button';
    hit.setAttribute('aria-label', `${a.name} 的狀態`);
    hit.addEventListener('click', () => onAgent(a.id));
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = a.name;
    el.append(bubble, hit, name);
    overlay.append(el);
    const node = START[a.id];
    return { ...a, sheet: sheets[i], el, bubble, node, x: NODES[node][0], y: NODES[node][1], path: [], flip: false, pose: 'stand', hidden: false, until: 0, arrive: null, mode: 'idle', goal: null, t: Math.random() * 1000 };
  });

  function goTo(a, node, onArrive) {
    // 走到一半改目的地時，先走到原本的下一個點，才不會穿牆
    const from = a.path.length ? a.path[0] : a.node;
    const rest = route(from, node);
    a.path = a.path.length ? [from, ...rest] : rest;
    a.hidden = false;
    a.pose = 'stand';
    a.until = Infinity;
    a.arrive = onArrive;
    if (still.matches) {
      [a.x, a.y] = NODES[node]; a.node = node; a.path = [];
    }
    if (!a.path.length) { a.node = node; a.arrive = null; onArrive(); }
  }

  // 閒著時：喝咖啡、上廁所、散步、看白板，或回座位休息
  function idle(a, now) {
    const busy = (n) => actors.some((b) => b !== a && b.goal === n);
    const free = (list) => list.filter((n) => !busy(n) && n !== a.node);
    const r = Math.random();
    const coffee = free(['CF1', 'CF2']);
    const go = (node, pose, min, max, extra) => {
      a.goal = node;
      goTo(a, node, () => { a.pose = pose; a.until = performance.now() + rand(min, max) * 1000; extra?.(); });
    };
    if (still.matches) { a.until = now + 60000; a.pose = 'stand'; return; }
    if (r < 0.35 && coffee.length) go(pick(coffee), 'coffee', 7, 13);
    else if (r < 0.5 && !busy('WC')) go('WC', 'stand', 5, 9, () => { a.hidden = true; });
    else if (r < 0.65 && DESKS[a.id]) go(DESKS[a.id], 'stand', 8, 14);
    else go(pick(free(STROLL_SPOTS)), Math.random() < 0.3 ? 'coffee' : 'stand', 4, 9);
  }

  function setStates(states) {
    const spots = [...WAIT_SPOTS];
    for (const a of actors) {
      const s = states[a.id];
      let goal = null, pose = 'stand';
      if (s.inMeeting) { goal = MEETING_SEATS[a.id]; pose = s.mode === 'waiting' ? 'raise' : 'stand'; }
      else if (s.mode === 'waiting') { goal = spots.shift(); pose = 'raise'; }
      else if (s.mode === 'working') { goal = DESKS[a.id] || null; pose = goal ? 'stand' : 'coffee'; }
      const key = `${s.mode}|${goal}|${pose}`;
      if (goal && a.key !== key) {
        a.goal = goal;
        goTo(a, goal, () => { a.pose = pose; a.flip = false; a.until = Infinity; });
      } else if (!goal && a.busy) a.until = 0; // 忙完了，恢復自由活動
      a.key = key;
      a.busy = !!goal;
      a.mode = s.mode;
      drawBubble(a, s);
    }
  }

  function drawBubble(a, s) {
    a.bubble.replaceChildren();
    a.bubble.className = `bubble ${s.mode}`;
    a.bubble.hidden = s.mode === 'idle';
    a.el.classList.toggle('needs', s.mode === 'waiting');
    if (s.mode === 'idle') return;
    if (s.mode === 'meeting') { a.bubble.append(dots()); return; }
    if (s.mode === 'working') { a.bubble.append(dots(), ' 工作中'); return; }
    const href = mainLink(s.task);
    const link = document.createElement(href ? 'a' : 'span');
    if (href) { link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
    const head = document.createElement('b');
    head.textContent = STATUS[s.task.status].text + (s.count > 1 ? `（${s.count} 件）` : '') + (href ? ' ↗' : '');
    const title = document.createElement('span');
    title.textContent = s.task.title;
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
    } else if (!a.busy && now >= a.until) idle(a, now);
  }

  function drawActor(a) {
    if (a.hidden) return;
    const walking = a.path.length > 0;
    const frame = walking ? FRAME.walk + Math.floor(a.t / STEP_MS) % 4 : FRAME[a.pose];
    const seated = !walking && SEATED.has(a.node);
    const h = seated ? SEAT_CUT : CELL;
    const bob = !walking && a.mode === 'working' && !still.matches ? Math.sin(a.t / 160) * 1.2 : 0;
    ctx.save();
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
    const items = [...layers.map((l) => ({ y: l.y, draw: () => ctx.drawImage(l.img, l.x, l.top) })), ...actors.map((a) => ({ y: a.y, draw: () => drawActor(a) }))];
    items.sort((p, q) => p.y - q.y).forEach((i) => i.draw());
    for (const a of actors) {
      a.el.style.left = `${a.x / W * 100}%`;
      a.el.style.top = `${a.y / H * 100}%`;
      a.el.style.zIndex = Math.round(a.y) + (a.mode === 'waiting' ? 2000 : 0);
      a.el.classList.toggle('away', a.hidden);
      a.el.classList.toggle('seated', !a.path.length && SEATED.has(a.node));
      a.el.classList.toggle('at-desk', !a.path.length && a.node === DESKS[a.id]);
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
    for (const a of actors) update(a, dt, now);
    render();
    requestAnimationFrame(tick);
  });

  return {
    setStates,
    setBoard(lines) { boardText = lines; },
    positionOf: (id) => actors.find((a) => a.id === id).x / W,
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
