import { AGENTS, CODERS, STATUS, NEEDS_ANGUS, officePeople, projectName, sortTasks, linkAfter } from './status.js';
import { getToken, setToken, clearToken, loadOffice, demoOffice, loadReport, reply, addToBoard, saveBoard, assign, boardRepo } from './github.js';
import { qr } from './qr.js';
import { PREVIEW_PORT, isAuto } from './auto.js';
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

function taskItem(t) {
  const li = el('li', `task s-${t.status}`);
  const agent = AGENTS.find((a) => a.id === t.agent);
  const meta = el('p', 'meta');
  meta.append(el('b', 'tag', STATUS[t.status].text), ` ${agent ? agent.name : '未指派'}・${projectName(t.repo, data.names)}・${t.kind}`);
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
  fill($('active'), tasks.filter((t) => ['working', 'meeting', 'todo', 'off'].includes(t.status)), '目前沒有進行中的工作。');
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
  const only = new Set(data.tasks.filter((t) => t.status === 'working' && isAuto(t.repo, t.agent)).map((t) => t.repo));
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
  if (!openedTask || !$('dialog').open) return;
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
  area.rows = 4;
  area.value = drafts.get(key) ?? value;
  area.setAttribute('aria-label', label);
  area.placeholder = label;
  area.addEventListener('input', () => drafts.set(key, area.value));
  note.setAttribute('role', 'status');
  const say = (text, bad) => { note.textContent = text; note.classList.toggle('bad', !!bad); };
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
      say(done);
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
async function openTask(t) {
  const agent = AGENTS.find((a) => a.id === t.agent), project = projectName(t.repo, data.names);
  const report = el('div', '', '讀取中…');
  let changed = false;
  const send = async (words, close) => {
    const text = words || '看過了，可以。';
    await reply(t, text, getToken(), close);
    sent.set(t.repo, Date.now());
    if (close) return changed ? '已送出。家裡電腦會再測試一次，處理完會在這裡留言。' : '已送出，這件標成完成。';
    if (isAuto(t.repo, t.agent)) return `已送出。家裡電腦開著的話，${agent.name} 大約半分鐘內會接著做，做完會舉手。`;
    const auto = t.agent === 'claude-code';
    const copied = await copy(`【${project}】${t.title}\nAngus 的回覆：${text}\n工作單：${t.url}`);
    if (auto) return '已送出。下次你在家裡電腦的 Claude Code 對這個專案說話（例如「繼續」），它會自己讀到。';
    return `已存進工作單。${agent?.name || 'AI '}還不能自動開工，請打開 App ${copied ? '貼上（已經幫你複製好了）' : '告訴它「看工作單的回覆」'}。`;
  };
  const actions = [{ text: '送出回覆', cls: 'button', run: (w) => send(w, false) }];
  if (t.kind !== 'PR') actions.push({ text: '可以，這件完成', empty: true, run: (w) => send(w, true) });
  const nodes = [el('p', 'meta', `${STATUS[t.status].text}・${agent ? agent.name : '未指派'}・${project}`), section('回報內容', report)];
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
    const last = r.comments.findLast((c) => !c.mine);
    const entry = (c) => { const d = el('div', c.mine ? 'entry mine' : 'entry'); d.append(el('p', 'hint', `${c.mine ? '你的回覆' : '回報'}・${when(c.at)}`), rich(c.text)); return d; };
    const rest = r.comments.filter((c) => c !== last);
    const show = last && new RegExp(`^預覽：(http://[a-z0-9_.-]+\\.localhost:${PREVIEW_PORT}/)$`, 'm').exec(last.text), then = last && /^- 按「可以」後：(.)/m.exec(last.text);
    if (show) last.text = last.text.replace(show[0], '');
    changed = !!then && t.status !== 'done';
    report.replaceChildren(last ? entry(last) : r.body.trim() ? rich(r.body) : el('p', 'empty', '還沒有回報內容。'));
    if (t.status === 'working') report.prepend(el('p', 'hint', '正在做你交代的事，做完會舉手，這裡會自動更新。'));
    if (show && t.status !== 'done') report.append(link(show[1], '先看改好的樣子', 'button'), el('p', 'hint', '預覽只有家裡這台電腦打得開。'));
    if (changed) {
      const ok = [...$('dialogBody').querySelectorAll('.writer button')].find((b) => b.textContent === '可以，這件完成');
      if (ok && openedTask === t) ok.textContent = then[1] === '存' ? '可以，存好並完成' : '可以，上線並完成';
    }
    if (last && (rest.length || r.body.trim())) {
      const old = el('details');
      old.append(el('summary', '', '之前的內容'), ...(r.body.trim() ? [rich(r.body)] : []), ...rest.map(entry));
      report.append(old);
    }
  } catch (e) { console.error(e); report.replaceChildren(el('p', 'bad', `讀不到內容：${e.message}`)); }
}

// 交代新工作。做專案的兩位要選專案，其他人記在放白板的私人儲存庫
function newWork(a) {
  const coder = CODERS.includes(a.id), nodes = [];
  let pick = null;
  if (coder) {
    const notes = data.board?.api && boardRepo(data.board);
    pick = el('select');
    pick.setAttribute('aria-label', '專案');
    pick.append(new Option('選擇專案…', ''));
    const list = data.repos.filter((r) => r.full !== notes).map((r) => ({ ...r, label: projectName(r.name, data.names) })).sort((x, y) => x.label.localeCompare(y.label, 'zh-TW'));
    for (const r of list) pick.append(new Option(r.label, r.full));
    const warn = el('p', 'hint');
    pick.addEventListener('change', () => { const r = list.find((x) => x.full === pick.value);
      warn.textContent = !r ? '' : `送出後會自動開工。${r.isPrivate === false ? '這個專案是公開的，你寫的內容別人也看得到。' : ''}`;
    });
    nodes.push(pick, warn);
  }
  if (a.id === 'gemini') nodes.push(el('p', 'hint', '內容會送到 Google，不要寫公司資料、個人資料或密碼。'));
  nodes.push(writer(`new/${a.id}`, `要請 ${a.name} 做什麼？`, [{ text: '送出', cls: 'button', run: async (w) => {
    if (coder && !pick.value) throw new Error('請先選專案');
    const full = coder ? pick.value : boardRepo(data.board);
    await assign(full, a.name, w, getToken());
    sent.set(full.split('/')[1], Date.now());
    if (isAuto(full.split('/')[1], a.id)) return `已送出。家裡電腦開著的話，${a.name} 大約半分鐘內會開始做，做完會舉手。`;
    if (a.id === 'claude-code') return '已送出。下次你在家裡電腦對 Claude Code 說話時，它會讀到。';
    return `已記成工作單。${a.name} 不會自己開始，請打開 App ${await copy(w) ? '貼上（已經幫你複製好了）' : '告訴它內容'}。`;
  } }]));
  return section('交代新工作', ...nodes);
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
  const list = el('ul', 'tasks');
  fill(list, meetings, '目前沒有會議。');
  openDialog('會議室', list, link((data.board && linkAfter(data.board.body, '會議資料夾')) || DRIVE, '打開「AI 辦公室」資料夾', 'button'));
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

const update = () => checkUpdate({ busy: () => !!document.querySelector('dialog[open]') });
$('refresh').addEventListener('click', () => { refresh(); update(); });
$('meetingRoom').addEventListener('click', openMeeting);
$('whiteboard').addEventListener('click', openBoard);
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
