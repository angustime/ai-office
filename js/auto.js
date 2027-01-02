// 誰可以自動開工（網頁和 scripts/worker.mjs 共用）。
// 查資料的工作放在私人的 ai-office-notes；改程式的工作放在各專案。
// 各專案的細節在這台電腦的 AI_Projects_Tools/office/projects.json，不寫在這個公開的儲存庫。
export const NOTES = 'ai-office-notes';
const RESEARCH = ['claude', 'chatgpt', 'gemini'], CODE = ['claude-code', 'codex'];
export const isAuto = (repo, agent) => (repo === NOTES ? RESEARCH : CODE).includes(agent);
// 會議的發言順序。每一輪換人先講，最後一位負責整理；寫 @名字 就只問那幾位
const MEMBERS = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' };
export function speakers(text, round = 1) {
  const all = Object.keys(MEMBERS), from = Math.max(0, round - 1) % all.length;
  const order = [...all.slice(from), ...all.slice(0, from)];
  const asked = order.filter((id) => new RegExp(`[@＠]${MEMBERS[id]}(?![a-z])`, 'i').test(text));
  return asked.length ? asked : order;
}
export const PREVIEW_PORT = 4174;
