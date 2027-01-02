// 自動打卡：由 Claude Code 的 hook 在背後呼叫，改到 angustime 的專案檔案時，把工作單標成「工作中」。
// 任何失敗都只寫進記錄檔，不影響開發。安裝方式見 README。
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, rmdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';

export const AUTO_TITLE = '開發中（自動打卡）';
const OWNER = 'angustime', SKIP = new Set(['ai-office-notes']), RECENT = 2 * 60 * 1000;
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 30000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });

// 整句就是在說收工才算，「收工要做什麼？」「先不要收工」不算
export const isOff = (prompt = '') => /^(好了?|ok|今天|那|我們|先|可以|請|，|,|\s)*收工(了|吧|囉|啦|喔)?[\s。！!.~～]*$/i.test(prompt.trim());

export const repoOf = (url = '') => {
  const m = url.trim().match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?$/i);
  return m && m[1].toLowerCase() === OWNER && !SKIP.has(m[2]) ? m[2] : null;
};

// 從要改的檔案或指令找出可能的專案資料夾
export function candidates(input) {
  const t = input.tool_input || {}, file = t.file_path || t.notebook_path;
  if (file) return [dirname(resolve(input.cwd || '.', file))];
  const named = [...String(t.command || '').matchAll(/(?:\/c|c:)[\\/]+projects[\\/]+([\w.-]+)/gi)].map((m) => `C:/projects/${m[1]}`);
  return [...new Set([input.cwd, ...named].filter(Boolean))];
}

export function findRepo(dir, checkRecent) {
  try {
    while (!existsSync(dir) && dirname(dir) !== dir) dir = dirname(dir);
    const git = (...a) => run('git', ['-C', dir, ...a]);
    const root = git('rev-parse', '--show-toplevel').trim();
    const name = git('remote').split(/\s+/).filter(Boolean).map((r) => repoOf(git('remote', 'get-url', r))).find(Boolean);
    if (!name || !checkRecent) return name || null;
    // 執行指令時，要真的有檔案剛被改過才算開工，只是查看不算
    const files = git('-c', 'core.quotepath=off', 'status', '--porcelain', '-z').split('\0').map((l) => l.slice(3)).filter(Boolean);
    return files.some((f) => { try { return Date.now() - statSync(join(root, f)).mtimeMs < RECENT; } catch { return false; } }) ? name : null;
  } catch { return null; }
}

export function punch(repo, state, gh) {
  const R = ['-R', `${OWNER}/${repo}`];
  const list = JSON.parse(gh(['issue', 'list', ...R, '--state', 'open', '--label', 'Claude Code', '--limit', '50', '--json', 'number,title,labels']));
  const has = (i, n) => i.labels.some((l) => l.name === n);
  const own = list.filter((i) => !has(i, '自動開工')); // 派工程式正在做的單不歸這個對話
  const working = own.filter((i) => has(i, '工作中') && !has(i, '收工'));
  if (working.length) { if (working.length === 1) state.issue[repo] = working[0].number; return 'already'; }
  const mine = own.find((i) => i.number === state.issue[repo]) || own.find((i) => i.title === AUTO_TITLE);
  if (mine) {
    const old = ['收工', '等你回答', '等你審核'].filter((n) => has(mine, n));
    gh(['issue', 'edit', String(mine.number), ...R, '--add-label', '工作中', ...(old.length ? ['--remove-label', old.join(',')] : [])]);
    state.issue[repo] = mine.number;
    return 'resumed';
  }
  const url = gh(['issue', 'create', ...R, '--title', AUTO_TITLE, '--body', '由 Claude Code 改檔案時自動建立。', '--label', 'Claude Code', '--label', '工作中']);
  state.issue[repo] = Number(url.trim().split('/').pop());
  return 'created';
}

export function leave(state, gh) {
  for (const [repo, n] of Object.entries(state.issue)) gh(['issue', 'edit', String(n), '-R', `${OWNER}/${repo}`, '--add-label', '收工', '--remove-label', '工作中']);
}

export function handle(input, state, { gh, find = findRepo, lock = (_, f) => f() }) {
  if (input.hook_event_name === 'UserPromptSubmit') {
    state.done = {}; // 每次你說話後，第一次改檔案才打卡；AI 標成「等你審核」後的收尾不會又變回工作中
    state.off = isOff(input.prompt);
    if (state.off) leave(state, gh);
    return;
  }
  if (input.hook_event_name !== 'PostToolUse' || state.off) return;
  const command = !(input.tool_input?.file_path || input.tool_input?.notebook_path);
  for (const dir of candidates(input)) {
    const repo = find(dir, command);
    if (repo && !state.done[repo]) lock(repo, () => { punch(repo, state, gh); state.done[repo] = true; });
  }
}

function main() {
  const DIR = join(homedir(), 'AI_Projects_Tools', 'punch');
  mkdirSync(DIR, { recursive: true });
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'));
    const file = join(DIR, `${String(input.session_id).replace(/[^\w-]/g, '')}.json`);
    const load = () => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return { done: {}, issue: {}, off: false }; } };
    const state = load();
    const save = () => writeFileSync(file, JSON.stringify(state));
    // 同一專案一次只讓一個程式打卡，避免開出兩張單
    const lock = (repo, f) => {
      const l = join(DIR, `${repo}.lock`);
      try { mkdirSync(l); } catch {
        if (Date.now() - statSync(l).mtimeMs < 120000) return;
        rmdirSync(l); mkdirSync(l);
      }
      try { f(); save(); } finally { rmdirSync(l); }
    };
    handle(input, state, { gh: (a) => run('gh', a), lock });
    if (input.hook_event_name === 'UserPromptSubmit') save();
  } catch (e) {
    appendFileSync(join(DIR, 'log.txt'), `${new Date().toISOString()} ${String(e.stderr || e.message).trim().slice(0, 300)}\n`);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && !process.env.AI_OFFICE_WORKER) main();
