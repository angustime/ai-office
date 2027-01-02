import { AGENTS, CODERS, STATUS, NEEDS_ANGUS, officePeople, projectName, sortTasks, linkAfter } from './status.js';
import { getToken, setToken, clearToken, loadOffice, demoOffice, loadReport, loadHistory, reply, noteDispatch, addToBoard, saveBoard, assign, boardRepo } from './github.js';
import { qr } from './qr.js';
import { PREVIEW_PORT, isAuto } from './auto.js';
import { briefText, isBrief, toMeeting } from './brief.js';
import { dayOf, shiftDay, onDay, search } from './diary.js';
import { AFTER, CONTROL, FULL, MANNERS, MEMBERS, PLAN, ROUNDS, clean, nextUp, projectMark, projectOf, splitRound, stageName, taskText, unpackPlan, CODE_NAMES, REVIEW, otherCoder, parseReview } from './rules.js';
import { appChoices, deviceOf } from './apps.js';
import { createScene } from './scene.js';
import { checkUpdate } from './update.js';

const EVERY = 2 * 60e3;
const DRIVE = 'https://drive.google.com/drive/search?q=' + encodeURIComponent('AI 辦公室');
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const link = (href, text, cls) => { const a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };

let data = null, people = [], scene = null, demo = false, loading = false, lastOk = 0, generation = 0;
const sent = new Map(); // 專案 → 剛送出的時間
let openedTask = null; // 視窗裡正在看的工作
let flash = null; // 剛送出的成功訊息。視窗自動更新時再放一次，才不會一閃就不見

function taskItem(t) {
  const li = el('li', `task s-${t.status}`);
  const agent = AGENTS.find((a) => a.id === t.agent);
  const meta = el('p', 'meta');
  meta.append(el('b', 'tag', STATUS[t.status].text), t.isMeeting ? ' 會議室' : ` ${agent ? agent.name : '未指派'}・${projectName(t.repo, data.names)}・${t.kind}`);
  const links = el('p', 'links');
  for (const [url, text] of [[t.chat, 'AI 對話'], [t.record, '會議紀錄'], [t.url, 'GitHub']]) if (url) links.append(link(url, text));
  const open = el('button', 'title', t.title);
  open.type = 'button';
  open.addEventListener('click', () => openTask(t));
  li.append(open, meta);
  if (links.childNodes.length) li.append(links);
  return li;
}

function fill(list, tasks, empty) {
  list.replaceChildren(...(tasks.length ? tasks.map(taskItem) : [el('li', 'empty', empty)]));
}

function show() {
  const tasks = sortTasks(data.tasks);
  const need = tasks.filter((t) => NEEDS_ANGUS.has(t.status));
  people = officePeople(data.tasks, data.names);
  fill($('need'), need, '目前沒有等你拍板的事。');
  fill($('active'), tasks.filter((t) => ['working', 'checking', 'meeting', 'todo', 'off'].includes(t.status)), '目前沒有進行中的工作。');
  fill($('done'), tasks.filter((t) => t.status === 'done'), '最近 7 天沒有完成的工作。');
  $('needCount').textContent = need.length;
  $('needCount').hidden = !need.length;
  document.title = `${need.length && !demo ? `(${need.length}) ` : ''}AI 虛擬辦公室`;
  followTask();
  const full = scene?.setPeople(people) || [];
  $('full').hidden = !full.length;
  $('full').textContent = `辦公桌坐滿了，這些專案只列在清單：${full.map((p) => p.project).join('、')}`;
}

