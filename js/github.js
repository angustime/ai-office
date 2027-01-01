// 只用 GET 讀取 GitHub。金鑰只存在這台裝置的瀏覽器，只會送到 api.github.com。
import { toTask, trusted, safeUrl, parseNames } from './status.js';

const API = 'https://api.github.com';
const KEY = 'ai-office.token';
const DAYS = 7;

export const getToken = () => localStorage.getItem(KEY) || '';
export const setToken = (t) => localStorage.setItem(KEY, t);
export const clearToken = () => localStorage.removeItem(KEY);

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function get(path, token) {
  let res;
  try {
    res = await fetch(API + path, {
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
    });
  } catch { throw new ApiError(0, '連不上 GitHub，請檢查網路'); }
  if (res.ok) return res.json();
  if (res.status === 401) throw new ApiError(401, '金鑰無效或已過期，請到設定重新貼上');
  if (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')) throw new ApiError(429, 'GitHub 讀取次數用完了，稍後會再試');
  throw new ApiError(res.status, `GitHub 回應錯誤（${res.status}）`);
}

async function getAll(path, token) {
  const all = [];
  for (let page = 1; page <= 5; page++) {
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

export async function loadOffice(token) {
  const repos = (await getAll('/user/repos?affiliation=owner&sort=pushed', token)).filter((r) => !r.archived);
  const since = new Date(Date.now() - DAYS * 86400e3).toISOString();
  const tasks = [], failed = [];
  let board = null, names = {}, fatal = null;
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
          if (!board || raw.updated_at > board.updated) board = { title: raw.title, body: raw.body || '', url: safeUrl(raw.html_url), updated: raw.updated_at };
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
  return { tasks, board, names, failed, repoCount: repos.length };
}

// 沒有金鑰時的示範內容（全部是假的）
export function demoOffice() {
  const now = new Date().toISOString();
  const mk = (n, o) => ({ id: `demo#${n}`, repo: '示範專案', kind: '工作單', isMeeting: false, url: null, chat: null, record: null, updated: now, closed: null, ...o });
  return {
    failed: [], repoCount: 0,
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
