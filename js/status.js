// 把 GitHub 的工作單（issue）和 PR 轉成辦公室看得懂的狀態。純計算，不碰畫面，方便測試。
export const AGENTS = [
  { id: 'claude', name: 'Claude', color: '#AD623D' },
  { id: 'chatgpt', name: 'ChatGPT', color: '#416A5C' },
  { id: 'gemini', name: 'Gemini', color: '#435E87' },
  { id: 'codex', name: 'Codex', color: '#42464D' },
  { id: 'claude-code', name: 'Claude Code', color: '#9D4628' },
];
const BOSS = { id: 'angus', name: 'Angus', color: '#3D352F' };

// 六位常駐人物用的圖。開會只有前四位；Codex 和 Claude Code 做專案，同時做好幾個專案時會多出同造型的人手
const LOOKS = { angus: 'angus', claude: 'claude', chatgpt: 'chatgpt', gemini: 'gemini', codex: 'worker-1', 'claude-code': 'worker-2' };
export const CODERS = ['codex', 'claude-code'];

export const STATUS = {
  answer: { text: '等你回答', rank: 0 },
  decide: { text: '等你拍板', rank: 0 },
  review: { text: '等你審核', rank: 1 },
  working: { text: '工作中', rank: 2 },
  checking: { text: '審查中', rank: 2 },
  meeting: { text: '討論中', rank: 2 },
  todo: { text: '待開始', rank: 3 },
  off: { text: '已收工', rank: 3 },
  done: { text: '完成', rank: 4 },
};
export const NEEDS_ANGUS = new Set(['answer', 'decide', 'review']);

const LINK_HOSTS = ['github.com', 'claude.ai', 'chatgpt.com', 'gemini.google.com', 'meta.ai', 'docs.google.com', 'drive.google.com'];
const norm = (s) => String(s).trim().toLowerCase().replace(/[\s_]+/g, '-');

// 只接受 https 和名單內的網站，避免單子裡夾帶奇怪的連結
export function safeUrl(raw) {
  try {
    const u = new URL(raw);
    const ok = u.protocol === 'https:' && !u.username && !u.port && LINK_HOSTS.some((h) => u.hostname === h || u.hostname === `www.${h}`);
    return ok ? u.href : null;
  } catch { return null; }
}

// 從內文找「對話：網址」「會議紀錄：網址」這種寫法（也接受 [文字](網址)）
export function linkAfter(body, label) {
  const m = new RegExp(`^[\\s\\-*>]*\\**${label}\\**\\s*[：:]\\s*\\**\\s*(?:\\[[^\\]]*\\]\\()?<?(https://[^\\s)>]+)`, 'm').exec(body || '');
  return m ? safeUrl(m[1]) : null;
}

// 公開儲存庫任何人都能開單，只採信自己人和機器人開的
export function trusted(raw, repo) {
  return repo.private || ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(raw.author_association) || raw.user?.type === 'Bot';
}

