// 執行：node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { toTask, trusted, safeUrl, linkAfter, officePeople, parseNames, agentOf } from '../js/status.js';
import { NODES, route, MEETING_SEATS, OWN_SEATS, DESKS } from '../js/map.js';
import { loadOffice, loadReport, reply, addToBoard, saveBoard, assign, boardRepo } from '../js/github.js';
import { appChoices, deviceOf } from '../js/apps.js';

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

test('公開儲存庫不採信陌生人開的單', () => {
  const pub = { ...repo, private: false };
  assert.equal(trusted(issue({ author_association: 'NONE' }), pub), false);
  assert.equal(trusted(issue(), pub), true);
  assert.equal(trusted(issue({ author_association: 'NONE', user: { login: 'claude[bot]', type: 'Bot' } }), pub), true);
});

const task = (n, labels, r = repo, o = {}) => toTask(issue({ number: n, labels: L(...labels), ...o }), r);
const named = (name) => ({ ...repo, name, full_name: 'me/' + name });
const who = (list, id) => list.find((p) => p.id === id);

test('平常六位都在，各坐自己的固定位子', () => {
  const p = officePeople([task(1, ['Codex']), task(2, [], repo, { state: 'closed', state_reason: 'completed', closed_at: now })]);
  assert.deepEqual(p.map((x) => x.id), ['angus', 'claude', 'chatgpt', 'gemini', 'codex', 'claude-code']);
  assert.ok(p.every((x) => x.place === 'seat'));
  assert.deepEqual(OWN_SEATS, { angus: 'BOSS', chatgpt: 'D1', claude: 'D2', gemini: 'D3', 'claude-code': 'D4', codex: 'D8' });
  assert.ok(Object.values(OWN_SEATS).every((s) => !DESKS.includes(s))); // 做專案的人不會坐到固定位子
});

test('Claude Code 和 Codex 在自己的位子做專案，名牌有專案簡稱', () => {
  const p = officePeople([task(1, ['Claude Code', '工作中'], named('aa')), task(2, ['Claude Code', '等你回答'], named('aa')), task(3, ['Codex', '工作中'], named('bb'))], parseNames('- aa：日語\n- bb: 台彩'));
  assert.equal(p.length, 6);
  const show = (id) => { const x = who(p, id); return [x.place, x.project, x.mode]; };
  assert.deepEqual(show('claude-code'), ['seat', '日語', 'waiting']);
  assert.deepEqual(show('codex'), ['seat', '台彩', 'working']);
});

test('同時做兩個專案：本人做先開始的，另一個多派一人坐其他桌子', () => {
  const p = officePeople([task(1, ['Claude Code', '工作中'], named('aa'), { created_at: '2027-01-02T00:00:00Z' }), task(2, ['Claude Code', '等你回答'], named('bb'), { created_at: '2027-01-03T00:00:00Z' })]);
  assert.equal(who(p, 'claude-code').project, 'aa');
  assert.deepEqual(who(p, 'claude-code').tasks.map((t) => t.repo), ['aa']);
  assert.equal(who(p, 'bb/claude-code').place, 'desk');
});

test('收工後人還在座位休息，等你審核的事仍留在清單', () => {
  const t = task(2, ['Codex', '等你審核', '收工']);
  assert.equal(t.status, 'review');
  const p = officePeople([t, task(1, ['Claude Code', '工作中', '收工'])]);
  assert.equal(p.length, 6);
  assert.ok(p.every((x) => x.mode === 'idle'));
  assert.equal(task(3, ['工作中', '收工']).status, 'off');
});

test('ChatGPT 接到工作時在自己的位子，名牌加上專案', () => {
  const c = who(officePeople([task(1, ['ChatGPT', '工作中'])]), 'chatgpt');
  assert.equal(c.place, 'seat');
  assert.equal(c.project, 'demo');
});

test('開會時固定四位進會議室，做專案的人留在座位', () => {
  const p = officePeople([task(1, ['會議', '等你拍板']), task(2, ['Codex', '工作中']), task(3, ['ChatGPT', '工作中'])]);
  for (const id of ['angus', 'claude', 'chatgpt', 'gemini']) assert.equal(who(p, id).place, 'meeting');
  assert.equal(who(p, 'claude').mode, 'waiting');
  assert.equal(who(p, 'codex').place, 'seat');
});