const plain = (s) => s.replace(/^\s*(#{1,6}|[-*+]|\d+\.|>)\s+/, '').replace(/^\[[ x]\]\s*/, '').replace(/[*`]/g, '').trim();
function message(text, bad = false) { $('sync').textContent = text; $('sync').classList.toggle('bad', bad); }

async function refresh() {
  if (loading) return;
  const token = getToken();
  demo = !token;
  $('demo').hidden = !demo;
  if (demo) { data = demoOffice(); message('示範畫面'); show(); return; }
  loading = true;
  const mine = generation;
  $('refresh').disabled = true;
  message('讀取中…');
  try {
    const next = await loadOffice(token);
    if (mine !== generation) return;
    data = next;
    lastOk = Date.now();
    const time = new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' });
    message(data.failed.length ? `${time} 更新，${data.failed.length} 個專案讀不到：${data.failed.join('、')}` : `${time} 更新`, data.failed.length > 0);
    show();
  } catch (e) {
    if (mine !== generation) return;
    console.error(e);
    message(`${e.message}${lastOk ? '（畫面是先前的資料）' : ''}`, true);
    if (!lastOk) { data = { tasks: [], board: null, names: {}, failed: [] }; show(); }
  } finally {
    loading = false;
    $('refresh').disabled = false;
    if (mine !== generation) refresh();
  }
}

// 有人自動開工時，每 15 秒只重讀那幾個專案，不用等 2 分鐘
async function quick() {
  if (loading || demo || !data?.repos || document.hidden) return;
  const only = new Set(data.tasks.filter((t) => ['working', 'checking'].includes(t.status) && isAuto(t.repo, t.agent)).map((t) => t.repo));
  for (const [repo, at] of sent) if (Date.now() - at < 5 * 60e3) only.add(repo);
  if (!only.size) return;
  const mine = generation;
  loading = true;
  try {
    const next = await loadOffice(getToken(), data, [...only]);
    if (mine === generation) { data = next; show(); }
  } catch (e) { console.error(e); } finally { loading = false; if (mine !== generation) refresh(); }
}

// 視窗開著時，AI 開工或做完就換成新的內容；正在打字就不打斷
function followTask() {
  if (!openedTask || openedTask.isMeeting || !$('dialog').open) return; // 會議自己會更新
  const t = data.tasks.find((x) => x.id === openedTask.id);
  if (!t || t.status === openedTask.status || [...$('dialogBody').querySelectorAll('textarea')].some((a) => a.value.trim())) return;
  openTask(t);
}

function changeToken() { generation++; lastOk = 0; refresh(); }

function openDialog(title, ...nodes) {
  openedTask = null;
  $('dialogTitle').textContent = title;
  $('dialogBody').replaceChildren(...nodes);
  if (!$('dialog').open) $('dialog').showModal();
  $('dialog').scrollTop = 0;
}

function goManager() {
  $('manager').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('manager').focus({ preventScroll: true });
}

const button = (text, cls, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
const section = (title, ...nodes) => { const s = el('section', 'part'); s.append(el('h3', '', title), ...nodes); return s; };

// 文字裡的 [名稱](https://…) 和網址變成連結；其他一律當純文字
function withLinks(line) {
  const out = [], find = /\[([^\]]+)\]\((https:\/\/[^\s)]+)\)|https:\/\/[^\s)<>「」，。、]+/g;
  let last = 0;
  const text = (s) => s.replace(/[*`]/g, '');
  const start = line.length - line.replace(/^\s*(#{1,6}|[-*+]|\d+\.|>)\s+/, '').length;
  last = start;
  for (const m of line.matchAll(find)) {
    if (m.index < last) continue;
    out.push(text(line.slice(last, m.index)), link(m[2] || m[0], m[1] ? text(m[1]) : new URL(m[0]).hostname));
    last = m.index + m[0].length;
  }
  return [...out, text(line.slice(last))];
}

// 把 GitHub 的文字變成好讀的段落（只放純文字和連結）
function rich(text) {
  const box = el('div', 'board');
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const p = el(/^\s*#{1,6}\s/.test(line) ? 'h4' : 'p', /^\s*([-*+]|\d+\.)\s/.test(line) ? 'li' : '');
    p.append(...withLinks(line));
    box.append(p);
  }
  return box;
}

// 電腦上的手機版：用手機相機掃 QR code
function scanCode(url, name) {
  document.querySelector('.scan')?.remove();
  const box = el('div', 'scan'), cells = qr(url), n = cells.length + 8, c = el('canvas');
  c.width = c.height = n * 6;
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', `打開 ${name} 的 QR code`);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#000';
  cells.forEach((row, y) => row.forEach((on, x) => { if (on) g.fillRect((x + 4) * 6, (y + 4) * 6, 6, 6); }));
  box.append(c, el('p', 'hint', `用手機相機掃一下，就會打開手機上的 ${name}。`));
  return box;
}

// 打開 AI App：先點名字，再選桌面版、手機版或網頁版
function apps(agent, chat) {
  const row = el('div', 'row'), ways = el('div', 'ways');
  const pick = (a, b) => {
    for (const x of row.children) x.setAttribute('aria-expanded', String(x === b));
    ways.replaceChildren(...a.ways.map((w, i) => { const cls = i ? 'button plain' : 'button'; if (w.scan) return button(w.text, cls, () => ways.append(scanCode(w.scan, a.name))); const n = el('a', cls, w.text); n.href = w.href; if (w.web) { n.target = '_blank'; n.rel = 'noopener noreferrer'; } return n; }), el('p', 'hint', a.note || (!a.ways[0].href || a.ways[0].web ? '' : '按了沒反應，代表這台裝置沒裝，請改用網頁版。')));
  };
  for (const a of appChoices(deviceOf(navigator.userAgent), agent, chat)) {
    const b = button(a.name, '', () => pick(a, b));
    b.setAttribute('aria-expanded', 'false');
    row.append(b);
    if (a.mine) pick(a, b);
  }
  return section('打開 AI App', row, ways);
}

// 輸入框加按鈕。沒送出的字會留著，關掉視窗再開還在
const drafts = new Map();
function writer(key, label, actions, value = '') {
  const box = el('div', 'writer'), area = el('textarea'), row = el('div', 'row'), note = el('p', 'note');
  area.value = drafts.get(key) ?? value;
  area.rows = area.value.length > 200 ? 14 : 4;
  area.setAttribute('aria-label', label);
  area.placeholder = label;
  area.addEventListener('input', () => drafts.set(key, area.value));
  note.setAttribute('role', 'status');
  const say = (text, bad, ok) => { note.textContent = text; note.classList.toggle('bad', !!bad); note.classList.toggle('ok', !!ok); if (ok) note.scrollIntoView({ block: 'nearest' }); };
  for (const { text, cls = '', empty = false, run } of actions) row.append(button(text, cls, async () => {
    const words = area.value.trim();
    if (!words && !empty) { say('請先輸入內容。', true); area.focus(); return; }
    if (demo) { say('這是示範畫面，不會送出。', true); return; }
    for (const b of row.children) b.disabled = true;
    say('送出中…');
    try {
      const done = await run(words);
      drafts.delete(key);
      area.value = '';
      say(done, false, true);
      refresh();
    } catch (e) {
      console.error(e);
      if (e.sent) { drafts.delete(key); area.value = ''; say(`回覆已送出，但狀態沒有更新：${e.message}。不用再送一次。`, true); refresh(); }
      else if (e.status === 403) { say(`${e.message}，內容沒有送出，文字先幫你留著。`, true); note.append(' ', button('看怎麼開啟寫入', '', () => { $('dialog').close(); openSettings(); })); }
      else say(`沒有送出：${e.message}`, true);
    } finally { for (const b of row.children) b.disabled = false; }
  }));
  box.append(area, row, note);
  return box;
}

const copy = (text) => navigator.clipboard.writeText(text).then(() => true, () => false);
const when = (at) => new Date(at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

// 一件工作：看回報、回覆、打開 App
async function openTask(t, fresh = false) {
  if (t.isMeeting) { openRoom(t); return; }
  const agent = AGENTS.find((a) => a.id === t.agent), project = projectName(t.repo, data.names);
  const report = el('div', '', '讀取中…');
  let changed = false;
  const send = async (words, close) => { const text = await deliver(words, close); flash = { id: t.id, at: Date.now(), text }; return text; };
  const deliver = async (words, close) => {
    const text = words || '看過了，可以。';
    await reply(t, text, getToken(), close);
    sent.set(t.repo, Date.now());
    if (close) return changed ? '已送出。家裡電腦會再測試一次，處理完會在這裡留言。' : '已送出，這件標成完成。';
    if (words.startsWith(REVIEW.now(otherCoder(t.agent)))) return `已送出。${CODE_NAMES[otherCoder(t.agent)]} 大約半分鐘內會開始審查，審查完會舉手。`;
    if (isAuto(t.repo, t.agent)) return `已送出。家裡電腦開著的話，${agent.name} 大約半分鐘內會接著做，做完會舉手。`;
    const auto = t.agent === 'claude-code';
    const copied = await copy(`【${project}】${t.title}\nAngus 的回覆：${text}\n工作單：${t.url}`);
    if (auto) return '已送出。下次你在家裡電腦的 Claude Code 對這個專案說話（例如「繼續」），它會自己讀到。';
    return `已存進工作單。${agent?.name || 'AI '}還不能自動開工，請打開 App ${copied ? '貼上（已經幫你複製好了）' : '告訴它「看工作單的回覆」'}。`;
  };
  const actions = [{ text: '送出回覆', cls: 'button', run: (w) => send(w, false) }];
  if (t.kind !== 'PR') actions.push({ text: '可以，這件完成', empty: true, run: (w) => send(w, true) });
  const nodes = [el('p', 'meta', `${STATUS[t.status].text}・${agent ? agent.name : '未指派'}・${project}`), section('回報內容', report)];
  if (fresh) nodes.unshift(sentCard(t, agent));
  else if (flash?.id === t.id && Date.now() - flash.at < 60e3) nodes.unshift(el('p', 'note ok', flash.text));
  if (t.status !== 'done') nodes.push(section('你的回覆', writer(t.id, '在這裡輸入要回覆的話', actions)));
  nodes.push(apps(t.agent, t.chat));
  const more = el('p', 'links');
  if (t.record) more.append(link(t.record, '會議紀錄'));
  if (t.url) more.append(link(t.url, '在 GitHub 看'));
  if (more.childNodes.length) nodes.push(more);
  if (agent && (CODERS.includes(agent.id) || data.board || demo)) nodes.push(button(`交代 ${agent.name} 別的工作`, '', () => openDialog(agent.name, newWork(agent), apps(agent.id, null))));
  openDialog(t.title, ...nodes);
  openedTask = t;
  if (demo) { report.replaceChildren('這裡會顯示 AI 回報的內容。'); return; }
  try {
    const r = await loadReport(t, getToken());
    const last = r.comments.findLast((c) => !c.mine && !c.review), at = r.comments.indexOf(last), checked = r.comments.findLast((c, i) => c.review && i > at);
    const entry = (c) => { const d = el('div', c.mine ? 'entry mine' : 'entry'); d.append(el('p', 'hint', `${c.mine ? '你的回覆' : '回報'}・${when(c.at)}`), rich(c.text)); return d; };
    const rest = r.comments.filter((c) => c !== last && c !== checked);
    const show = last && new RegExp(`^預覽：(http://[a-z0-9_.-]+\\.localhost:${PREVIEW_PORT}/)$`, 'm').exec(last.text), then = last && /^- 按「可以」後：(.)/m.exec(last.text);
    if (show) last.text = last.text.replace(show[0], '');
    changed = !!then && t.status !== 'done';
    report.replaceChildren(last ? entry(last) : r.body.trim() ? rich(r.body) : el('p', 'empty', '還沒有回報內容。'));
    if (checked) report.prepend(reviewCard(checked));
    if (t.status === 'checking') report.prepend(el('p', 'hint', `${agent.name} 正在審查，只會看、不會改。審查完會舉手，這裡會自動更新。`));
    if (t.status === 'working') report.prepend(el('p', 'hint', '正在做你交代的事，做完會舉手，這裡會自動更新。'));
    if (last && isBrief(r.body) && ['review', 'done'].includes(t.status)) report.append(button('帶去會議室', 'button', () => bringToMeeting(toMeeting(r.body, last.text))), el('p', 'hint', '會先放進會議室的輸入框。你看過、刪掉不想讓別人知道的，再自己送出。'));
    if (show && t.status !== 'done') report.append(link(show[1], '先看改好的樣子', 'button'), el('p', 'hint', '預覽只有家裡這台電腦打得開。'));
    if (changed) {
      const ok = [...$('dialogBody').querySelectorAll('.writer button')].find((b) => b.textContent === '可以，這件完成');
      if (ok && openedTask === t) ok.textContent = then[1] === '存' ? '可以，存好並完成' : '可以，上線並完成';
    }
    // 送審和照審查修改：沒寫字也可以按，寫了就一起帶過去
    const row = openedTask === t && $('dialogBody').querySelector('.writer .row'), area = row && row.parentElement.querySelector('textarea');
    if (row && t.status === 'review' && changed && isAuto(t.repo, t.agent) && CODE_NAMES[t.agent]) {
      const other = CODE_NAMES[otherCoder(t.agent)], result = checked && parseReview(checked.text).mark, fix = result === REVIEW.bad;
      const extra = (text, cls, mark) => row.prepend(button(text, cls, async (e) => {
        if (demo) return;
        const words = area.value.trim(), note = row.parentElement.querySelector('.note');
        for (const b of row.children) b.disabled = true;
        note.className = 'note'; note.textContent = '送出中…';
        try { note.textContent = await send(`${mark}${words ? `\n${words}` : ''}`, false); note.classList.add('ok'); drafts.delete(t.id); area.value = ''; refresh(); } catch (err) { console.error(err); note.textContent = `沒有送出：${err.message}`; note.classList.add('bad'); for (const b of row.children) b.disabled = false; }
      }));
      if (!checked || result === REVIEW.none) extra(`請 ${other} 審查`, '', REVIEW.now(otherCoder(t.agent)));
      if (fix) { extra(`請 ${agent.name} 照審查修改`, 'button', REVIEW.fix); row.querySelector('.button:not(:first-child)')?.classList.remove('button'); area.placeholder = '可以補充，例如：第 2 點不用改（可以不寫）'; }
    }
    if (last && (rest.length || r.body.trim())) {
      const old = el('details');
      old.append(el('summary', '', '之前的內容'), ...(r.body.trim() ? [rich(r.body)] : []), ...rest.map(entry));
      report.append(old);
    }
  } catch (e) { console.error(e); report.replaceChildren(el('p', 'bad', `讀不到內容：${e.message}`)); }
}

// 審查結果：先講結論，技術說明收起來
function reviewCard(c) {
  const { mark, text, tech } = parseReview(c.text), box = el('div', `sent check${mark === REVIEW.ok ? '' : ' late'}`);
  box.append(el('strong', '', `${c.who} 審查：${mark === REVIEW.ok ? '沒問題' : mark === REVIEW.none ? '沒有審查' : '有地方要修改'}`), el('p', 'hint', when(c.at)), rich(text));
  if (tech) { const d = el('details'); d.append(el('summary', '', '技術說明（給寫程式的 AI 看的）'), rich(tech)); box.append(d); }
  return box;
}

// 剛派工：清楚說明有沒有送到，太久沒開工就提醒
function sentCard(t, agent) {
  const box = el('div', 'sent'), text = el('p', '', `${agent.name} 大約半分鐘內會開始做，做完會舉手。這裡會自動更新，也可以先關掉。`);
  box.setAttribute('role', 'status');
  box.append(el('strong', '', `✓ 派工成功，已經交給 ${agent.name}`), text);
  setTimeout(() => { if (box.isConnected) { text.textContent = '還沒有開工。請確認家裡電腦有開機；開機後會自己補做，不用再送一次。'; box.classList.add('late'); } }, 120e3);
  return box;
}

// 選專案的選單，不含放會議和白板的儲存庫
function projectPick(first) {
  const notes = data.board?.api && boardRepo(data.board), pick = el('select');
  pick.setAttribute('aria-label', '專案');
  pick.append(new Option(first, ''));
  const list = (data.repos || []).filter((r) => r.full !== notes).map((r) => ({ ...r, label: projectName(r.name, data.names) })).sort((x, y) => x.label.localeCompare(y.label, 'zh-TW'));
  for (const r of list) pick.append(new Option(r.label, r.full));
  return { pick, chosen: () => list.find((r) => r.full === pick.value) || null };
}

// 一排按鈕選一個。options：[[值, 文字]]
function choices(label, options, value, changed = () => {}) {
  const box = el('div', 'picks');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', label);
  const o = { box, value, set(list) { box.replaceChildren(...list.map(([id, name]) => { const b = button(name, 'pick', () => { o.value = id; mark(); changed(); }); b.dataset.id = id; return b; })); mark(); }, lock() { for (const b of box.children) b.disabled = true; } };
  const mark = () => { for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.id === o.value)); };
  o.set(options);
  return o;
}
// 做完請誰審查：只能請另一位，自己查自己不準
function reviewChoice(maker) {
  const list = (id) => [['', '不用審查'], ['yes', `請 ${CODE_NAMES[otherCoder(id)]} 審查`]], c = choices('做完請誰審查', list(maker), '');
  return { ...c, get value() { return c.value; }, by: (id) => c.set(list(id)), mark: (id) => (c.value ? `\n\n${REVIEW.after(otherCoder(id))}` : '') };
}

