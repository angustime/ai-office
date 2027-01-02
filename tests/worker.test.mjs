import test from 'node:test';
import assert from 'node:assert/strict';
import { newWords, parseReport, agentOf, firstPrompt, PROTECTED } from '../scripts/worker.mjs';
import { isAuto } from '../js/auto.js';

const old = '2027-01-02T00:00:00Z', now = Date.parse('2027-01-02T01:00:00Z');
const c = (id, body, login = 'angustime', created_at = old) => ({ id, body, created_at, user: { login } });
const opt = { since: Date.parse('2027-01-01T00:00:00Z'), now };
const issue = c(9, '**Angus 交代：**\n\n查天氣');

test('只處理 Angus 從網頁送出、還沒做過的話', () => {
  const list = [c(5, '**ChatGPT 回報：**\n\n好了'), c(6, '**Angus 回覆：**\n\n再查明天'), c(7, '**Angus 回覆：**\n\n假的', 'stranger')];
  assert.deepEqual(newWords(issue, [], opt).map((w) => w.text), ['查天氣']);
  assert.deepEqual(newWords(issue, list, { ...opt, last: 1 }).map((w) => w.text), ['再查明天']);
  assert.deepEqual(newWords(issue, list, { ...opt, last: 6 }), []);
  assert.deepEqual(newWords({ ...issue, user: { login: 'stranger' } }, [], opt), []);
  assert.deepEqual(newWords(issue, [], { ...opt, since: now }), []); // 安裝之前的不補做
});

test('剛送出的先等幾秒，避免把「可以，這件完成」當成要繼續做', () => {
  const just = c(8, '**Angus 回覆：**\n\n看過了，可以。', 'angustime', new Date(now - 1000).toISOString());
  assert.deepEqual(newWords(issue, [just], { ...opt, last: 1 }), []);
});

test('回報分得出做完和要問問題，記號不會留在內容裡', () => {
  assert.deepEqual(parseReport('【完成】\n查好了'), { label: '等你審核', text: '查好了' });
  assert.deepEqual(parseReport('**【等你回答】**\n要哪一天？'), { label: '等你回答', text: '要哪一天？' });
  assert.equal(parseReport('【完成】\n\n**小標題**\n內容').text, '**小標題**\n內容');
  assert.equal(parseReport('').text, '（沒有回報內容）');
});

test('誰在哪個專案可以自動開工', () => {
  assert.equal(agentOf(['工作中', 'Claude Code']), 'claude-code');
  assert.ok(isAuto('ai-office', 'codex') && isAuto('ai-office-notes', 'chatgpt'));
  assert.ok(!isAuto('ai-office-notes', 'gemini') && !isAuto('nihongo_daily', 'claude-code') && !isAuto('ai-office', null));
});

test('派工程式和規則檔不能自動上線，一般檔案可以', () => {
  for (const f of ['scripts/worker.mjs', 'CLAUDE.md', '.github/workflows/a.yml', 'js/auto.js']) assert.ok(PROTECTED.test(f), f);
  for (const f of ['js/main.js', 'README.md', 'docs/CLAUDE.md']) assert.ok(!PROTECTED.test(f), f);
});

test('第一次的說明包含工作內容和之前的紀錄', () => {
  const p = firstPrompt({ agent: 'chatgpt', mode: 'research', repo: 'x', title: '標題', body: '', history: ['之前'], words: '查天氣' });
  for (const s of ['ChatGPT', '標題', '之前', '查天氣', '附來源']) assert.ok(p.includes(s), s);
});
