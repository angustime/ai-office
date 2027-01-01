import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, punch, repoOf, isOff, candidates, AUTO_TITLE } from '../scripts/punch.mjs';

const fresh = () => ({ done: {}, issue: {}, off: false });
const fake = (issues = []) => {
  const calls = [];
  const gh = (a) => { calls.push(a); return a[1] === 'list' ? JSON.stringify(issues) : 'https://github.com/angustime/demo/issues/7\n'; };
  return { gh, calls, writes: () => calls.filter((a) => a[1] !== 'list') };
};
const issue = (number, title, ...labels) => ({ number, title, labels: labels.map((name) => ({ name })) });
const edit = { hook_event_name: 'PostToolUse', tool_name: 'Edit', cwd: 'C:/x', tool_input: { file_path: 'C:/projects/demo/a.js' } };
const find = () => 'demo';

test('只認 angustime 的儲存庫', () => {
  assert.equal(repoOf('https://github.com/angustime/demo.git\n'), 'demo');
  assert.equal(repoOf('git@github.com:angustime/demo.git'), 'demo');
  assert.equal(repoOf('https://github.com/other/demo'), null);
  assert.equal(repoOf('https://github.com/angustime/ai-office-notes'), null);
});

test('分得出真的說收工', () => {
  for (const s of ['收工', '好，收工了', '今天先收工吧！']) assert.equal(isOff(s), true, s);
  for (const s of ['收工要做什麼？', '先不要收工', '把收工按鈕改成藍色', undefined]) assert.equal(isOff(s), false, String(s));
});

test('指令裡提到的專案也找得到', () => {
  assert.deepEqual(candidates({ cwd: 'C:/projects/a', tool_input: { command: 'cd /c/projects/b && node x' } }), ['C:/projects/a', 'C:/projects/b']);
});

test('第一次改檔案就開單，同一輪不重複', () => {
  const s = fresh(), f = fake();
  handle(edit, s, { gh: f.gh, find }); handle(edit, s, { gh: f.gh, find });
  assert.equal(f.calls.length, 2);
  assert.ok(f.writes()[0].includes(AUTO_TITLE));
  assert.equal(s.issue.demo, 7);
});

test('已有工作中的單就不動；自動單會重複使用', () => {
  const a = fake([issue(3, '改首頁', 'Claude Code', '工作中')]);
  assert.equal(punch('demo', fresh(), a.gh), 'already');
  assert.equal(a.writes().length, 0);
  const b = fake([issue(4, AUTO_TITLE, 'Claude Code', '收工')]);
  assert.equal(punch('demo', fresh(), b.gh), 'resumed');
  assert.ok(b.writes()[0].includes('收工'));
});

test('標成等你審核後的收尾不會又變回工作中，你再說話後才會', () => {
  const s = fresh(), list = [issue(3, '改首頁', 'Claude Code', '工作中')], f = fake(list);
  handle(edit, s, { gh: f.gh, find });
  list[0] = issue(3, '改首頁', 'Claude Code', '等你審核');
  handle(edit, s, { gh: f.gh, find });
  assert.equal(f.writes().length, 0);
  handle({ hook_event_name: 'UserPromptSubmit', prompt: '再改一下' }, s, { gh: f.gh });
  handle(edit, s, { gh: f.gh, find });
  assert.equal(f.writes().length, 1);
  assert.equal(f.writes()[0][2], '3');
});

test('說收工就離開，收工備份不會又入座', () => {
  const s = fresh(), f = fake();
  handle(edit, s, { gh: f.gh, find });
  handle({ hook_event_name: 'UserPromptSubmit', prompt: '收工' }, s, { gh: f.gh });
  const n = f.calls.length;
  assert.ok(f.calls.at(-1).includes('收工'));
  handle(edit, s, { gh: f.gh, find });
  assert.equal(f.calls.length, n);
});
