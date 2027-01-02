import test from 'node:test';
import assert from 'node:assert/strict';
import { addNews, geminiResult, realLinks, newWords, newFails, parseReport, agentOf, firstPrompt, PROTECTED, meetingPrompt, talkOf } from '../scripts/worker.mjs';
import { isAuto } from '../js/auto.js';
import { FULL, MANNERS, PLAN, clean, nextUp, packPlan, parsePlan, plan, projectMark, projectOf, speakers, splitRound, unpackPlan, wantsPlan, REVIEW, noReview, parseReview, reviewerOf, wantsReview } from '../js/rules.js';
import { checkLink, linkNote, linksIn } from '../scripts/evidence.mjs';
import { createServer } from 'node:http';
import { needsHands, openPhone, parseSteps, stepText } from '../scripts/operate.mjs';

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

test('三輪討論：每輪三位各一次，收尾的人不連續', () => {
  const steps = plan(`${FULL}\n要不要換工具`);
  assert.equal(steps.length, 9);
  for (const no of [1, 2, 3]) assert.equal(new Set(steps.filter((s) => s.no === no).map((s) => s.agent)).size, 3);
  assert.notEqual(steps[5].agent, steps[8].agent);
  assert.deepEqual(plan('@claude 為什麼'), [{ no: 0, agent: 'claude' }]);
  assert.deepEqual(splitRound('【第二輪】\n內容'), { no: 2, text: '內容' });
});

test('看得出輪到誰；討論中插話排在後面', () => {
  const A = (text) => ({ who: 'Angus', text, no: 0 }), s = (who, no) => ({ who, no, text: 'x' });
  const one = [s('Claude', 1), s('ChatGPT', 1), s('Gemini', 1)], two = [s('ChatGPT', 2), s('Gemini', 2), s('Claude', 2)], three = [s('Gemini', 3), s('Claude', 3), s('ChatGPT', 3)];
  assert.equal(nextUp([A(FULL)]).together, true);
  assert.deepEqual(nextUp([A(FULL), ...one, two[0]]), { no: 2, agent: 'gemini', together: false });
  assert.deepEqual(nextUp([A(FULL), ...one, A('@gemini 再說'), ...two]), { no: 3, agent: 'gemini', together: false });
  assert.deepEqual(nextUp([A(FULL), ...one, A('@gemini 再說'), ...two, ...three]), { no: 0, agent: 'gemini', together: false });
  assert.equal(nextUp([A(FULL), ...one, ...two, ...three]), null);
});

test('白板上的規矩原文寫進給 AI 的說明，各輪工作不同', () => {
  const p = (no, last) => meetingPrompt({ agent: 'gemini', title: 't', talk: [{ who: 'Angus', no: 0, text: `${FULL}\n問題` }], no, last });
  for (const m of MANNERS) assert.ok(p(2).includes(m), m);
  assert.ok(p(1).includes('看不到另外兩位') && p(2).includes('互相檢查') && p(3, true).includes('整理：') && !p(3).includes('整理：'));
  assert.ok(!p(1).includes(FULL));
});

test('會後派工：選了專案才列分工單，記號不會給人看到', () => {
  const say = `${projectMark('my-app', true)}${FULL}\n加登入頁`;
  assert.deepEqual(projectOf(say), { repo: 'my-app', direct: true });
  assert.equal(projectOf(projectMark('a')).direct, false);
  assert.equal(clean(say), '加登入頁');
  assert.equal(plan(FULL, 1, projectOf(say)).length, 10);
  assert.equal(plan(FULL).length, 9);
  assert.deepEqual(plan(`${projectMark('a')}${PLAN.mark}\n列出來`), [{ no: 4, agent: 'claude' }]);
  const done = [1, 2, 3].flatMap((no) => ['Claude', 'ChatGPT', 'Gemini'].map((who) => ({ who, no, text: 'x' })));
  assert.equal(nextUp([{ who: 'Angus', text: say }, ...done]).no, 4);
  assert.equal(nextUp([{ who: 'Angus', text: say }, ...done, { who: 'Claude', no: 4, text: 'x' }, { who: '派工', no: 0, text: 'x' }]), null);
});

