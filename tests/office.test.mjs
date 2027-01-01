// 執行：node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { toTask, trusted, safeUrl, linkAfter, mainLink, agentStates, agentOf } from '../js/status.js';
import { NODES, route, MEETING_SEATS, DESKS, WAIT_SPOTS, STROLL_SPOTS } from '../js/map.js';
import { loadOffice } from '../js/github.js';

const repo = { name: 'demo', full_name: 'me/demo', private: true };
const now = new Date().toISOString();
const issue = (o = {}) => ({ number: 1, title: 't', body: '', state: 'open', labels: [], html_url: 'https://github.com/me/demo/issues/1', updated_at: now, closed_at: null, user: { login: 'me', type: 'User' }, author_association: 'OWNER', ...o });
const L = (...n) => n.map((name) => ({ name }));

test('標籤轉成狀態', () => {
  const st = (o) => toTask(issue(o), repo)?.status;
  assert.equal(st({ labels: L('工作中') }), 'working');
  assert.equal(st({ labels: L('工作中', '等你回答') }), 'answer');
  assert.equal(st({ labels: L('等你審核') }), 'review');
  assert.equal(st({}), 'todo');
  assert.equal(st({ labels: L('會議') }), 'meeting');
  assert.equal(st({ labels: L('會議', '等你拍板') }), 'decide');
  assert.equal(st({ state: 'closed', state_reason: 'completed' }), 'done');
  assert.equal(st({ state: 'closed', state_reason: 'not_planned' }), undefined);
  assert.equal(st({ labels: L('白板') }), undefined);
});

test('PR 轉成狀態', () => {
  const st = (o) => toTask(issue(o), repo)?.status;
  assert.equal(st({ pull_request: {}, draft: false }), 'review');
  assert.equal(st({ pull_request: {}, draft: true }), 'working');
  assert.equal(st({ pull_request: { merged_at: now }, state: 'closed' }), 'done');
  assert.equal(st({ pull_request: { merged_at: null }, state: 'closed' }), undefined);
});

test('認出是誰的工作', () => {
  assert.equal(agentOf(issue({ labels: L('Claude Code') })), 'claude-code');
  assert.equal(agentOf(issue({ labels: L('codex') })), 'codex');
  assert.equal(agentOf(issue({ pull_request: {}, body: '🤖 Generated with [Claude Code](https://claude.com/claude-code)' })), 'claude-code');
  assert.equal(agentOf(issue({ pull_request: {}, body: 'https://chatgpt.com/codex/tasks/x' })), 'codex');
  assert.equal(agentOf(issue()), null);
});

test('連結只接受名單內的 https 網站', () => {
  assert.ok(safeUrl('https://claude.ai/code/abc'));
  for (const bad of ['http://claude.ai/', 'javascript:alert(1)', 'https://claude.ai.evil.com/', 'https://evil.com/claude.ai', 'https://github.com@evil.com/']) assert.equal(safeUrl(bad), null, bad);
  assert.equal(linkAfter('內容\n- **對話**：https://claude.ai/code/x', '對話'), 'https://claude.ai/code/x');
  assert.equal(linkAfter('會議紀錄: [紀錄](https://docs.google.com/document/d/1/edit)', '會議紀錄'), 'https://docs.google.com/document/d/1/edit');
  assert.equal(linkAfter('對話：https://evil.com/', '對話'), null);
});

test('等你回答時打開對話頁，其他打開 GitHub', () => {
  const body = '對話：https://claude.ai/code/x';
  assert.equal(mainLink(toTask(issue({ labels: L('等你回答'), body }), repo)), 'https://claude.ai/code/x');
  assert.match(mainLink(toTask(issue({ labels: L('工作中'), body }), repo)), /github\.com/);
});

test('公開儲存庫不採信陌生人開的單', () => {
  const pub = { ...repo, private: false };
  assert.equal(trusted(issue({ author_association: 'NONE' }), pub), false);
  assert.equal(trusted(issue(), pub), true);
  assert.equal(trusted(issue({ author_association: 'NONE', user: { login: 'claude[bot]', type: 'Bot' } }), pub), true);
});

test('角色狀態：等你處理優先，開會時四位討論成員都進會議室', () => {
  const t = (n, labels) => toTask(issue({ number: n, labels: L(...labels) }), repo);
  const s = agentStates([t(1, ['Codex', '工作中']), t(2, ['Codex', '等你回答']), t(3, ['會議'])]);
  assert.equal(s.codex.mode, 'waiting');
  assert.equal(s['claude-code'].mode, 'idle');
  for (const id of ['claude', 'chatgpt', 'gemini', 'muse']) assert.equal(s[id].mode, 'meeting');
  assert.equal(s.codex.inMeeting, false);
});

test('每個地點都走得到', () => {
  const spots = [...Object.values(MEETING_SEATS), ...Object.values(DESKS), ...WAIT_SPOTS, ...STROLL_SPOTS, 'WC', 'CF1', 'CF2'];
  for (const a of Object.keys(NODES)) for (const b of spots) if (a !== b) assert.ok(route(a, b).length, `${a}→${b}`);
});

test('讀取 GitHub：只用 GET、白板只認私人儲存庫、單一專案失敗不影響其他', async (ctx) => {
  const calls = [];
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
  ctx.mock.method(globalThis, 'fetch', async (url, opt = {}) => {
    calls.push([url, opt.method || 'GET']);
    if (url.includes('/user/repos')) return reply([
      { name: 'a', full_name: 'me/a', private: true, open_issues_count: 2 },
      { name: 'pub', full_name: 'me/pub', private: false, open_issues_count: 2 },
      { name: 'bad', full_name: 'me/bad', private: true, open_issues_count: 1 },
      { name: 'old', full_name: 'me/old', private: true, archived: true, open_issues_count: 1 },
    ]);
    if (url.includes('/me/bad/')) return reply({}, 404);
    if (url.includes('state=closed')) return reply([]);
    if (url.includes('/me/a/')) return reply([issue({ labels: L('白板'), title: '規則', body: '- 一' }), issue({ number: 2, labels: L('工作中', 'Codex') })]);
    return reply([issue({ labels: L('白板'), title: '假白板', updated_at: '2099-01-01T00:00:00Z' }), issue({ number: 9, author_association: 'NONE' })]);
  });
  const r = await loadOffice('x');
  assert.equal(r.board.title, '規則');
  assert.equal(r.tasks.length, 1);
  assert.deepEqual(r.failed, ['bad']);
  assert.ok(calls.every(([u, m]) => m === 'GET' && u.startsWith('https://api.github.com/')));
  assert.ok(!calls.some(([u]) => u.includes('/me/old/')));
});

test('金鑰過期會清楚說明', async (ctx) => {
  ctx.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 401 }));
  await assert.rejects(loadOffice('x'), /金鑰無效或已過期/);
});
