// 哪些專案、哪些人可以自動開工（網頁和 scripts/worker.mjs 共用）
// code：改這個專案的程式；research：只能上網查資料和回答
export const AUTO = {
  'ai-office': { mode: 'code', agents: ['claude-code', 'codex'] },
  'ai-office-notes': { mode: 'research', agents: ['claude', 'chatgpt'] },
};
export const isAuto = (repo, agent) => !!AUTO[repo]?.agents.includes(agent);
export const PREVIEW_PORT = 4174;
