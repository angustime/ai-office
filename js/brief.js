// 專案簡報：會議裡的 AI 看不到專案，所以由 Claude Code 或 Codex 寫一份白話簡報，Angus 看過再帶去討論。
const HEAD = '專案簡報：', ASK = '這次想討論：';

// 交代給寫程式的 AI 的內容。第一行是工作單標題
export const briefText = (topic, isPublic = false) => `${HEAD}${topic.split('\n')[0].trim()}

請幫這個專案寫一份簡報，我要拿去和其他看不到這個專案的 AI 討論。

- 只看不改：不要改任何檔案，這次也不用寫工作日誌。
- 先讀專案說明、工作日誌，再看和題目有關的程式，照實際內容寫。不確定的就寫不確定。
- 用白話寫，1000 字以內，依序寫：開發目的、給誰用、目前有什麼功能、和題目有關的部分現在怎麼運作、有什麼限制、哪些已經決定不能改、還有哪些問題沒解決。
- 不要寫程式碼、檔案路徑、密碼、金鑰、信箱、個人資料或其他專案的名稱。${isPublic ? '這是公開專案，簡報別人也看得到，不可寫入私人內容。' : ''}
- 只寫現況，不用給建議。回報直接從簡報開始，不用前言。

${ASK}
${topic}`;

export const isBrief = (body) => body.startsWith(HEAD) && body.includes(`\n${ASK}\n`);
// 簡報 → 放進會議輸入框的文字。第一行是題目；派工程式附在後面的測試結果不帶
export function toMeeting(body, report) {
  const topic = body.slice(body.lastIndexOf(`\n${ASK}\n`) + ASK.length + 2).trim();
  return `${topic}\n\n【專案簡報】\n${report.split('\n\n- 自動測試：')[0].trim()}`;
}
