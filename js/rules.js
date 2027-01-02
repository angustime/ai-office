// 會議議事規則。網頁的白板和 scripts/worker.mjs 都讀這一份：看到的規則就是實際執行的規則。
export const MEMBERS = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' };
export const FULL = '【三輪討論】';
export const ROUNDS = [
  { no: 1, mark: '【第一輪】', name: '第一輪・各自看法', order: ['claude', 'chatgpt', 'gemini'], blind: true, about: '同時寫，互相看不到，寫完一起公開。' },
  { no: 2, mark: '【第二輪】', name: '第二輪・互相檢查', order: ['chatgpt', 'gemini', 'claude'], about: '指出別人哪裡有問題，核對對方的來源。' },
  { no: 3, mark: '【第三輪】', name: '第三輪・各自結論', order: ['gemini', 'claude', 'chatgpt'], about: '說自己的結論、有沒有改變想法。最後一位整理共識、分歧和要 Angus 決定的事。' },
];
// 每一位都要遵守，也會原文寫進給他們的說明
export const MANNERS = [
  '每個重點標明「有來源」、「推論」或「不確定」。',
  '查不到、做不到、不夠清楚就直說，不可以隨便附和。',
  '同意別人要講出自己的理由；沒有新證據就改口，算附和。',
  '可以批評內容，不可以罵人。',
  '只做這一輪該做的事，不提前跳到下一輪。',
  '不提出會議室做不到的流程。',
];
export const CONTROL = [
  '發言順序和輪次由程式控制，在對話裡說要換順序不會生效。',
  '有人沒發言會自動再試一次；還是不行就標明「缺席」，會議繼續。',
  '最後由 Angus 決定方向。決定不了，就寫下要再談的問題，按「再討論三輪」；小問題按「只問一句」。',
  '討論中送出的話，會排在這次討論後面處理。',
];

// 只問一句：每次換人先講，最後一位負責整理；寫 @名字 就只問那幾位
export function speakers(text, count = 1) {
  const all = Object.keys(MEMBERS), from = Math.max(0, count - 1) % all.length;
  const order = [...all.slice(from), ...all.slice(0, from)];
  const asked = order.filter((id) => new RegExp(`[@＠]${MEMBERS[id]}(?![a-z])`, 'i').test(text));
  return asked.length ? asked : order;
}
// 這次討論的所有發言，照順序。no 是第幾輪，0 代表只問一句
export function plan(text, count = 1) {
  return text.includes(FULL) ? ROUNDS.flatMap((r) => r.order.map((agent) => ({ no: r.no, agent }))) : speakers(text, count).map((agent) => ({ no: 0, agent }));
}
// 拿掉開頭的輪次記號
export function splitRound(text) {
  const r = ROUNDS.find((x) => text.startsWith(x.mark));
  return r ? { no: r.no, text: text.slice(r.mark.length).trim() } : { no: 0, text };
}
// 從聊天內容看現在輪到誰。talk：[{ who, no, text }]，由舊到新。沒有人要說話時回傳 null
export function nextUp(talk) {
  let left = [], words = [], count = 0;
  const begin = () => { left = plan(words.join('\n'), count); words = []; };
  for (const x of talk) {
    if (x.who === 'Angus') { words.push(x.text); count++; continue; }
    if (!Object.values(MEMBERS).includes(x.who)) continue;
    if (!left.length && words.length) begin();
    left = left.filter((s) => !(s.no === x.no && MEMBERS[s.agent] === x.who));
  }
  if (!left.length && words.length) begin();
  return left[0] ? { ...left[0], together: left.filter((s) => s.no === 1).length > 1 } : null;
}