test('分工單：最多兩件，存進工作單再讀回來一樣', () => {
  const one = { title: '改標題', detail: '把 --> 和 <b> 留著', done: '看得到', who: 'codex', why: '簡單' };
  const p = parsePlan(`好的\n${JSON.stringify({ tasks: [one, { ...one, who: '亂寫' }, one], ask: '' })}`);
  assert.deepEqual(p.tasks.map((x) => x.who), ['codex', 'claude-code']);
  const back = unpackPlan(packPlan(p));
  assert.deepEqual(back.plan, p);
  assert.ok(back.text.includes('改標題') && !back.text.includes('分工 {'));
  assert.throws(() => parsePlan('沒有格式'));
});

test('還沒決定的事列成選項，有共識的排前面', () => {
  const t = (title, maybe) => ({ title, detail: 'd', done: 'd', who: 'codex', why: 'claude-code 比較慢', maybe });
  const p = parsePlan(JSON.stringify({ tasks: [t('a', true), t('b', false), t('c', true), t('d', true), t('e'), t('f')] }));
  assert.deepEqual(p.tasks.map((x) => x.title + (x.maybe ? '?' : '')), ['b', 'e', 'a?', 'c?']);
  assert.equal(p.tasks[0].why, 'Claude Code 比較慢');
  assert.ok(packPlan(p).includes('要不要做由 Angus 決定'));
  assert.ok(wantsPlan(['會議結束', `${PLAN.mark}\n列`]) && !wantsPlan(['會議結束']));
});

test('結束的會議列分工單：不會重跑討論', () => {
  const words = ['會議結束，謝謝大家。', `${projectMark('a')}${PLAN.mark}\n我的決定：也要加`];
  assert.deepEqual(plan(words.join('\n'), 3, projectOf(words[1])), [{ no: 4, agent: 'claude' }]);
  assert.equal(nextUp(words.map((text) => ({ who: 'Angus', text }))).no, 4);
  assert.equal(nextUp([{ who: 'Angus', text: '問題' }, { who: 'Claude', no: 0, text: 'x' }, ...words.map((text) => ({ who: 'Angus', text }))]).no, 4);
});

test('審查：誰來審、結論和技術說明分開', () => {
  const ask = `做首頁\n\n${REVIEW.after('codex')}`;
  assert.equal(reviewerOf([ask], 'claude-code'), 'codex');
  assert.equal(reviewerOf([ask], 'codex'), null); // 不能自己審自己
  assert.equal(reviewerOf([ask, REVIEW.now('claude-code')], 'codex'), 'claude-code');
  assert.equal(reviewerOf(['沒有寫'], 'codex'), null);
  assert.ok(wantsReview(REVIEW.now('codex')) && !wantsReview(ask));
  assert.equal(noReview(`${REVIEW.fix}\n第 2 點不用改`), '第 2 點不用改');
  assert.equal(noReview(ask), '做首頁');
  assert.deepEqual(parseReview('**【要修改】**\n\n1. 嚴重：連結錯了\n\n【技術說明】\n1. a.js'), { mark: '【要修改】', text: '1. 嚴重：連結錯了', tech: '1. a.js' });
  assert.deepEqual(parseReview('【沒問題】\n都看過了'), { mark: '【沒問題】', text: '都看過了', tech: '' });
});

test('審查前試開連結：只試這次新加的公開網址', async () => {
  const diff = "+++ b/a.js\n+ ['名稱', 'https://a.com/q/%5Eabc'],\n+ <a href=\"https://b.com/x?a=1&amp;b=2\">\n-https://old.com/\n https://same.com/\n+ https://a.com/q/%5Eabc\n+ `https://c.com/${id}`\n+ http://d.com https://localhost:3000/ https://10.0.0.1/";
  assert.deepEqual(linksIn(diff), ['https://a.com/q/%5Eabc', 'https://b.com/x?a=1&b=2']);
  const get = async (u) => { if (u.includes('none')) throw new Error(); return new Response('<title> 好 </title>', { status: u.includes('block') ? 403 : u.includes('bad') ? 404 : 200 }); };
  const list = await Promise.all(['https://ok.com/', 'https://block.com/', 'https://bad.com/', 'https://none.com/'].map((u) => checkLink(u, get)));
  assert.deepEqual(list.map((x) => x.state), ['打得開', '擋住自動檢查', '打不開（404）', '沒有回應']);
  assert.ok(linkNote(list).startsWith('- 新連結：1 個打得開，3 個要請你自己點一次'));
  assert.equal(linkNote([]), '');
});