// 分工單：每件工作選由誰做，也可以先改內容，再一起派出去
function planCard(t, plan, after, before = []) {
  const maybe = plan.tasks.filter((x) => x.maybe).length, box = el('div', 'plan'), repo = data.repos?.find((r) => r.name === plan.repo), rows = [], lines = [], note = el('p', 'note');
  let go = null;
  const count = () => { if (!go) return; const n = rows.filter((r) => r.who && !r.sent).length; go.textContent = n ? `派出這 ${n} 件` : '請先在上面選由誰做'; go.disabled = !n && !lines.length; };
  note.setAttribute('role', 'status');
  box.append(el('p', 'meta', `專案：${projectName(plan.repo, data.names)}${before.length ? `・已派出 ${before.length} 件` : ''}・這次列出 ${plan.tasks.length} 件${maybe ? `，其中 ${maybe} 件等你決定要不要做` : ''}`));
  if (plan.ask) {
    const ask = el('div', 'sent late');
    ask.append(el('b', '', '派工前要你先決定'), rich(plan.ask));
    box.append(ask, el('p', 'hint', '在下面寫下你的決定，按「只問一句」或「再討論三輪」，最後按「列出分工單」重列一張。'));
  }
  // 前面派過的也列出來，接著編號，才看得出這件是第幾件
  for (const [i, x] of before.entries()) {
    const part = el('div', 'job');
    part.append(el('b', '', `第 ${i + 1} 件：${x.title}`), el('p', 'hint', `已經派給 ${x.who}${x.state ? `・${x.state}` : ''}`));
    box.append(part);
  }
  for (const [i, job] of plan.tasks.entries()) {
    const no = before.length + i + 1, part = el('div', 'job'), text = el('textarea'), more = el('details'), check = reviewChoice(job.who), ask2 = el('p', 'ask', '做完要請另一位審查嗎？');
    const show = () => { ask2.hidden = check.box.hidden = !who.value; if (who.value) check.by(who.value); count(); };
    const who = choices(`第 ${no} 件由誰做`, [['claude-code', 'Claude Code 做'], ['codex', 'Codex 做'], ['', job.maybe ? '先不做' : '這件不做']].map(([id, name]) => [id, `${name}${id && id === job.who ? '（建議）' : ''}`]), job.maybe ? '' : job.who, () => show());
    text.rows = 8;
    text.value = taskText('', job.detail, job.done);
    text.setAttribute('aria-label', `第 ${no} 件的內容`);
    more.append(el('summary', '', '看詳細內容，也可以修改'), text);
    part.append(el('b', '', `第 ${no} 件：${job.title}`), el('p', 'ask', job.maybe ? '這件還沒派。要做的話，按一下由誰做：' : '由誰做？可以改選：'), who.box, el('p', 'hint', `建議原因：${job.why}`), ask2, check.box, more);
    rows.push({ job, text, check, lock() { who.lock(); check.lock(); text.disabled = true; }, get who() { return who.value; }, show });
    box.append(part);
  }
  const why = plan.note ? [section('為什麼這樣列、還有什麼沒列', rich(plan.note)), el('p', 'hint', '想加別的工作：到最下面的「會後派工」寫下來，再按「列出分工單」。這次沒選的，之後也能再列。')] : [];
  if (!plan.tasks.length) { box.append(...why); return box; }
  if (!repo) { box.append(el('p', 'hint', '找不到這個專案，沒辦法派工。'), ...why); return box; }
  if (!repo.isPrivate) box.append(el('p', 'sent late', '這是公開專案，派出去的內容別人也看得到，請先確認沒有私人內容。'));
  go = button('', 'button', async () => {
    const picked = rows.filter((r) => r.who && !r.sent);
    if (!picked.length && !lines.length) return;
    go.disabled = true;
    note.className = 'note'; note.textContent = '派工中…';
    let wrong = null;
    try {
      for (const r of picked) {
        const agent = AGENTS.find((a) => a.id === r.who);
        const x = await assign(repo.full, agent.name, `${r.job.title}\n\n${r.text.value.trim()}${r.check.mark(r.who)}`, getToken());
        x.isPrivate = repo.isPrivate;
        data.tasks.push(x);
        sent.set(x.repo, Date.now());
        r.sent = true; // 派出去的不會重複派
        r.lock();
        lines.push(`- [${r.job.title}](${x.url}) → ${agent.name}`);
      }
    } catch (e) { console.error(e); wrong = e; }
    try { if (!wrong) await noteDispatch(t, lines, getToken()); } catch (e) { console.error(e); wrong = e; }
    count();
    note.textContent = wrong ? `${lines.length ? `已派出 ${lines.length} 件，其他` : ''}沒有完成：${wrong.message}。再按一次會從沒完成的繼續。` : '';
    note.className = 'note bad';
    show();
    if (!wrong) after();
  });
  box.append(go, el('p', 'hint', `${plan.tasks.length > 1 ? '兩件都給同一位時，會一件一件做。' : ''}做完會舉手，你按「可以」才會上線。`), note, ...why);
  for (const r of rows) r.show();
  return box;
}

