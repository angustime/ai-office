import test from 'node:test';
import assert from 'node:assert/strict';
import { geminiResult, realLinks, newWords, newFails, parseReport, agentOf, firstPrompt, PROTECTED, meetingPrompt, talkOf } from '../scripts/worker.mjs';
import { isAuto, speakers } from '../js/auto.js';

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
  assert.ok(isAuto('b', 'claude-code') && !isAuto('b', 'chatgpt') && !isAuto('ai-office-notes', 'codex'));
  assert.ok(isAuto('ai-office-notes', 'gemini') && !isAuto('ai-office', 'gemini') && !isAuto('ai-office', null));
});

test('派工程式和規則檔不能自動上線，一般檔案可以', () => {
  for (const f of ['scripts/worker.mjs', 'CLAUDE.md', '.github/workflows/a.yml', 'js/auto.js', 'tools/backup.ps1', 'functions/_middleware.js', 'functions/api/auth/[action].js', 'package-lock.json', 'firestore.rules']) assert.ok(PROTECTED.test(f), f);
  for (const f of ['js/main.js', 'README.md', 'docs/CLAUDE.md', 'scripts/test-rules.mjs', 'functions/api/open.js', 'src/a.ts']) assert.ok(!PROTECTED.test(f), f);
});

test('第一次的說明包含工作內容和之前的紀錄', () => {
  const p = firstPrompt({ agent: 'chatgpt', mode: 'research', repo: 'x', title: '標題', body: '', history: ['之前'], words: '查天氣' });
  for (const s of ['ChatGPT', '標題', '之前', '查天氣', '附來源']) assert.ok(p.includes(s), s);
});

test('本來就會失敗的測試不算，有新的失敗才擋', () => {
  const out = (...n) => `✔ 好的 (1ms)\n${n.map((x) => `✖ ${x} (2.5ms)`).join('\n')}\nℹ fail ${n.length}\n✖ failing tests:\n`;
  assert.equal(newFails(out('缺檔案'), ['缺檔案']), '');
  assert.match(newFails(out('缺檔案', '新壞掉'), ['缺檔案']), /新壞掉/);
  assert.match(newFails(out('新壞掉')), /新壞掉/);
  assert.equal(newFails('', ['缺檔案']), '測試沒有通過'); // 整個跑不起來也要擋
});

test('Gemini 的輸出：拿到回答和對話編號，失敗要說原因', () => {
  const init = { event: 'init', conversation_id: 'abc' };
  assert.deepEqual(geminiResult([init, { event: 'result', result: { status: 'SUCCESS', response: '好了' } }]), { session: 'abc', text: '好了' });
  assert.deepEqual(geminiResult([{ event: 'result', conversation_id: 'x', status: 'SUCCESS', response: '好' }]), { session: 'x', text: '好' });
  assert.equal(geminiResult([init, { event: 'result', result: { status: 'SUCCESS', response: '先查一下\n【等你回答】\n問題\n【完成】\n查好了' } }]).text, '【完成】\n查好了');
  assert.throws(() => geminiResult([init, { event: 'result', result: { status: 'ERROR', error: '額度用完' } }]), /額度用完/);
  assert.throws(() => geminiResult([], null, 'authentication required', 1), /authentication required/);
});

test('Gemini 的轉址換成真正的網址，換不到只留名稱', async () => {
  const g = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/';
  const get = async (u) => ({ headers: new Headers(u.endsWith('ok=') ? { location: 'https://a.tw/x(1)' } : {}) });
  assert.equal(await realLinks(`[甲](${g}ok=) [乙](${g}no) [丙](https://b.tw)`, get), '[甲](https://a.tw/x%281%29) 乙 [丙](https://b.tw)');
});

test('會議：每輪換人先講，@ 名字只問那一位', () => {
  assert.deepEqual(speakers('大家覺得呢', 1), ['chatgpt', 'claude', 'gemini']);
  assert.deepEqual(speakers('大家覺得呢', 2), ['claude', 'gemini', 'chatgpt']);
  assert.deepEqual(speakers('@gemini 你說呢', 2), ['gemini']);
  assert.deepEqual(speakers('Claude 說得對', 4), ['chatgpt', 'claude', 'gemini']);
});

test('會議：看得出誰說了什麼，最後一位要整理', () => {
  const talk = talkOf(issue, [c(5, '**ChatGPT 回報：**\n\n帶傘'), c(6, '**Angus 回覆：**\n\n要騎車'), c(7, '**Claude 回報：**\n\n假的', 'stranger')]);
  assert.deepEqual(talk.map((x) => x.who + x.text), ['Angus查天氣', 'ChatGPT帶傘', 'Angus要騎車']);
  const p = meetingPrompt({ agent: 'claude', title: '出門', talk, last: true });
  assert.ok(p.includes('帶傘') && p.includes('整理：'));
  assert.ok(!meetingPrompt({ agent: 'claude', title: '出門', talk, last: true, alone: true }).includes('整理：'));
});
