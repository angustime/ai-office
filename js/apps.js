// 打開 AI App 的連結。電腦優先桌面版，手機優先手機 App，最後才是網頁版。
// 在電腦上選手機版會顯示 QR code，用手機掃了打開 App。
// 桌面版連結是官方提供的寫法（claude://、codex://）；Gemini 桌面版沒有提供。
const APPS = [
  { id: 'claude', name: 'Claude', host: 'claude.ai', web: 'https://claude.ai/new', desktop: 'claude://claude.ai/new', android: 'com.anthropic.claude' },
  { id: 'chatgpt', name: 'ChatGPT', host: 'chatgpt.com', web: 'https://chatgpt.com/', desktop: 'codex://threads/new', android: 'com.openai.chatgpt' },
  { id: 'gemini', name: 'Gemini', host: 'gemini.google.com', web: 'https://gemini.google.com/app', desktop: null, android: 'com.google.android.apps.bard' },
];
const CODE = { 'claude-code': ['claude', 'claude://code/new', 'https://claude.ai/code'], codex: ['chatgpt', 'codex://threads/new', 'https://chatgpt.com/codex'] };

export const deviceOf = (ua) => (/Android/i.test(ua) ? 'android' : /iPhone|iPad|iPod/i.test(ua) ? 'ios' : 'desktop');

// 每個 App 依優先順序列出能用的開法。負責這件工作的 App 排第一，有對話網址就直接開那個對話
export function appChoices(device, agent = null, chat = null) {
  const [main, codeDesktop, codeWeb] = CODE[agent] || [agent];
  const list = APPS.map((a) => {
    const mine = a.id === main;
    const talk = chat && new URL(chat).hostname.replace(/^www\./, '') === a.host ? chat : null;
    const web = talk || (mine && codeWeb) || a.web;
    const ways = [];
    if (device === 'desktop' && a.desktop) {
      const chatId = talk && /^\/chat\/[\w-]+$/.exec(new URL(talk).pathname);
      ways.push({ text: '桌面版', href: a.id === 'claude' && chatId ? `claude://claude.ai${chatId[0]}` : (mine && codeDesktop) || a.desktop });
    }
    if (device === 'desktop') ways.push({ text: '手機版', scan: web.length <= 78 ? web : a.web });
    if (device === 'android') ways.push({ text: '手機版', href: `intent://${web.slice(8)}#Intent;scheme=https;package=${a.android};S.browser_fallback_url=${encodeURIComponent(web)};end` });
    ways.push({ text: device === 'ios' ? '手機版或網頁版' : '網頁版', href: web, web: true });
    return { id: a.id, name: a.name, mine, ways, note: device === 'desktop' && !a.desktop ? `${a.name} 桌面版不能從網頁打開，請從 Windows 開始功能表開啟。` : '' };
  });
  return list.sort((a, b) => b.mine - a.mine);
}
