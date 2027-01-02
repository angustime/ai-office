// 自動讀取回覆：由 Claude Code 的 hook 在你每次說話時呼叫，
// 把你在辦公室網頁送出的新回覆交給 Claude Code。失敗只寫進記錄檔，不影響對話。
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { findRepo } from './punch.mjs';

const OWNER = 'angustime', MINE = '**Angus 回覆：**', SKIP = new Set(['ai-office-notes']), DAYS = 7;
const OTHERS = ['Codex', 'ChatGPT', 'Gemini']; // 這些工作單的回覆不是給 Claude Code 的

const PART = '(first: 10, orderBy: {field: UPDATED_AT, direction: DESC}) { nodes { number title state labels(first: 20) { nodes { name } } comments(last: 15) { nodes { databaseId createdAt body author { login } } } } }';
export const QUERY = `{ viewer { repositories(first: 60, ownerAffiliations: OWNER, isArchived: false) { nodes { name issues${PART} pullRequests${PART} } } } }`;

// 只採信 Angus 帳號、由網頁送出的回覆；公開專案裡別人的留言一律不讀
export function pickReplies(data, now = Date.now()) {
  const found = [];
  for (const repo of data.data.viewer.repositories.nodes) {
    if (SKIP.has(repo.name)) continue;
    for (const item of [...repo.issues.nodes, ...repo.pullRequests.nodes]) {
      const labels = item.labels.nodes.map((l) => l.name);
      if (!labels.includes('Claude Code') && labels.some((l) => OTHERS.includes(l))) continue;
      for (const c of item.comments.nodes) {
        if (c.author?.login !== OWNER || !c.body.startsWith(MINE) || now - Date.parse(c.createdAt) > DAYS * 86400e3) continue;
        found.push({ id: c.databaseId, repo: repo.name, number: item.number, title: item.title, closed: item.state !== 'OPEN', text: c.body.slice(MINE.length).trim() });
      }
    }
  }
  return found.sort((a, b) => a.id - b.id);
}

// mine：這個對話正在做的專案。其他專案只在沒有指定專案的資料夾提一次，之後打開該專案時仍會讀到
export function decide(replies, mine, atRoot, seen) {
  const work = replies.filter((r) => mine.has(r.repo) && !seen.done.includes(r.id));
  const tell = atRoot ? replies.filter((r) => !mine.has(r.repo) && !seen.done.includes(r.id) && !seen.told.includes(r.id)) : [];
  return { work, tell };
}

export function message({ work, tell }) {
  const line = (r) => `- ${r.repo} 工作單 ${r.number}「${r.title}」${r.closed ? '（Angus 已標成完成，不用再做）' : ''}：\n  ${r.text.replace(/\n/g, '\n  ')}`;
  const out = [];
  if (work.length) out.push(`Angus 在「AI 虛擬辦公室」網頁對這個專案送出了新回覆。和 Angus 這次說的話一起處理；兩邊不一致時，以這次對話說的為準：\n${work.map(line).join('\n')}`);
  if (tell.length) out.push(`其他專案也有 Angus 的新回覆。先不要動手，只要在回答最後提醒 Angus 有這些回覆，問要不要處理：\n${tell.map(line).join('\n')}`);
  return out.join('\n\n');
}

function main() {
  const DIR = join(homedir(), 'AI_Projects_Tools', 'punch'), file = join(DIR, 'replies-seen.json');
  const read = (f, other) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return other; } };
  try {
    mkdirSync(DIR, { recursive: true });
    const input = JSON.parse(readFileSync(0, 'utf8'));
    const here = findRepo(input.cwd || '.', false);
    const session = read(join(DIR, `${String(input.session_id).replace(/[^\w-]/g, '')}.json`), {});
    const mine = new Set([here, ...Object.keys(session.issue || {})].filter(Boolean));
    const data = JSON.parse(execFileSync('gh', ['api', 'graphql', '-f', `query=${QUERY}`], { encoding: 'utf8', timeout: 8000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
    const seen = read(file, { done: [], told: [] });
    const result = decide(pickReplies(data), mine, !here, seen);
    if (!result.work.length && !result.tell.length) return;
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: message(result) } }));
    const keep = (old, add) => [...old, ...add.map((r) => r.id)].slice(-500);
    writeFileSync(file, JSON.stringify({ done: keep(seen.done, result.work), told: keep(seen.told, result.tell) }));
  } catch (e) {
    try { appendFileSync(join(DIR, 'log.txt'), `${new Date().toISOString()} 讀取回覆：${String(e.stderr || e.message).trim().slice(0, 300)}\n`); } catch { /* 記錄不了就算了 */ }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