// 會議室：像聊天室。規則在 rules.js，順序由派工程式控制
function openRoom(t) {
  const chat = el('div', 'chat'), state = el('p', 'hint'), done = t.status === 'done';
  state.setAttribute('role', 'status');
  const nodes = [chat, state];
  let setProject = () => {};
  if (!done) {
    nodes.push(writer(t.id, '說說你的想法，或問下一個問題', [
      ...[['再討論三輪', 'button', `${FULL}\n`], ['只問一句', '', '']].map(([text, cls, mark]) => ({ text, cls, run: async (w) => { await reply(t, mark + w, getToken()); sent.set(t.repo, Date.now()); wait = true; await draw(); return ''; } })),
      { text: '結束會議', empty: true, run: async (w) => { await reply(t, w || '會議結束，謝謝大家。', getToken(), true); sent.set(t.repo, Date.now()); t.status = 'done'; await draw(); nodes[2].hidden = true; return ''; } },
    ]), el('p', 'hint', '「再討論三輪」約 3 到 4 分鐘；「只問一句」每人回答一次，寫 @ChatGPT、@Claude 或 @Gemini 就只問那一位。討論中送出的話，會排在後面處理。'));
  }
  {
    const { pick, chosen } = projectPick('選擇專案…'), tip = el('p', 'note'), want = el('textarea'), key = `plan/${t.id}`;
    tip.setAttribute('role', 'status');
    want.rows = 3;
    want.value = drafts.get(key) || '';
    want.placeholder = '想加的工作或要求（可以不寫）';
    want.setAttribute('aria-label', want.placeholder);
    want.addEventListener('input', () => drafts.set(key, want.value));
    const ask = button('列出分工單', '', async () => {
      if (demo) return;
      if (!chosen()) { tip.textContent = '請先選專案。'; tip.className = 'note bad'; return; }
      ask.disabled = true;
      try { await reply(t, `${projectMark(chosen().name)}${PLAN.mark}\n${want.value.trim() ? `我的決定：${want.value.trim()}\n\n請照我的決定和目前的討論列出分工單。` : '請照目前的討論列出分工單。'}`, getToken()); drafts.delete(key); want.value = ''; sent.set(t.repo, Date.now()); tip.textContent = ''; wait = true; await draw(); } catch (e) { tip.textContent = `沒有送出：${e.message}`; tip.className = 'note bad'; } finally { ask.disabled = false; }
    });
    setProject = (name) => { const r = data.repos?.find((x) => x.name === name); if (r && !pick.value) pick.value = r.full; }; // 帶入上次選的專案
    nodes.push(section('會後派工', el('p', 'hint', '把討論結果交給 Claude Code 或 Codex 做。會先列出分工單，一次最多兩件，由誰做給你選。還沒決定的事也會列出來讓你選。會議結束後也可以列，不會重新開會。'), pick, want, ask, tip));
  }
  const more = el('p', 'links');
  if (t.record) more.append(link(t.record, '會議紀錄'));
  if (t.url) more.append(link(t.url, '在 GitHub 看'));
  nodes.push(more);
  openDialog(t.title, ...nodes);
  openedTask = t;
  if (demo) { chat.append('這裡會顯示大家的討論。'); return; }
  chat.append(el('p', 'hint', '讀取中…'));
  let count = -1, seen = '', busy = false, wait = false, late = false; // late：會議結束後正在列分工單
  const cards = new Map(); // 分工單只畫一次，選到一半不會被更新洗掉
  const statusOf = (url) => data.tasks.find((x) => x.url === url);
  const sentOut = (list) => list.filter((x) => x.who === '派工').flatMap((x) => [...x.text.matchAll(/^- \[(.+)\]\((https:[^)]+)\) → (.+)$/gm)].map(([, title, url, who]) => { const s = statusOf(url)?.status; return { title, who, state: s ? STATUS[s].text : '' }; }));
  const bubble = ({ who, text, at, full, no, project }, i, list) => {
    const a = AGENTS.find((x) => x.name === who), d = el('div', who === 'Angus' ? 'say mine' : 'say'), name = el('b', '', who || '會議內容');
    if (a) { name.style.color = a.color; d.style.borderColor = a.color; }
    const head = el('p', 'hint'); head.append(name, `・${when(at)}`); if (full) head.append(el('span', 'flag', '三輪討論'));
    if (project) head.append(el('span', 'flag', `專案：${projectName(project.repo, data.names)}${project.direct ? '・直接派' : ''}`));
    d.append(head);
    if (who === '派工') {
      for (const line of text.split('\n').filter(Boolean)) {
        const x = statusOf(/\((https:[^)]+)\)/.exec(line)?.[1]), p = el('p', `s-${x?.status || ''}`);
        if (x) p.append(button(x.title, 'title', () => openTask(x)), ` ${AGENTS.find((a) => a.id === x.agent)?.name || ''}・`, el('b', 'tag', STATUS[x.status].text)); else p.append(...withLinks(line));
        d.append(p);
      }
      return d;
    }
    const made = no === PLAN.no ? unpackPlan(text) : null;
    if (made?.plan && !list.slice(i + 1).some((x) => x.who === '派工' || x.no === PLAN.no)) {
      if (!cards.has(at)) cards.set(at, planCard(t, made.plan, draw, sentOut(list)));
      d.append(cards.get(at));
      if (!made.plan.tasks.length) d.append(rich(made.text));
    } else d.append(rich(made ? made.text : text));
    return d;
  };
  async function draw() {
    if (busy) return;
    busy = true;
    try {
      const r = await loadReport(t, getToken());
      const list = [{ who: r.fromWeb ? 'Angus' : '', text: r.body, at: r.at }, ...r.comments.map((c) => ({ ...c, who: c.mine ? 'Angus' : c.who }))].filter((x) => x.text.trim());
      for (const x of list) if (x.who !== 'Angus') Object.assign(x, splitRound(x.text));
      const asked = list.some((x) => x.who === 'Angus'), next = nextUp(list);
      for (const x of list) if (x.who === 'Angus') { x.full = x.text.includes(FULL); x.project = projectOf(x.text); x.text = clean(x.text); if (x.project) setProject(x.project.repo); }
      if (r.talking) wait = false;
      const live = r.closed ? next?.no === PLAN.no : (r.talking || wait) && asked;
      late = r.closed && live;
      const now = !next ? '準備中…' : `${next.no ? `${stageName(next.no)}：` : ''}${next.no === PLAN.no ? '正在整理…' : next.together ? '大家正在各自寫，互相看不到…' : `${MEMBERS[next.agent]} 正在想…`}`;
      state.textContent = r.closed && !live ? '會議已經結束。' : !live ? (asked ? '輪到你說話。' : '') : Date.now() - Date.parse(list.at(-1).at) > 300e3 ? '等了一陣子還沒有人說話。請確認家裡電腦有開機。' : now;
      state.classList.toggle('thinking', !!live);
      const now2 = list.filter((x) => x.who === '派工').flatMap((x) => [...x.text.matchAll(/\((https:[^)]+)\)/g)].map((m) => statusOf(m[1])?.status)).join();
      if (list.length !== count || now2 !== seen) {
        const first = count < 0, more = list.length !== count; count = list.length; seen = now2;
        chat.replaceChildren(...list.flatMap((x, i) => [...(x.no && x.no !== list[i - 1]?.no ? [el('h3', 'round', stageName(x.no))] : []), bubble(x, i, list)]));
        // 停在最新一則的開頭，長的發言才不用往回捲
        if (first ? list.length > 1 : more) {
          state.scrollIntoView({ block: 'nearest' });
          const top = chat.lastElementChild.getBoundingClientRect().top - $('dialog').getBoundingClientRect().top - 12;
          if (top < 0) $('dialog').scrollTop += top;
        }
      }
    } catch (e) { console.error(e); state.textContent = `讀不到內容：${e.message}`; } finally { busy = false; }
  }
  draw();
  {
    const timer = setInterval(() => {
      if (openedTask !== t || !$('dialog').open) { clearInterval(timer); return; }
      if (!document.hidden && (t.status !== 'done' || late)) draw();
    }, 6000);
  }
}

