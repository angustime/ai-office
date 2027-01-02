// 走路和避障。走道上自己找最短的路，會走斜線、繞過障礙物；會議室和主管室裡面照固定的點走。
import { NODES, EDGES, DOORS, HALL, OBSTACLES } from './map.js';

const len = ([x1, y1], [x2, y2]) => Math.hypot(x2 - x1, y2 - y1);
// 直線有沒有切進凸多邊形裡面（沿著邊走不算）
function cuts(a, b, poly) {
  let lo = 0, hi = 1;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const side = ([x, y]) => ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / len(p, q) - 0.01; // 多邊形照順時針寫，裡面是正的
    const s = side(a), e = side(b);
    if (s <= 0 && e <= 0) return false;
    if (s < 0) lo = Math.max(lo, s / (s - e));
    else if (e < 0) hi = Math.min(hi, s / (s - e));
  }
  return (hi - lo) * len(a, b) > 0.05;
}
export const clear = (a, b) => !OBSTACLES.some((poly) => cuts(a, b, poly));
const inside = (p) => OBSTACLES.some((poly) => cuts(p, [p[0] + 0.3, p[1]], poly) && cuts(p, [p[0] - 0.3, p[1]], poly));
const CORNERS = OBSTACLES.flat().filter((p) => !inside(p));
const SEEN = CORNERS.map((p, i) => CORNERS.flatMap((q, j) => (i !== j && clear(p, q) ? [[j, len(p, q)]] : [])));

// 走道上兩點之間最短的路，回傳中間要轉彎的點（不含起點，含終點）
function hallPath(from, to) {
  if (clear(from, to)) return { cost: len(from, to), points: [to] };
  const n = CORNERS.length, cost = CORNERS.map((p) => (clear(from, p) ? len(from, p) : Infinity)), prev = Array(n).fill(-1), done = Array(n).fill(false);
  const left = CORNERS.map((p) => (clear(p, to) ? len(p, to) : Infinity));
  for (;;) {
    let i = -1;
    for (let k = 0; k < n; k++) if (!done[k] && cost[k] < Infinity && (i < 0 || cost[k] < cost[i])) i = k;
    if (i < 0) break;
    done[i] = true;
    for (const [j, d] of SEEN[i]) if (cost[i] + d < cost[j]) { cost[j] = cost[i] + d; prev[j] = i; }
  }
  let best = -1;
  for (let k = 0; k < n; k++) if (best < 0 || cost[k] + left[k] < cost[best] + left[best]) best = k;
  if (!(cost[best] + left[best] < Infinity)) return { cost: Infinity, points: [] };
  const points = [to];
  for (let k = best; k >= 0; k = prev[k]) points.unshift(CORNERS[k]);
  return { cost: cost[best] + left[best], points };
}

const GRAPH = Object.fromEntries(Object.keys(NODES).map((n) => [n, []]));
const join = (a, b, cost, points = null) => GRAPH[a].push({ to: b, cost, points });
for (const [a, b] of EDGES) { const d = len(NODES[a], NODES[b]); join(a, b, d); join(b, a, d); }
for (const a of HALL) for (const b of HALL) if (a !== b) { const p = hallPath(NODES[a], NODES[b]); join(a, b, p.cost, p.points); }

const doorOf = (a, b) => DOORS.find(({ edge }) => edge.includes(a) && edge.includes(b))?.id || null;
function best(starts, to) {
  const cost = {}, prev = {}, todo = new Set(Object.keys(NODES));
  for (const s of starts) { cost[s.to] = s.cost; prev[s.to] = s; }
  while (todo.size) {
    let n = null;
    for (const k of todo) if (cost[k] !== undefined && (n === null || cost[k] < cost[n])) n = k;
    if (n === null || n === to) break;
    todo.delete(n);
    for (const e of GRAPH[n]) if (cost[n] + e.cost < (cost[e.to] ?? Infinity) - 0.01) { cost[e.to] = cost[n] + e.cost; prev[e.to] = { ...e, from: n }; }
  }
  if (!(cost[to] < Infinity)) return [];
  const steps = [];
  for (let n = to; n;) {
    const e = prev[n];
    if (e.points) steps.unshift(...e.points.map(([x, y], i) => ({ x, y, hall: true, node: i === e.points.length - 1 ? n : null, door: null })));
    else if (e.from) steps.unshift({ x: NODES[n][0], y: NODES[n][1], hall: false, node: n, door: doorOf(e.from, n) });
    n = e.from;
  }
  return steps;
}

// 從一個地點，或走道上的任何位置 [x, y]，走到另一個地點要經過的點
export function walk(from, to) {
  if (from === to) return [];
  if (Array.isArray(from)) return best(HALL.map((h) => { const p = hallPath(from, NODES[h]); return { to: h, cost: p.cost, points: p.points }; }), to);
  return best([{ to: from, cost: 0 }], to);
}
