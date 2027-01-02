// 讀取和寫入 GitHub。金鑰只存在這台裝置的瀏覽器，只會送到 api.github.com。
// 只有 Angus 按下送出、新增、儲存時才會寫入。
import { toTask, trusted, safeUrl, parseNames } from './status.js';
import { clean } from './rules.js';

const API = 'https://api.github.com';
const KEY = 'ai-office.token';
const DAYS = 7;

export const getToken = () => localStorage.getItem(KEY) || '';
export const setToken = (t) => localStorage.setItem(KEY, t);
export const clearToken = () => localStorage.removeItem(KEY);

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const get = (path, token) => call('GET', path, token);

async function call(method, path, token, body) {
  let res;
  try {
    res = await fetch(API + path, {
      method, cache: 'no-store', body: body && JSON.stringify(body),
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
    });
  } catch { throw new ApiError(0, '連不上 GitHub，請檢查網路'); }
  if (res.ok) return res.json();
  if (res.status === 401) throw new ApiError(401, '金鑰無效或已過期，請到設定重新貼上');
  if (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')) throw new ApiError(429, 'GitHub 讀取次數用完了，稍後會再試');
  if (method !== 'GET' && (res.status === 403 || res.status === 404)) throw new ApiError(403, '這把金鑰只能讀取，還不能寫入');
  throw new ApiError(res.status, `GitHub 回應錯誤（${res.status}）`);
}

async function getAll(path, token, max = 5) {
  const all = [];
  for (let page = 1; page <= max; page++) {
    const part = await get(`${path}&per_page=100&page=${page}`, token);
    all.push(...part);
    if (part.length < 100) break;
  }
  return all;
}

async function pool(items, size, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}

// prev＋only：只重讀指定的專案，其他沿用上次的資料
export async function loadOffice(token, prev = null, only = []) {
  const repos = prev
    ? prev.repos.filter((r) => only.includes(r.name)).map((r) => ({ name: r.name, full_name: r.full, private: r.isPrivate, open_issues_count: 1 }))
    : (await getAll('/user/repos?affiliation=owner&sort=pushed', token)).filter((r) => !r.archived);
  const since = new Date(Date.now() - DAYS * 86400e3).toISOString();
  const tasks = [], failed = [];
  let board = null, names = { ...prev?.names }, fatal = null;
  await pool(repos, 6, async (repo) => {
    if (fatal) return;
    const base = `/repos/${repo.full_name}/issues`;
    try {
      const open = repo.open_issues_count ? await getAll(`${base}?state=open`, token) : [];
      const closed = await getAll(`${base}?state=closed&since=${since}`, token);
      for (const raw of [...open, ...closed]) {
        if (!trusted(raw, repo)) continue;
        if (repo.private && raw.state === 'open' && raw.labels.some((l) => l.name === '專案簡稱')) {
          names = { ...names, ...parseNames(raw.body) };
          continue;
        }
        if (repo.private && raw.state === 'open' && raw.labels.some((l) => l.name === '白板')) {
          if (!board || raw.updated_at > board.updated) board = { title: raw.title, body: raw.body || '', url: safeUrl(raw.html_url), api: `${base}/${raw.number}`, updated: raw.updated_at };
          continue;
        }
        if (raw.state === 'closed' && raw.closed_at < since) continue;
        const t = toTask(raw, repo);
        if (t) tasks.push(t);
      }
    } catch (e) {
      if (e.status === 401 || e.status === 429 || e.status === 0) fatal = e;
      else failed.push(repo.name);
    }
  });
  if (fatal) throw fatal;
  if (board) names[board.api.split('/')[3].toLowerCase()] ??= '辦公室';
  if (prev) {
    const again = new Set(repos.map((r) => r.name).filter((n) => !failed.includes(n)));
    return { ...prev, tasks: [...prev.tasks.filter((t) => !again.has(t.repo)), ...tasks], board: board || prev.board, names };
  }
  return { tasks, board, names, failed, repos: repos.map((r) => ({ name: r.name, full: r.full_name, isPrivate: r.private })) };
}

// 所有工作單和留言，不限天數。工作日誌翻以前的日期和搜尋時才讀
export async function loadHistory(token, repos) {
  const list = [], failed = [];
  await pool(repos, 4, async (r) => {
    const repo = { name: r.name, full_name: r.full, private: r.isPrivate }, base = `/repos/${r.full}/issues`;
    try {
      const [issues, comments] = await Promise.all([getAll(`${base}?state=all`, token, 30), getAll(`${base}/comments?sort=created&direction=desc`, token, 30)]);
      const of = new Map();
      for (const c of comments) if (trusted(c, repo)) { const n = c.issue_url.split('/').pop(); of.set(n, [{ at: c.created_at, text: c.body || '' }, ...(of.get(n) || [])]); }
      for (const raw of issues) {
        const t = trusted(raw, repo) && toTask(raw, repo);
        if (t) list.push({ task: t, notes: [{ at: raw.created_at, text: raw.body || '' }, ...(of.get(String(raw.number)) || [])], closed: raw.closed_at });
      }
    } catch (e) {
      if (e.status === 401 || e.status === 429 || e.status === 0) throw e;
      failed.push(r.name);
    }
  });
  return { list, failed };
}

const MINE = '**Angus 回覆：**';
const WAITING = ['等你回答', '等你拍板', '等你審核'];

// 一件工作的內容和最近的留言（舊到新）
export async function loadReport(task, token) {
  const raw = await get(task.api, token);
  const page = Math.max(1, Math.ceil(raw.comments / 100));
  const list = raw.comments ? await get(`${task.api}/comments?per_page=100&page=${page}`, token) : [];
  const repo = { private: task.isPrivate };
  return {
    fromWeb: (raw.body || '').startsWith('**Angus 交代：**'),
    talking: raw.state === 'open' && !raw.labels.some((l) => WAITING.includes(l.name)),
    closed: raw.state === 'closed', at: raw.created_at,
    body: (raw.body || '').replace(/^\*\*Angus 交代：\*\*\s*/, ''),
    comments: list.filter((c) => trusted(c, repo)).map((c) => {
      const mine = (c.body || '').startsWith(MINE);
      return { mine, who: /^\*\*([\w ]+) 回報：\*\*/.exec(c.body || '')?.[1] || ((c.body || '').startsWith('**派工：**') ? '派工' : ''), text: mine ? c.body.slice(MINE.length).trim() : (c.body || '').replace(/^\*\*(?:[\w ]+ 回報|派工)：\*\*\s*/, ''), at: c.created_at };
    }),
  };
}

// 送出回覆，並拿掉「等你…」標籤；close 是同時把工作單標成完成；reopen 是重新打開已經結束的
export async function reply(task, text, token, close = false, reopen = false) {
  await call('POST', `${task.api}/comments`, token, { body: `${MINE}\n\n${text}` });
  try {
    const raw = await get(task.api, token), names = raw.labels.map((l) => l.name);
    const change = {};
    if (names.some((n) => WAITING.includes(n))) change.labels = names.filter((n) => !WAITING.includes(n));
    if (close) Object.assign(change, { state: 'closed', state_reason: 'completed' });
    if (reopen && raw.state === 'closed') change.state = 'open';
    if (Object.keys(change).length) await call('PATCH', task.api, token, change);
  } catch (e) { e.sent = true; throw e; } // 回覆已經送到，不能叫人再送一次
}

// 在會議單記下派了哪些工作（不是回覆，不會叫 AI 開工）
export const noteDispatch = (task, lines, token) => call('POST', `${task.api}/comments`, token, { body: `**派工：**\n\n${lines.join('\n')}` });

// 白板：新增（接在最後）或存整份。整份存檔前確認沒有別的裝置先改過
export async function addToBoard(board, text, token) {
  const raw = await get(board.api, token);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => (/^([-*+#>]|\d+\.)\s/.test(l) ? l : `- ${l}`));
  const body = `${(raw.body || '').trimEnd()}\n${lines.join('\n')}`.trim();
  await call('PATCH', board.api, token, { body });
  return body;
}
export async function saveBoard(board, body, token) {
  const raw = await get(board.api, token);
  if ((raw.body || '') !== board.body) throw new ApiError(409, '白板剛剛在別的地方改過。請先複製你改的內容，關掉再重新打開');
  await call('PATCH', board.api, token, { body });
  return body;
}

// 交代新工作：full 是儲存庫全名。開頭的記號讓 scripts/replies.mjs 認得
export const boardRepo = (board) => board.api.split('/').slice(2, 4).join('/');
export async function assign(full, label, text, token) {
  const title = clean(text).split('\n')[0].trim();
  const raw = await call('POST', `/repos/${full}/issues`, token, { title: title.length > 40 ? `${title.slice(0, 40)}…` : title, body: `**Angus 交代：**\n\n${text}`, labels: [label] });
  return toTask(raw, { name: full.split('/')[1], full_name: full, private: raw.repository?.private ?? true });
}

// 沒有金鑰時的示範內容（全部是假的）
export function demoOffice() {
  const now = new Date().toISOString();
  const mk = (n, o) => ({ id: `demo#${n}`, repo: '示範專案', kind: '工作單', isMeeting: false, url: null, chat: null, record: null, updated: now, closed: null, ...o });
  return {
    failed: [], repos: [{ name: '示範專案', full: '', isPrivate: true }],
    board: { title: '注意事項（示範）', body: '- 這裡會顯示你寫的工作規則\n- 備份位置：GitHub、G 槽\n- 每個專案開發都要遵守', url: null, updated: now },
    names: {},
    tasks: [
      mk(1, { title: '首頁要用哪一種配色？', status: 'answer', agent: 'claude-code', repo: '日語' }),
      mk(2, { title: '整理設定頁', status: 'working', agent: 'codex', repo: '記帳' }),
      mk(3, { title: '加上排行榜', status: 'working', agent: 'claude-code', repo: '小遊戲' }),
      mk(4, { title: '畫新的封面圖', status: 'working', agent: 'chatgpt', repo: '小遊戲' }),
      mk(5, { title: '修正手機版按鈕', status: 'done', agent: 'codex', kind: 'PR', repo: '記帳', closed: now }),
    ],
  };
}