// 交代新工作。做專案的兩位要選專案，其他人記在放白板的私人儲存庫
function newWork(a) {
  const coder = CODERS.includes(a.id), nodes = [], check = coder && reviewChoice(a.id);
  let pick = null;
  if (coder) {
    const p = projectPick('選擇專案…');
    pick = p.pick;
    const warn = el('p', 'hint');
    pick.addEventListener('change', () => { const r = p.chosen();
      warn.textContent = !r ? '' : `送出後會自動開工。${r.isPrivate === false ? '這個專案是公開的，你寫的內容別人也看得到。' : ''}`;
    });
    nodes.push(pick, warn, el('p', 'ask', '做完要請另一位審查嗎？'), check.box);
  }
  if (a.id === 'gemini') nodes.push(el('p', 'hint', '內容會送到 Google，不要寫公司資料、個人資料或密碼。'));
  nodes.push(writer(`new/${a.id}`, `要請 ${a.name} 做什麼？`, [{ text: '送出', cls: 'button', run: async (w) => {
    if (coder && !pick.value) throw new Error('請先選專案');
    const full = coder ? pick.value : boardRepo(data.board);
    const t = await assign(full, a.name, w + (coder ? check.mark(a.id) : ''), getToken());
    t.isPrivate = data.repos.find((r) => r.full === full)?.isPrivate !== false;
    sent.set(t.repo, Date.now());
    if (isAuto(t.repo, a.id)) { data.tasks.push(t); drafts.delete(`new/${a.id}`); openTask(t, true); return ''; }
    if (a.id === 'claude-code') return '已送出。下次你在家裡電腦對 Claude Code 說話時，它會讀到。';
    return `已記成工作單。${a.name} 不會自己開始，請打開 App ${await copy(w) ? '貼上（已經幫你複製好了）' : '告訴它內容'}。`;
  } }]));
  if (coder) nodes.push(button('寫專案簡報，拿去開會討論', '', () => openBrief(a.id)));
  return section('交代新工作', ...nodes);
}

