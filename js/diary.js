// 工作日誌：挑出某一天有動靜的工作，或搜尋以前的內容。純計算，方便測試。
import { clean, unpackPlan } from './rules.js';

const two = (n) => String(n).padStart(2, '0');
export const dayOf = (at) => { const d = new Date(at); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
export const shiftDay = (day, n) => { const [y, m, d] = day.split('-').map(Number); return dayOf(new Date(y, m - 1, d + n, 12)); };

// 那一天開的、有人說話的、完成的工作，最後一次動靜的時間排在前面
export function onDay(list, day) {
  return list.map((x) => ({ task: x.task, at: [...x.notes.map((n) => n.at), x.closed].filter((at) => at && dayOf(at) === day).sort().at(-1) }))
    .filter((x) => x.at).sort((a, b) => (a.at < b.at ? 1 : -1));
}

// 給人看的文字：去掉給程式看的記號和網址
const plain = (s) => unpackPlan(clean(s)).text.replace(/\[([^\]]*)\]\(https?:[^)]*\)/g, '$1').replace(/【第[一二三]輪】|【分工單】/g, ' ').replace(/[*`#]/g, '').replace(/\s+/g, ' ').trim();
// 每個字詞都要出現在同一件工作裡（標題、內容或留言）。附上找到的那一段
export function search(list, words) {
  const keys = words.toLowerCase().split(/\s+/).filter(Boolean);
  if (!keys.length) return [];
  const found = [];
  for (const x of list) {
    const notes = x.notes.map((n) => ({ at: n.at, text: plain(n.text) })), all = [x.task.title, ...notes.map((n) => n.text)].join('\n').toLowerCase();
    if (!keys.every((k) => all.includes(k))) continue;
    const score = (n) => keys.filter((k) => n.text.toLowerCase().includes(k)).length, hit = notes.reduce((a, b) => (score(b) >= score(a) ? b : a)); // 符合最多字詞的那一段，一樣多就選後面的，通常是結論
    const i = Math.max(0, hit.text.toLowerCase().indexOf(keys.find((k) => hit.text.toLowerCase().includes(k)) || keys[0])), from = Math.max(0, i - 24);
    found.push({ task: x.task, at: hit.at, part: `${from ? '…' : ''}${hit.text.slice(from, i + 66)}${hit.text.length > i + 66 ? '…' : ''}` });
  }
  return found.sort((a, b) => (a.at < b.at ? 1 : -1));
}
