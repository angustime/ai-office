import { AGENTS, STATUS, NEEDS_ANGUS, officePeople, projectName, sortTasks, mainLink, linkAfter } from './status.js';
import { getToken, setToken, clearToken, loadOffice, demoOffice } from './github.js';
import { createScene } from './scene.js';
import { checkUpdate } from './update.js';

const EVERY = 2 * 60e3;
const DRIVE = 'https://drive.google.com/drive/search?q=' + encodeURIComponent('AI 辦公室');
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const link = (href, text, cls) => { const a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };

let data = null, people = [], scene = null, demo = false, loading = false, lastOk = 0, generation = 0;

function taskItem(t) {
  const li = el('li', `task s-${t.status}`);
  const agent = AGENTS.find((a) => a.id === t.agent);
  const meta = el('p', 'meta');
  meta.append(el('b', 'tag', STATUS[t.status].text), ` ${agent ? agent.name : '未指派'}・${projectName(t.repo, data.names)}・${t.kind}`);
  const href = mainLink(t);
  const links = el('p', 'links');
  for (const [url, text] of [[t.chat, 'AI 對話'], [t.record, '會議紀錄'], [t.url, 'GitHub']]) if (url && url !== href) links.append(link(url, text));
  li.append(href ? link(href, t.title, 'title') : el('span', 'title', t.title), meta);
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
  const full = scene?.setPeople(people) || [];
  $('full').hidden = !full.length;
  $('full').textContent = `辦公桌坐滿了，這些專案只列在清單：${full.map((p) => p.project).join('、')}`;
  scene?.setBoard(boardLines());
}

const plain = (s) => s.replace(/^\s*(#{1,6}|[-*+]|\d+\.|>)\s+/, '').replace(/^\[[ x]\]\s*/, '').replace(/[*`]/g, '').trim();
function boardLines() {
  if (!data.board) return ['注意事項', '（還沒有內容）'];
  return [data.board.title, ...data.board.body.split('\n').map(plain).filter((l) => l && !/https?:/.test(l))].slice(0, 9);
}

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

function changeToken() { generation++; lastOk = 0; refresh(); }

function openDialog(title, ...nodes) {
  $('dialogTitle').textContent = title;
  $('dialogBody').replaceChildren(...nodes);
  $('dialog').showModal();
}

function goManager() {
  $('manager').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('manager').focus({ preventScroll: true });
}

function openPerson(id) {
  const p = people.find((x) => x.id === id);
  if (!p) return;
  if (id === 'angus') { goManager(); return; }
  const list = el('ul', 'tasks');
  fill(list, p.tasks, p.mode === 'meeting' ? '正在會議室討論。' : '現在沒有工作。');
  openDialog(p.project ? `${p.project}・${p.name}` : p.name, list, link(p.chat, `打開 ${p.name}`, 'button'));
}

function openMeeting() {
  const list = el('ul', 'tasks');
  fill(list, sortTasks(data.tasks.filter((t) => t.isMeeting)), '目前沒有會議。');
  openDialog('會議室', list, link((data.board && linkAfter(data.board.body, '會議資料夾')) || DRIVE, '打開「AI 辦公室」資料夾', 'button'));
}

function openBoard() {
  const b = data.board;
  if (!b) { openDialog('注意事項', el('p', 'empty', '還沒有白板。請在私人儲存庫開一張加上「白板」標籤的工作單，內容就會出現在這裡。')); return; }
  const text = el('div', 'board');
  for (const line of b.body.split('\n')) {
    if (!line.trim()) continue;
    text.append(el(/^\s*#{1,6}\s/.test(line) ? 'h3' : 'p', /^\s*([-*+]|\d+\.)\s/.test(line) ? 'li' : '', plain(line)));
  }
  const nodes = [text];
  if (b.url) nodes.push(link(b.url, '到 GitHub 編輯', 'button'), el('p', 'hint', '在 GitHub 存檔後，手機和電腦重新整理就會看到新內容。'));
  openDialog(b.title, ...nodes);
}

const update = () => checkUpdate({ busy: () => !!document.querySelector('dialog[open]') });
$('refresh').addEventListener('click', () => { refresh(); update(); });
$('meetingRoom').addEventListener('click', openMeeting);
$('whiteboard').addEventListener('click', openBoard);
$('managerRoom').addEventListener('click', goManager);
for (const b of document.querySelectorAll('[data-settings]')) b.addEventListener('click', () => { $('token').value = ''; $('tokenError').textContent = ''; $('tokenState').textContent = getToken() ? '這台裝置已經存有金鑰。' : '這台裝置還沒有金鑰。'; $('removeToken').hidden = !getToken(); $('settings').showModal(); });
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
