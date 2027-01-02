// 會議議事規則。網頁的白板和 scripts/worker.mjs 都讀這一份：看到的規則就是實際執行的規則。
export const MEMBERS = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' };
export const FULL = '【三輪討論】';
export const ROUNDS = [
  { no: 1, mark: '【第一輪】', name: '第一輪・各自看法', order: ['claude', 'chatgpt', 'gemini'], blind: true, about: '同時寫，互相看不到，寫完一起公開。' },
  { no: 2, mark: '【第二輪】', name: '第二輪・互相檢查', order: ['chatgpt', 'gemini', 'claude'], about: '指出別人哪裡有問題，核對對方的來源。' },
  { no: 3, mark: '【第三輪】', name: '第三輪・各自結論', order: ['gemini', 'claude', 'chatgpt'], about: '說自己的結論、有沒有改變想法。最後一位整理共識、分歧和要 Angus 決定的事。' },
];
// 會後派工：第三輪結束後（或 Angus 按「列出分工單」時）由 Claude 照討論結果列出，最多兩件
export const PLAN = { no: 4, mark: '【分工單】', name: '會後派工・分工單', order: ['claude'] };
export const DIRECT = '【直接派】';
export const AFTER = [
  '開會時選了專案，第三輪結束後會列出分工單：大家有共識的最多兩件，要不要做還沒決定的最多兩件。',
  '還沒決定的會先選「先不做」，Angus 選了由誰做才會派。',
  '會議結束後也可以列分工單，不會重新開會。',
  '每件工作由誰做，由 Angus 選：Claude Code、Codex，或不做。',
  '選「討論完直接派」就照建議的人選自動派工。還有事要 Angus 決定時，會停下來等他。',
  '公開專案一律要 Angus 先看過，因為分工單別人也看得到。',
  '派工時可以選「請另一位審查」：做完自動送審，有問題按一下就請原本的人修改，改完自動再審一次。',
  '做完照舊舉手，Angus 按「可以」才會上線。',
];
const STAGES = [...ROUNDS, PLAN];
export const stageName = (no) => STAGES[no - 1]?.name || '';
// 要列分工單，但會議已經結束：只列分工單，不重新開會
export const wantsPlan = (words) => words.some((w) => w.includes(PLAN.mark));
export const projectMark = (repo, direct) => `【派工專案：${repo}】${direct ? DIRECT : ''}`;
export const projectOf = (text) => { const m = /【派工專案：([\w.-]+)】(【直接派】)?/.exec(text); return m ? { repo: m[1], direct: !!m[2] } : null; };
// 拿掉給程式看的記號，只留 Angus 寫的話
export const clean = (text) => [FULL, PLAN.mark, DIRECT].reduce((s, m) => s.replaceAll(m, ''), text).replace(/【派工專案：[^】]*】/g, '').trim();

// AI 列出的分工單 → 整理過的資料。格式不對就丟出錯誤，讓派工程式再試一次
export function parsePlan(text) {
  const raw = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)), str = (x, n) => String(x ?? '').trim().slice(0, n);
  if (!Array.isArray(raw.tasks)) throw new Error('分工單格式不對');
  const tasks = raw.tasks.map((t) => ({ title: str(t.title, 40), detail: str(t.detail, 1500), done: str(t.done, 600), who: t.who === 'codex' ? 'codex' : 'claude-code', why: str(t.why, 200).replace(/claude-code/gi, 'Claude Code').replace(/codex/gi, 'Codex'), ...(t.maybe === true && { maybe: true }) })).filter((t) => t.title && t.detail);
  return {
    ask: str(raw.ask, 600), note: str(raw.note, 1000),
    tasks: [...tasks.filter((t) => !t.maybe).slice(0, 2), ...tasks.filter((t) => t.maybe).slice(0, 2)], // 有共識的在前面
  };
}
// 存進工作單：前面給人看，最後一行給網頁讀
export function packPlan(plan) {
  const name = { codex: 'Codex', 'claude-code': 'Claude Code' };
  const lines = plan.tasks.flatMap((t, i) => [`**${i + 1}. ${t.title}**${t.maybe ? '（要不要做由 Angus 決定）' : ''}`, t.detail, `- 完成標準：${t.done}`, `- 建議人選：${name[t.who]}（${t.why}）`, '']);
  return [...(lines.length ? lines : ['這次沒有適合派給 code 的工作。']), ...(plan.note ? [plan.note] : []), ...(plan.ask ? [`**派工前要 Angus 先決定：**${plan.ask}`] : []), `<!--分工 ${JSON.stringify(plan).replace(/[<>]/g, (c) => (c === '<' ? '\\u003c' : '\\u003e'))}-->`].join('\n');
}
export function unpackPlan(text) {
  const m = /<!--分工 (.*)-->/.exec(text);
  try { return { plan: m ? JSON.parse(m[1]) : null, text: text.replace(/<!--分工 .*-->/, '').trim() }; } catch { return { plan: null, text }; }
}
// 派給 code 的工作內容。第一行是標題
export const taskText = (title, detail, done) => [title, detail, done && `完成標準：${done}`].filter(Boolean).join('\n\n');