test('進度檔：最新在上面，只留 15 則', () => {
  let s = '';
  for (let i = 1; i <= 20; i++) s = addNews(s, `## 第 ${i} 則\n\n## 裡面的標題`);
  const list = [...s.matchAll(/第 (\d+) 則/g)].map((m) => Number(m[1]));
  assert.deepEqual(list, [20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6]);
  assert.ok(s.startsWith('這份由辦公室'));
});

test('預覽：缺檔案只回 404，派工程式不會停掉', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../scripts/worker.mjs', import.meta.url), 'utf8');
  assert.ok(!/writeHead\([^\n]*\.end\(readFileSync/.test(src)); // 先回應才讀檔，讀不到時整個程式會停掉
});

test('審查時的操作：讀懂步驟，只改文件就不用操作', () => {
  assert.deepEqual(parseSteps('```json\n{"steps":[{"do":"click","no":3},{"do":"刪除"},{"do":"wait","text":"好了"}]}\n```'), [{ do: 'click', no: 3 }, { do: 'wait', text: '好了' }]);
  assert.equal(parseSteps('【沒問題】\n\n{"steps":[{"do":"click","no":3}]}'), null);
  assert.equal(parseSteps('我想按第三個'), null);
  assert.equal(parseSteps(JSON.stringify({ steps: Array(20).fill({ do: 'back' }) })).length, 8);
  assert.equal(stepText({ do: 'type', text: '名字', value: '小明' }), '在「名字」輸入「小明」');
  assert.equal(needsHands(['README.md', '文件/說明.docx', 'tests/a.mjs', 'scripts/test-a.mjs']), false);
  assert.equal(needsHands(['README.md', 'js/main.js']), true);
});

test('審查時的操作：真的按得到、抓得到錯誤、連不到外面', { skip: !process.env['ProgramFiles(x86)'] }, async () => {
  const page = `<!doctype html><meta name="viewport" content="width=device-width"><button onclick="this.textContent='按過了'">按我</button><button onclick="nope()">壞掉</button>
    <label>名字<input id="n"></label><p id="d"></p><a href="https://example.com/" target="_blank">外面</a><div style="position:relative"><button>被擋</button><div id="蓋子" style="position:absolute;inset:0">蓋子</div></div>
    <script>d.textContent = new Date().getFullYear(); fetch('https://data.example/a').then((r) => r.json()).then((x) => { d.textContent += x.v; fetch('https://other.example/'); });</script>`;
  const server = createServer((q, r) => r.writeHead(q.url === '/' ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' }).end(q.url === '/' ? page : ''));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const phone = await openPhone(`http://localhost:${server.address().port}/`, { sample: { now: '2020-06-01T04:00:00Z', pages: { 'https://data.example/a': { status: 200, type: 'application/json', body: '{"v":"有資料"}' } } } });
  try {
    const first = await phone.look();
    assert.match(first.text, /2020有資料/);
    assert.match(phone.news().join(), /沒有讀到：https:\/\/other\.example/);
    assert.match(await phone.step({ do: 'click', text: '按我' }), /有變化/);
    assert.match((await phone.look()).text, /按過了/);
    await phone.step({ do: 'click', text: '壞掉' });
    assert.match(phone.news().join(), /網頁程式出錯：.*nope/);
    await phone.step({ do: 'type', text: '名字', value: '小明' });
    assert.ok((await phone.look()).list.some((x) => x.includes('內容「小明」')));
    await phone.step({ do: 'click', text: '外面' });
    assert.match(phone.news().join(), /會另開頁面：https:\/\/example\.com/);
    assert.match(await phone.step({ do: 'click', text: '被擋' }), /被「蓋子」蓋住/);
    assert.match(await phone.step({ do: 'click', text: '不存在' }), /沒有做/);
    await assert.rejects(phone.step({ do: 'open', value: 'https://example.com/' }), /只能打開/);
  } finally { await phone.close(); server.close(); }
});
