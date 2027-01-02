// 錄下專案網頁要用的公開資料，給審查時操作用（審查的瀏覽器不連外面）。錄到的只存在這台電腦，不放 GitHub。
// 先開專案自己的本機預覽，再執行：node scripts/record-sample.mjs 儲存庫 網址 步驟檔.json ["錄了哪些的說明"]
// 步驟檔和審查時的步驟一樣：[{"do":"click","text":"查詢"},{"do":"wait","value":12}]。只錄不用登入的公開資料。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { openPhone, stepText } from './operate.mjs';

const [repo, url, steps, has] = process.argv.slice(2);
if (!/^[\w.-]+$/.test(repo || '') || !/^http:\/\/localhost[:/]/.test(url || '') || !steps) throw new Error('用法：node scripts/record-sample.mjs 儲存庫 http://localhost:埠/ 步驟檔.json ["說明"]');
const dir = join(homedir(), 'AI_Projects_Tools', 'office', 'samples'), file = join(dir, `${repo}.json`);
mkdirSync(dir, { recursive: true });
const data = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { now: new Date().toISOString(), pages: {} }; // 接著錄時日期不變；要重錄就先移走舊檔
const phone = await openPhone(url, { sample: { now: data.now, pages: {} }, record: (key, page) => { if (!/\/(auth|admin)\//.test(key)) data.pages[key] = page; } });
try {
  for (const s of JSON.parse(readFileSync(steps, 'utf8'))) console.log(stepText(s), await phone.step(s), Object.keys(data.pages).length);
} finally { await phone.close(); }
if (has) data.has = has;
writeFileSync(file, JSON.stringify(data));
console.log(`錄好 ${Object.keys(data.pages).length} 筆：${file}`);