// 做完請另一位審查。記號寫在交代和回覆裡，最新的算數；審查的人只看不改
export const CODE_NAMES = { codex: 'Codex', 'claude-code': 'Claude Code' };
export const otherCoder = (id) => (id === 'codex' ? 'claude-code' : 'codex');
export const REVIEW = { after: (id) => `【做完由 ${CODE_NAMES[id]} 審查】`, now: (id) => `【請 ${CODE_NAMES[id]} 審查】`, fix: '【照審查修改】', ok: '【沒問題】', bad: '【要修改】', none: '【沒有審查】' };
export const wantsReview = (text) => /【請 (Codex|Claude Code) 審查】/.test(text);
export function reviewerOf(texts, maker) {
  const name = [...texts.join('\n').matchAll(/【(?:做完由|請) (Codex|Claude Code) 審查】/g)].at(-1)?.[1];
  const id = Object.keys(CODE_NAMES).find((k) => CODE_NAMES[k] === name);
  return id && id !== maker ? id : null;
}
export const noReview = (text) => text.replace(/【(?:做完由|請) (?:Codex|Claude Code) 審查】|【照審查修改】/g, '').trim();
// 審查的回報 → 結論、給 Angus 看的、給工程師看的
export function parseReview(text) {
  const mark = [REVIEW.ok, REVIEW.bad, REVIEW.none].find((m) => new RegExp(`^[\\s*#]*${m}`).test(text)) || '';
  const [say, tech = ''] = text.replace(new RegExp(`^[\\s*#]*${mark}[*]*`), '').split(/^[\s*#]*【技術說明】[*：:]*/m);
  return { mark, text: say.trim(), tech: tech.trim() };
}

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
// 這次討論的所有發言，照順序。no 是第幾輪，0 代表只問一句，4 代表列分工單
export function plan(text, count = 1, project = null) {
  const full = text.includes(FULL), steps = full ? ROUNDS.flatMap((r) => r.order.map((agent) => ({ no: r.no, agent }))) : [];
  if (text.includes(PLAN.mark) || (full && project)) steps.push({ no: PLAN.no, agent: PLAN.order[0] });
  return steps.length ? steps : speakers(text, count).map((agent) => ({ no: 0, agent }));
}
// 拿掉開頭的輪次記號
export function splitRound(text) {
  const r = STAGES.find((x) => text.startsWith(x.mark));
  return r ? { no: r.no, text: text.slice(r.mark.length).trim() } : { no: 0, text };
}
// 從聊天內容看現在輪到誰。talk：[{ who, no, text }]，由舊到新。沒有人要說話時回傳 null
export function nextUp(talk) {
  let left = [], words = [], count = 0, project = null;
  const begin = () => { left = plan(words.join('\n'), count, project); words = []; };
  for (const x of talk) {
    if (x.who === 'Angus') {
      if (x.text.includes(PLAN.mark)) { left = []; words = []; } // 要列分工單時，前面沒講完的不用等
      words.push(x.text); count++; project = projectOf(x.text) || project;
      continue;
    }
    if (!Object.values(MEMBERS).includes(x.who)) continue;
    if (!left.length && words.length) begin();
    left = left.filter((s) => !(s.no === x.no && MEMBERS[s.agent] === x.who));
  }
  if (!left.length && words.length) begin();
  return left[0] ? { ...left[0], together: left.filter((s) => s.no === 1).length > 1 } : null;
}
