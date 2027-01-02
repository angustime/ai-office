// 誰可以自動開工（網頁和 scripts/worker.mjs 共用）。
// 查資料的工作放在私人的 ai-office-notes；改程式的工作放在各專案。
// 各專案的細節在這台電腦的 AI_Projects_Tools/office/projects.json，不寫在這個公開的儲存庫。
export const NOTES = 'ai-office-notes';
const RESEARCH = ['claude', 'chatgpt', 'gemini'], CODE = ['claude-code', 'codex'];
export const isAuto = (repo, agent) => (repo === NOTES ? RESEARCH : CODE).includes(agent);
export const PREVIEW_PORT = 4174;
