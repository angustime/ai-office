// 把 GitHub 的工作單（issue）和 PR 轉成辦公室看得懂的狀態。純計算，不碰畫面，方便測試。
export const AGENTS = [
  { id: 'claude', name: 'Claude', color: '#AD623D', team: 'meeting', chat: 'https://claude.ai/new' },
  { id: 'chatgpt', name: 'ChatGPT', color: '#416A5C', team: 'meeting', chat: 'https://chatgpt.com/' },
  { id: 'gemini', name: 'Gemini', color: '#435E87', team: 'meeting', chat: 'https://gemini.google.com/app' },
  { id: 'muse', name: 'Muse', color: '#765786', team: 'meeting', chat: 'https://www.meta.ai/' },
  { id: 'codex', name: 'Codex', color: '#42464D', team: 'desk', chat: 'https://chatgpt.com/codex' },
  { id: 'claude-code', name: 'Claude Code', color: '#9D4628', team: 'desk', chat: 'https://claude.ai/code' },
];

export const STATUS = {
  answer: { text: '等你回答', rank: 0 },
  decide: { text: '等你拍板', rank: 0 },
  review: { text: '等你審核', rank: 1 },
  working: { text: '工作中', rank: 2 },
  meeting: { text: '討論中', rank: 2 },
  todo: { text: '待開始', rank: 3 },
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
  if (labels.includes('白板')) return null;
  const isMeeting = !isPR && labels.includes('會議');
  let status;
  if (raw.state === 'closed') {
    // 放棄的單子和沒合併就關掉的 PR，不算完成
    if (raw.state_reason === 'not_planned' || raw.state_reason === 'duplicate' || (isPR && !raw.pull_request.merged_at)) return null;
    status = 'done';
  } else if (labels.includes('等你回答')) status = 'answer';
  else if (labels.includes('等你拍板')) status = 'decide';
  else if (labels.includes('等你審核')) status = 'review';
  else if (isMeeting) status = 'meeting';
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
    agent: agentOf(raw) || (isMeeting ? 'claude' : null),
    url: safeUrl(raw.html_url),
    chat: linkAfter(raw.body, '對話'),
    record: linkAfter(raw.body, '會議紀錄'),
    updated: raw.updated_at,
    closed: raw.closed_at || null,
  };
}

// 要按下去打開的頁面：等回答優先開對話，會議優先開紀錄，其他開 GitHub
export function mainLink(t) {
  if (t.status === 'answer') return t.chat || t.record || t.url;
  if (t.isMeeting) return t.record || t.url;
  return t.url;
}

export function sortTasks(tasks) {
  return [...tasks].sort((a, b) => STATUS[a.status].rank - STATUS[b.status].rank || (a.updated < b.updated ? 1 : -1));
}

// 每位角色現在該做什麼
export function agentStates(tasks, now = Date.now()) {
  const sorted = sortTasks(tasks);
  const meetingOn = sorted.some((t) => t.isMeeting && t.status !== 'done');
  const out = {};
  for (const a of AGENTS) {
    const mine = sorted.filter((t) => t.agent === a.id);
    const waiting = mine.filter((t) => NEEDS_ANGUS.has(t.status));
    const working = mine.filter((t) => t.status === 'working');
    const justDone = mine.filter((t) => t.status === 'done' && now - Date.parse(t.closed || t.updated) < 24 * 3600e3);
    const inMeeting = meetingOn && a.team === 'meeting';
    let mode = 'idle', task = null, count = 0;
    if (waiting.length) { mode = 'waiting'; task = waiting[0]; count = waiting.length; }
    else if (working.length) { mode = 'working'; task = working[0]; count = working.length; }
    else if (inMeeting) { mode = 'meeting'; task = sorted.find((t) => t.isMeeting && t.status !== 'done'); count = 1; }
    else if (justDone.length) { mode = 'done'; task = justDone[0]; count = justDone.length; }
    out[a.id] = { mode, task, count, inMeeting, tasks: mine };
  }
  return out;
}