// 專案簡報：要討論自己的專案時，先請寫程式的 AI 寫一份現況。會議裡的 AI 看不到專案，只看得到 Angus 貼進去的
function openBrief(by = 'claude-code') {
  const { pick, chosen } = projectPick('選擇專案…'), who = el('select'), warn = el('p', 'hint');
  who.setAttribute('aria-label', '由誰寫');
  who.append(...CODERS.map((id) => new Option(`請 ${AGENTS.find((a) => a.id === id).name} 寫`, id)));
  who.value = by;
  pick.addEventListener('change', () => { warn.textContent = chosen()?.isPrivate === false ? '這個專案是公開的，寫好的簡報別人也看得到。' : ''; });
  openDialog('寫專案簡報', el('p', 'hint', '選專案、寫下想討論的題目就好，要怎麼寫已經幫你交代好了。只會看專案，不會改。寫好會舉手，你看過再帶去會議室。'), pick, who, warn, writer('brief/new', '想和他們討論什麼？例如：首頁太亂，怎麼改比較好找', [{ text: '請他寫簡報', cls: 'button', run: async (w) => {
    const repo = chosen(), agent = AGENTS.find((a) => a.id === who.value);
    if (!repo) throw new Error('請先選專案');
    const t = await assign(repo.full, agent.name, briefText(w, !repo.isPrivate), getToken());
    t.isPrivate = repo.isPrivate;
    sent.set(t.repo, Date.now());
    data.tasks.push(t);
    drafts.delete('brief/new');
    show();
    openTask(t, true);
    return '';
  } }]));
}
// 放進會議室的輸入框，不會自動送出。有會議正在開就放進那一場
function bringToMeeting(text) {
  const now = data.tasks.filter((t) => t.isMeeting && t.status !== 'done'), key = now.length === 1 ? now[0].id : 'meeting/new', old = drafts.get(key)?.trim();
  if (!old?.includes(text)) drafts.set(key, old ? `${old}\n\n${text}` : text);
  openMeeting();
  $('dialog').querySelector('.writer textarea')?.scrollIntoView({ block: 'center' });
}