export function agentOf(raw) {
  const labels = (raw.labels || []).map((l) => norm(l.name ?? l));
  const hit = AGENTS.find((a) => labels.includes(a.id));
  if (hit) return hit.id;
  if (!raw.pull_request) return null;
  const who = norm(raw.user?.login || ''), body = raw.body || '';
  if (who.includes('codex') || /chatgpt\.com\/codex/i.test(body)) return 'codex';
  if (who.startsWith('claude') || /Generated (with|by) \[?Claude Code/i.test(body)) return 'claude-code';
  return null;
}

export function toTask(raw, repo) {
  const labels = (raw.labels || []).map((l) => String(l.name ?? l).trim());
  const isPR = !!raw.pull_request;
  if (labels.includes('白板') || labels.includes('專案簡稱')) return null;
  const isMeeting = !isPR && labels.includes('會議');
  const reviewing = raw.state !== 'closed' && !isPR && AGENTS.find((a) => labels.includes(`${a.name} 審查中`))?.id;
  let status;
  if (raw.state === 'closed') {
    // 放棄的單子和沒合併就關掉的 PR，不算完成
    if (raw.state_reason === 'not_planned' || raw.state_reason === 'duplicate' || (isPR && !raw.pull_request.merged_at)) return null;
    status = 'done';
  } else if (labels.includes('等你回答')) status = 'answer';
  else if (labels.includes('等你拍板')) status = 'decide';
  else if (labels.includes('等你審核')) status = 'review';
  else if (isMeeting) status = 'meeting';
  else if (labels.includes('收工') && (!isPR || raw.draft)) status = 'off';
  else if (reviewing) status = 'checking'; // 審查時，由審查的人坐在位子上做
  else if (labels.includes('工作中')) status = 'working';
  else if (isPR) status = raw.draft ? 'working' : 'review';
  else status = 'todo';

  return {
    id: `${repo.full_name}#${raw.number}`,
    title: raw.title,
    repo: repo.name,
    kind: isMeeting ? '會議' : isPR ? 'PR' : '工作單',
    isMeeting,
    status,
    off: labels.includes('收工'), // 收工：人先離開，等你處理的事仍留在清單
    agent: (status === 'checking' && reviewing) || agentOf(raw) || (isMeeting ? 'claude' : null),
    api: `/repos/${repo.full_name}/issues/${raw.number}`,
    isPrivate: !!repo.private,
    url: safeUrl(raw.html_url),
    chat: linkAfter(raw.body, '對話'),
    record: linkAfter(raw.body, '會議紀錄'),
    created: raw.created_at || '',
    updated: raw.updated_at,
    closed: raw.closed_at || null,
  };
}

export function sortTasks(tasks) {
  return [...tasks].sort((a, b) => STATUS[a.status].rank - STATUS[b.status].rank || (a.updated < b.updated ? 1 : -1));
}

// 「nihongo_daily：日語」這種對照，一行一個
export function parseNames(body) {
  const names = {};
  for (const line of (body || '').split('\n')) {
    const m = /^[\s\-*]*([\w.-]+)\s*[：:]\s*(.+?)\s*$/.exec(line);
    if (m) names[m[1].toLowerCase()] = m[2];
  }
  return names;
}
export const projectName = (repo, names = {}) => names[repo.toLowerCase()] || repo;

export function hash(text) {
  let h = 7;
  for (const c of text) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return h;
}

const ON_DESK = new Set(['answer', 'decide', 'review', 'working', 'checking']);

// 辦公室裡現在有誰、在哪裡、做什麼
export function officePeople(tasks, names = {}) {
  const sorted = sortTasks(tasks);
  const meeting = sorted.find((t) => t.isMeeting && t.status !== 'done' && !t.off);
  const desk = sorted.filter((t) => !t.isMeeting && !t.off && t.agent && ON_DESK.has(t.status));
  const summary = (list) => {
    const waiting = list.filter((t) => NEEDS_ANGUS.has(t.status));
    return waiting.length ? { mode: 'waiting', task: waiting[0], count: waiting.length } : { mode: 'working', task: list[0], count: list.length };
  };

  const people = [{ ...BOSS, look: LOOKS.angus, place: meeting ? 'meeting' : 'seat', mode: meeting ? 'meeting' : 'idle', task: null, count: sorted.filter((t) => NEEDS_ANGUS.has(t.status)).length, tasks: [] }];

  // 聊天的三位：開會優先，平常坐自己的位子；接到工作（例如 ChatGPT 生圖）時名牌加上專案
  for (const a of AGENTS.filter((x) => !CODERS.includes(x.id))) {
    const mine = desk.filter((t) => t.agent === a.id);
    const inMeeting = sorted.filter((t) => t === meeting && t.agent === a.id && NEEDS_ANGUS.has(t.status));
    let state = { place: 'seat', mode: 'idle', task: null, count: 0 };
    if (meeting) state = { place: 'meeting', ...(inMeeting.length ? summary(inMeeting) : { mode: 'meeting', task: meeting, count: 1 }) };
    else if (mine.length) state = { place: 'seat', project: projectName(mine[0].repo, names), ...summary(mine) };
    people.push({ ...a, look: LOOKS[a.id], ...state, tasks: sorted.filter((t) => t.agent === a.id) });
  }

  // 做專案的兩位：自己坐在位子上做最早開始的專案；同時還有別的專案，就多派人手坐其他桌子
  for (const a of AGENTS.filter((x) => CODERS.includes(x.id))) {
    const groups = new Map();
    for (const t of desk.filter((x) => x.agent === a.id)) groups.set(t.repo, [...(groups.get(t.repo) || []), t]);
    const start = (list) => list.map((t) => t.created || '').sort()[0];
    const [first, ...more] = [...groups.values()].sort((x, y) => (start(x) < start(y) ? -1 : start(x) > start(y) ? 1 : 0));
    const elsewhere = new Set(more.flat());
    const busy = (list) => ({ project: projectName(list[0].repo, names), ...summary(list) });
    people.push({ ...a, look: LOOKS[a.id], place: 'seat', mode: 'idle', task: null, count: 0, ...(first && busy(first)), tasks: sorted.filter((t) => t.agent === a.id && !t.isMeeting && !elsewhere.has(t)) });
    for (const list of more) people.push({ ...a, id: `${list[0].repo}/${a.id}`, look: LOOKS[a.id], place: 'desk', ...busy(list), tasks: list });
  }
  return people;
}