test('每個地點都走得到', () => {
  const spots = [...Object.values(MEETING_SEATS), ...DESKS, ...Object.values(OWN_SEATS), 'V', 'EX', 'WC', 'CF1', 'CF2'];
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

// 假的 GitHub：記錄寫入，讀取時回傳目前內容
const fake = (ctx, raw, { comments = [], status = {} } = {}) => {
  const writes = [];
  ctx.mock.method(globalThis, 'fetch', async (url, o) => {
    const path = url.replace('https://api.github.com', '');
    if (o.method === 'GET') return new Response(JSON.stringify(path.includes('/comments') ? comments : raw));
    writes.push([o.method, path, JSON.parse(o.body)]);
    return new Response('{}', { status: status[o.method] || 200 });
  });
  return writes;
};
const T = { api: '/repos/me/demo/issues/1', isPrivate: false };
const B = { api: '/repos/me/notes/issues/1', body: '- 一' };

test('回覆：留言並拿掉「等你…」標籤，其他標籤保留', async (ctx) => {
  const w = fake(ctx, { labels: L('Claude Code', '等你回答') });
  await reply(T, '用藍色', 'x');
  assert.deepEqual(w, [['POST', `${T.api}/comments`, { body: '**Angus 回覆：**\n\n用藍色' }], ['PATCH', T.api, { labels: ['Claude Code'] }]]);
});

test('完成：同時關閉工作單；狀態更新失敗時說明回覆已送出', async (ctx) => {
  const w = fake(ctx, { labels: L('等你審核') }, { status: { PATCH: 500 } });
  await assert.rejects(reply(T, '可以', 'x', true), (e) => e.sent === true);
  assert.deepEqual(w[1][2], { labels: [], state: 'closed', state_reason: 'completed' });
});

test('金鑰只能讀取時，會說明不能寫入', async (ctx) => {
  fake(ctx, { labels: [] }, { status: { POST: 403 } });
  await assert.rejects(reply(T, '可以', 'x'), (e) => e.status === 403 && !e.sent && /只能讀取/.test(e.message));
});

test('回報：分出你的回覆，公開專案不顯示陌生人的留言', async (ctx) => {
  const c = (body, author_association = 'OWNER') => ({ body, author_association, created_at: now, user: { type: 'User' } });
  fake(ctx, { body: '內容', comments: 3 }, { comments: [c('做好了'), c('**Angus 回覆：**\n\n好'), c('廣告', 'NONE')] });
  const r = await loadReport(T, 'x');
  assert.deepEqual(r.comments.map((x) => [x.mine, x.text]), [[false, '做好了'], [true, '好']]);
});

test('白板：新增接在最新內容後面；整份儲存時不蓋掉別處的修改', async (ctx) => {
  const w = fake(ctx, { body: '- 一\n- 手機剛加的' });
  assert.equal(await addToBoard(B, '二\n\n- 三', 'x'), '- 一\n- 手機剛加的\n- 二\n- 三');
  await assert.rejects(saveBoard(B, '- 全新', 'x'), /別的地方改過/);
  assert.equal(w.length, 1);
});

test('交代新工作：開在指定的儲存庫並標上名字', async (ctx) => {
  const w = fake(ctx, {});
  await assign(boardRepo(B), 'ChatGPT', '畫一張圖\n要藍色', 'x');
  assert.deepEqual(w, [['POST', '/repos/me/notes/issues', { title: '畫一張圖', body: '**Angus 交代：**\n\n畫一張圖\n要藍色', labels: ['ChatGPT'] }]]);
});

test('打開 App：電腦先桌面版，手機先手機版，最後網頁版', () => {
  const [first, ...rest] = appChoices('desktop', 'claude-code');
  assert.deepEqual(first.ways.map((w) => [w.text, w.href || w.scan]), [['桌面版', 'claude://code/new'], ['手機版', 'https://claude.ai/code'], ['網頁版', 'https://claude.ai/code']]);
  assert.deepEqual(rest.map((a) => a.id), ['chatgpt', 'gemini']);
  assert.equal(appChoices('desktop', 'gemini')[0].ways[0].text, '手機版');
  assert.equal(appChoices('desktop', 'claude', 'https://claude.ai/chat/ab-1')[0].ways[0].href, 'claude://claude.ai/chat/ab-1');
  const phone = appChoices(deviceOf('Mozilla/5.0 (Linux; Android 16; Pixel 6)'), 'chatgpt')[0];
  assert.deepEqual(phone.ways.map((w) => w.text), ['手機版', '網頁版']);
  assert.match(phone.ways[0].href, /^intent:\/\/chatgpt\.com\/#Intent;scheme=https;package=com\.openai\.chatgpt;/);
});