function openPerson(id) {
  const p = people.find((x) => x.id === id);
  if (!p) return;
  if (id === 'angus') { goManager(); return; }
  if (p.mode === 'meeting') { openMeeting(); return; }
  const open = p.tasks.filter((t) => t.status !== 'done'), done = p.tasks.filter((t) => t.status === 'done');
  if (open.length === 1) { openTask(open[0]); return; }
  const agent = AGENTS.find((a) => a.name === p.name), nodes = [], list = el('ul', 'tasks');
  if (open.length) { fill(list, open); nodes.push(el('p', 'hint', '點標題看回報和回覆。'), list); }
  else nodes.push(el('p', 'empty', '現在沒有工作。'));
  if (CODERS.includes(agent.id) || data.board || demo) nodes.push(newWork(agent));
  nodes.push(apps(agent.id, null));
  if (done.length) { const old = el('ul', 'tasks'); fill(old, done); nodes.push(section('最近完成', old)); }
  openDialog(p.project ? `${p.project}・${p.name}` : p.name, ...nodes);
}

function openMeeting() {
  const meetings = sortTasks(data.tasks.filter((t) => t.isMeeting)), now = meetings.filter((t) => t.status !== 'done');
  if (now.length === 1) { openTask(now[0]); return; }
  const nodes = [];
  const { pick, chosen } = projectPick('純討論，不派工'), how = el('select'), why = el('p', 'hint');
  how.setAttribute('aria-label', '怎麼派工');
  how.append(new Option('我看過再派，由誰做給我選', ''), new Option('討論完直接派，照他們建議的人選', 'direct'));
  const sync = () => {
    const r = chosen();
    how.hidden = !r || !r.isPrivate;
    if (how.hidden) how.value = '';
    why.textContent = !r ? '' : !r.isPrivate ? '這是公開專案，分工單要你看過才派。' : how.value ? '還有事要你決定時，會停下來等你。' : '三輪討論結束後會列出分工單，你選好人再派。';
  };
  pick.addEventListener('change', sync); how.addEventListener('change', sync); sync();
  if (data.board || demo) nodes.push(section('開新會議', el('p', 'hint', '三輪討論：先各自寫看法，再互相檢查，最後各自結論，約 3 到 4 分鐘。小問題用「只問一句」，比較省額度。'), el('p', 'hint', '內容會送到三家公司，不要寫公司資料、個人資料或密碼。'), el('p', 'hint', '他們看不到你的專案。要討論專案，先請 Claude Code 或 Codex 寫一份簡報。'), button('寫專案簡報', '', () => openBrief()), el('p', 'hint', '討論完要派工給 code 嗎？'), pick, how, why, writer('meeting/new', '想討論什麼？', [['開始三輪討論', 'button', `${FULL}\n`], ['只問一句', '', '']].map(([text, cls, mark]) => ({ text, cls, run: async (w) => {
    const t = await assign(boardRepo(data.board), '會議', `${chosen() ? projectMark(chosen().name, how.value === 'direct') : ''}${mark}${w}`, getToken());
    sent.set(t.repo, Date.now());
    data.tasks.push(t);
    drafts.delete('meeting/new');
    show();
    openRoom(t);
    return '';
  } })))), button('看會議議事規則', '', openRules));
  const list = el('ul', 'tasks');
  if (meetings.length) { fill(list, meetings); nodes.push(section(now.length ? '會議' : '最近開過的會', list)); }
  openDialog('會議室', ...nodes, link((data.board && linkAfter(data.board.body, '會議資料夾')) || DRIVE, '打開「AI 辦公室」資料夾', 'button'));
}

function openRules() {
  const list = (tag, items) => { const l = el(tag, 'rules'); l.append(...items.map((x) => (typeof x === 'string' ? el('li', '', x) : x))); return l; };
  const rounds = ROUNDS.map((r) => { const li = el('li'); li.append(el('b', '', r.name), el('br'), r.about, el('br'), el('span', 'hint', r.blind ? '順序：三位同時' : `順序：${r.order.map((id) => MEMBERS[id]).join(' → ')}`)); return li; });
  openDialog('會議議事規則', section('出一題，自動跑完三輪', list('ol', rounds)), section('會後派工', list('ul', AFTER)), section('程式會做到的', list('ul', CONTROL)), section('每一位都要遵守', list('ul', MANNERS)), el('p', 'hint', '這就是會議室實際執行的規則。要修改，請到 Claude Code 對話說。'));
}

