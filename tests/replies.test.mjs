import test from 'node:test';
import assert from 'node:assert/strict';
import { pickReplies, decide, message, officeNews, newsText } from '../scripts/replies.mjs';

const at = new Date().toISOString();
const c = (databaseId, body, login = 'angustime', createdAt = at) => ({ databaseId, body, createdAt, author: login && { login } });
const item = (number, comments, labels = ['Claude Code'], state = 'OPEN') => ({ databaseId: number * 100, createdAt: at, body: '', author: { login: 'angustime' }, number, title: `工作${number}`, state, labels: { nodes: labels.map((name) => ({ name })) }, comments: { nodes: comments } });
const data = (...repos) => ({ data: { viewer: { repositories: { nodes: repos.map(([name, ...issues]) => ({ name, issues: { nodes: issues }, pullRequests: { nodes: [] } })) } } } });
const say = (t) => `**Angus 回覆：**\n\n${t}`;

test('只讀 Angus 從網頁送出的回覆', () => {
  const r = pickReplies(data(
    ['a', item(1, [c(3, say('用藍色')), c(2, '做好了'), c(4, say('假的'), 'stranger'), c(5, say('帳號已刪'), null), c(1, say('很久以前'), 'angustime', '2020-01-01T00:00:00Z')]), item(2, [c(6, say('給 Codex'))], ['Codex'])],
    ['ai-office-notes', item(3, [c(7, say('會議'))], [])],
  ));
  assert.deepEqual(r.map((x) => [x.repo, x.number, x.text]), [['a', 1, '用藍色']]);
});

test('正在做的專案要處理，其他專案只提醒一次，讀過的不再出現', () => {
  const r = pickReplies(data(['a', item(1, [c(1, say('一'))])], ['b', item(2, [c(2, say('二'))])]));
  const ids = (x) => [x.work.map((y) => y.id), x.tell.map((y) => y.id)];
  const none = { done: [], told: [] };
  assert.deepEqual(ids(decide(r, new Set(['a']), false, none)), [[1], []]);
  assert.deepEqual(ids(decide(r, new Set(['a']), true, none)), [[1], [2]]);
  assert.deepEqual(ids(decide(r, new Set(['a']), true, { done: [1], told: [2] })), [[], []]);
  assert.deepEqual(ids(decide(r, new Set(['b']), false, { done: [1], told: [2] })), [[2], []]);
});

test('標成完成的會說明不用再做', () => {
  const r = pickReplies(data(['a', item(1, [c(1, say('可以'))], ['Claude Code'], 'CLOSED')]));
  assert.match(message({ work: r, tell: [] }), /不用再做.*：\n {2}可以/s);
});

test('網頁交代的新工作也讀得到，別人冒充的不算', () => {
  const mine = { ...item(1, []), body: '**Angus 交代：**\n\n加排行榜' };
  const r = pickReplies(data(['a', mine, { ...item(2, []), body: mine.body, author: { login: 'stranger' } }]));
  assert.deepEqual(r.map((x) => [x.number, x.text, x.fresh]), [[1, '加排行榜', true]]);
});

test('派工程式執行中時，它負責的專案不在對話裡重複處理', () => {
  const r = [{ id: 1, repo: 'ai-office' }, { id: 2, repo: 'b' }], none = { done: [], told: [] }, mine = new Set(['ai-office', 'b']);
  assert.deepEqual(decide(r, mine, false, none, ['ai-office']).work.map((x) => x.id), [2]);
  assert.deepEqual(decide(r, mine, false, none).work.map((x) => x.id), [1, 2]);
});

test('辦公室派工的進度，同一個對話有變化才說一次', () => {
  const job = (n, comments, labels, state) => ({ ...item(n, comments, ['Claude Code', '自動開工', ...labels], state), updatedAt: at, body: '**Angus 交代：**\n\n加按鈕' });
  const d = data(['a', job(1, [c(1, '**Claude Code 回報：**\n\n按鈕做好了'), c(2, '**Claude Code 回報：**\n\n已經上線。'), c(3, '**Codex 審查：**\n\n假的', 'stranger')], [], 'CLOSED'), { ...item(2, []), updatedAt: at }], ['b', job(3, [], ['工作中'])]);
  const r = officeNews(d, new Set(['a']));
  assert.deepEqual(r.map((x) => [x.key, x.live, x.reports]), [['a#1', '已結束', ['Claude Code 回報：按鈕做好了', 'Claude Code 回報：已經上線。']]]);
  assert.match(newsText(r), /工作單 1「工作1」：已結束\n {2}交代：加按鈕/);
  assert.deepEqual(officeNews(d, new Set(['a']), { 'a#1': r[0].print }), []);
  assert.equal(officeNews(d, new Set(['a']), { 'a#1': '等你審核/1' }).length, 1);
  assert.equal(officeNews(d, new Set(['b']))[0].live, '工作中');
  assert.deepEqual(officeNews(d, new Set(['a']), {}, Date.now() + 30 * 86400e3), []);
  assert.equal(newsText([]), '');
});
