// 場景座標：全部以 1920×1080 背景圖為準，座標是角色腳底的位置。
export const W = 1920, H = 1080;

export const NODES = {
  // 上方走道（窗邊、洗手間、咖啡吧）
  T0: [720, 390], T1: [777, 390], WC: [985, 378], T2: [1000, 392], CF1: [1120, 390], CF2: [1205, 390], T3: [1228, 392], T4: [1370, 402],
  // 中間走道
  M0: [500, 655], M1: [777, 655], MC: [858, 655], M2: [1000, 655], MD: [1118, 655], M3: [1228, 655], M35: [1272, 690], M4: [1540, 655],
  // 下方走道
  B0: [450, 935], B1: [750, 935], B2: [1012, 935], B3: [1273, 935], B4: [1530, 935],
  // 座位、白板
  DC: [858, 806], DD: [1118, 806], WB: [1540, 850],
  // 主管室門口的等候位置
  P1: [1445, 490], P2: [1560, 600], P3: [1440, 655], P4: [1340, 655], P5: [1100, 655], P6: [920, 655],
  // 會議室
  L1: [390, 700], DO: [200, 630], DI: [236, 535], K1: [165, 470], S1: [232, 433], S2: [287, 404], S3: [349, 376],
  F1: [335, 503], F2: [480, 422], S4: [500, 372],
};

const EDGES = `T0-T1 T1-WC WC-T2 T2-CF1 CF1-CF2 CF2-T3 T3-T4 T4-P1 P1-P2 P2-M4
M0-M1 M1-MC MC-P6 P6-M2 M2-P5 P5-MD MD-M3 M3-M35 M35-P4 P4-P3 P3-M4 B0-B1 B1-B2 B2-B3 B3-B4 T1-M1 T2-M2 T3-M3
M1-B1 M2-B2 M35-B3 M4-WB WB-B4 M0-B0 MC-DC MD-DD
M0-L1 L1-DO DO-DI DI-K1 K1-S1 S1-S2 S2-S3 DI-F1 F1-F2 F2-S4`.split(/\s+/).map((e) => e.split('-'));

const dist = (a, b) => Math.hypot(NODES[a][0] - NODES[b][0], NODES[a][1] - NODES[b][1]);
const GRAPH = {};
for (const [a, b] of EDGES) {
  (GRAPH[a] ??= []).push(b);
  (GRAPH[b] ??= []).push(a);
}

// 最短路徑（節點很少，直接用最簡單的 Dijkstra）
export function route(from, to) {
  const cost = { [from]: 0 }, prev = {}, todo = new Set(Object.keys(NODES));
  while (todo.size) {
    let n = null;
    for (const k of todo) if (cost[k] !== undefined && (n === null || cost[k] < cost[n])) n = k;
    if (n === null || n === to) break;
    todo.delete(n);
    for (const m of GRAPH[n]) {
      const c = cost[n] + dist(n, m);
      if (cost[m] === undefined || c < cost[m]) { cost[m] = c; prev[m] = n; }
    }
  }
  if (cost[to] === undefined) return [];
  const path = [];
  for (let n = to; n !== from; n = prev[n]) path.unshift(n);
  return path;
}

export const MEETING_SEATS = { chatgpt: 'S1', gemini: 'S2', muse: 'S3', claude: 'S4' };
export const DESKS = { codex: 'DC', 'claude-code': 'DD' };
export const SEATED = new Set(['S1', 'S2', 'S3', 'DC', 'DD']);
export const WAIT_SPOTS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'];
export const STROLL_SPOTS = ['T0', 'T4', 'M0', 'B0', 'B1', 'B2', 'B3', 'B4', 'WB', 'L1'];

// 前景：從背景切出來、蓋在角色前面的部分。y 是前後排序用的地面位置。
const desk = (dx) => ({
  y: 870,
  polys: [[[792, 774], [849, 760], [849, 750], [906, 732], [913, 735], [913, 757], [933, 748], [974, 782], [974, 792], [841, 826], [792, 788]].map(([x, y]) => [x + dx, y])],
});
export const FOREGROUND = [
  desk(0), desk(260),
  { y: 434.5, polys: [[[209, 390], [391, 293], [450, 326], [450, 336], [275, 434], [209, 398]]] }, // 會議桌
  { // 會議室玻璃框與矮牆
    y: 610,
    lines: [
      [10, 78, 326, 270, 436], [10, 270, 436, 648, 216], [9, 80, 326, 80, 492], [8, 182, 386, 182, 547], [8, 232, 414, 232, 577],
      [12, 270, 436, 270, 603], [9, 543, 280, 543, 393], [8, 647, 216, 647, 338], [9, 78, 492, 270, 603], [9, 274, 550, 545, 394], [9, 545, 394, 648, 338],
      [9, 224, 493, 224, 522], [9, 240, 498, 240, 527],
    ],
    polys: [[[275, 550], [545, 394], [661, 330], [666, 360], [281, 611], [270, 605]]],
  },
];

export const BOARD = { tl: [1604, 689], tr: [1733, 621], bl: [1604, 772] };