// 工作日誌：預設今天；可以翻到任何一天，或搜尋以前的工作和對話。紀錄都在各專案的工作單裡，不會過期
let history = null;
async function readHistory() {
  if (history && Date.now() - history.read < 300e3) return history;
  history = { ...(await loadHistory(getToken(), data.repos)), read: Date.now() };
  return history;
}
function openToday(day = dayOf(Date.now()), words = '') {
  const today = dayOf(Date.now()), rows = el('ul', 'today'), sum = el('p', 'meta'), back = () => { const w = find.value.trim(); openToday(date.value, w && shown === w ? w : ''); };
  const date = el('input'), find = el('input'), prev = button('前一天', '', () => show1(shiftDay(date.value, -1))), next = button('後一天', '', () => show1(shiftDay(date.value, 1)));
  let turn = 0, shown = '';
  sum.setAttribute('role', 'status');
  date.type = 'date'; date.max = today; date.setAttribute('aria-label', '日期');
  date.addEventListener('change', () => { if (date.value) show1(date.value > today ? today : date.value); });
  find.type = 'search'; find.placeholder = '搜尋以前的工作和對話'; find.setAttribute('aria-label', find.placeholder);
  const draw = (list, time) => rows.replaceChildren(...list.map(({ task: t, at, part }) => {
    const li = el('li', `s-${t.status}`), box = el('div'), meta = el('p', 'meta');
    meta.append(el('b', 'tag', STATUS[t.status].text), t.isMeeting ? ' 會議室' : ` ${AGENTS.find((a) => a.id === t.agent)?.name || '未指派'}・${projectName(t.repo, data.names)}`);
    box.append(button(t.title, 'title', () => { openTask(data.tasks.find((x) => x.id === t.id) || t); $('dialogBody').prepend(button('回到工作日誌', '', back)); }), meta);
    if (part) box.append(el('p', 'hint', part));
    li.append(el('time', '', time(new Date(at))), box);
    return li;
  }));
  const old = async (pick) => {
    const mine = ++turn;
    rows.replaceChildren(); sum.textContent = demo ? '示範畫面沒有以前的紀錄。' : '讀取中…';
    if (demo) return null;
    try { const h = await readHistory(); return mine === turn ? { list: pick(h.list), miss: h.failed.length ? `（${h.failed.length} 個專案讀不到）` : '' } : null; } catch (e) { console.error(e); if (mine === turn) sum.textContent = `讀不到以前的紀錄：${e.message}`; return null; }
  };
  async function show1(d) {
    date.value = d; next.disabled = d >= today; shown = '';
    const [y, m, n] = d.split('-').map(Number), title = new Date(y, m - 1, n).toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
    let list, miss = '';
    if (d === today) { turn++; const at = (t) => t.closed || t.updated; list = data.tasks.filter((t) => at(t) && dayOf(at(t)) === d).map((t) => ({ task: t, at: at(t) })).sort((a, b) => (a.at < b.at ? 1 : -1)); } else {
      const r = await old((h) => onDay(h, d));
      if (!r) return;
      ({ list, miss } = r);
    }
    const count = (f) => list.filter((x) => f(x.task)).length;
    sum.textContent = list.length ? `${title}・完成 ${count((t) => t.status === 'done')} 件，進行中 ${count((t) => t.status !== 'done' && !NEEDS_ANGUS.has(t.status))} 件，等你 ${count((t) => NEEDS_ANGUS.has(t.status))} 件${miss}` : `${title}・沒有工作紀錄。${miss}`;
    draw(list, (x) => x.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false }));
  }
  async function look() {
    const w = find.value.trim();
    if (!w) { show1(date.value); return; }
    const r = await old((h) => search(h, w));
    if (!r) return;
    shown = w;
    sum.textContent = `「${w}」找到 ${r.list.length} 件${r.list.length > 50 ? '，先列出最近的 50 件' : ''}${r.miss}`;
    draw(r.list.slice(0, 50), (x) => x.toLocaleDateString('zh-TW', { year: '2-digit', month: 'numeric', day: 'numeric' }));
  }
  const days = el('div', 'days'), form = el('form', 'days'), go = el('button', '', '搜尋');
  days.append(prev, date, next);
  form.append(find, go);
  form.addEventListener('submit', (e) => { e.preventDefault(); look(); });
  openDialog('工作日誌', form, days, sum, rows, el('p', 'hint', '點標題看完整內容。紀錄會一直保存，可以用日期或關鍵字找。'));
  find.value = words;
  if (words) { date.value = day; next.disabled = day >= today; look(); } else show1(day);
}

function openBoard() {
  const b = data.board;
  if (!b) { openDialog('注意事項', el('p', 'empty', '還沒有白板。請在私人儲存庫開一張加上「白板」標籤的工作單，內容就會出現在這裡。')); return; }
  const text = el('div');
  const edit = el('details');
  const draw = () => {
    text.replaceChildren(rich(b.body));
    edit.replaceChildren(el('summary', '', '修改或刪除內容'), writer('board/all', '白板全部內容', [{ text: '儲存修改', cls: 'button', run: async (w) => { b.body = await saveBoard(b, w, getToken()); setTimeout(draw, 1500); return '已儲存。'; } }], b.body));
  };
  draw();
  const add = writer('board/add', '輸入新的注意事項，一行一條', [{ text: '新增', cls: 'button', run: async (w) => { b.body = await addToBoard(b, w, getToken()); drafts.delete('board/all'); draw(); return '已新增，手機和電腦都會看到。'; } }]);
  openDialog(b.title, text, section('新增一條', add), edit);
}

function openSettings() {
  $('token').value = '';
  $('tokenError').textContent = '';
  $('tokenState').textContent = getToken() ? '這台裝置已經存有金鑰。' : '這台裝置還沒有金鑰。';
  $('removeToken').hidden = !getToken();
  $('settings').showModal();
}

// 點小視窗外面就關掉。按下和放開都在外面才算，選字拖出去不會誤關；沒送出的字會留著
for (const d of document.querySelectorAll('dialog')) {
  const outside = (e) => { const r = d.getBoundingClientRect(); return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
  let down = false;
  d.addEventListener('pointerdown', (e) => { down = outside(e); });
  d.addEventListener('click', (e) => { if (down && outside(e)) d.close(); down = false; });
}

const update = () => checkUpdate({ busy: () => !!document.querySelector('dialog[open]') });
$('refresh').addEventListener('click', () => { refresh(); update(); });
$('meetingRoom').addEventListener('click', openMeeting);
$('whiteboard').addEventListener('click', openBoard);
$('rulesBoard').addEventListener('click', openRules);
$('todayBoard').addEventListener('click', () => { if (data) openToday(); });
$('managerRoom').addEventListener('click', goManager);
for (const b of document.querySelectorAll('[data-settings]')) b.addEventListener('click', openSettings);
for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', () => b.closest('dialog').close());
$('tokenForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const t = $('token').value.trim();
  if (!/^github_pat_\w{20,}$/.test(t)) { $('tokenError').textContent = '格式不對。請貼上 github_pat_ 開頭的細部權限金鑰。'; return; }
  setToken(t);
  $('token').value = '';
  $('settings').close();
  changeToken();
});
$('removeToken').addEventListener('click', () => { clearToken(); $('settings').close(); changeToken(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !demo && Date.now() - lastOk > EVERY) refresh(); });
setInterval(quick, 15e3);
setInterval(() => { if (!document.hidden) { update(); if (!demo) refresh(); } }, EVERY);
update();

refresh();
createScene({ canvas: $('canvas'), overlay: $('overlay'), onPerson: openPerson }).then((s) => {
  scene = s;
  $('sceneLoading').remove();
  if (data) show();
  // 手機直拿時畫面比螢幕寬，先捲到最需要注意的角色
  const box = $('scene'), who = people.find((p) => p.mode === 'waiting');
  box.scrollLeft = (who ? s.xOf(who.id) : 0.5) * box.scrollWidth - box.clientWidth / 2;
}).catch((e) => { console.error(e); $('sceneLoading').textContent = `辦公室畫面載入失敗：${e.message}`; });
