// 審查前的檢查：由程式試開新連結、拍下手機畫面，再交給審查的 AI。AI 自己不上網，專案內容才不會被網頁上的文字騙走。
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// 這次新加的 https 連結。程式裡用變數組出來的、本機和 IP 不試
export function linksIn(diff) {
  const added = diff.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n');
  const found = [...added.matchAll(/https:\/\/[^\s"'`<>()\\\]，。、；）」]+/g)].map((m) => m[0].replace(/[.,;:]+$/, '').replaceAll('&amp;', '&'));
  return [...new Set(found)].filter((u) => {
    try { const x = new URL(u); return u.length < 300 && !/[${}]/.test(u) && !x.username && !x.port && /\.[a-z]{2,}$/i.test(x.hostname); } catch { return false; }
  }).slice(0, 15);
}
export async function checkLink(url, get = fetch) {
  try {
    const res = await get(url, { signal: AbortSignal.timeout(15e3), headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html,*/*' } });
    if ([401, 403, 429, 503].includes(res.status)) return { url, state: '擋住自動檢查' };
    if (!res.ok) return { url, state: `打不開（${res.status}）` };
    const title = /<title[^>]*>([^<]{1,120})/i.exec(await res.text())?.[1].trim().replace(/\s+/g, ' ') || '';
    return { url, state: '打得開', title };
  } catch { return { url, state: '沒有回應' }; }
}
// 給 Angus 看的一句話
export function linkNote(list) {
  if (!list.length) return '';
  const bad = list.filter((x) => x.state !== '打得開');
  return `- 新連結：${list.length - bad.length} 個打得開${bad.length ? `，${bad.length} 個要請你自己點一次：${bad.map((x) => `${x.url} （${x.state}）`).join('、')}` : ''}`;
}

// 用電腦裡的 Edge 在背後拍一張，用完就刪的全新設定，沒有 Angus 的登入資料
const EDGE = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).map((d) => join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
export function shoot(url, file) {
  const exe = EDGE.find(existsSync);
  if (!exe) return Promise.resolve(false);
  rmSync(file, { force: true });
  const profile = mkdtempSync(join(tmpdir(), 'office-shot-'));
  return new Promise((ok) => {
    const p = execFile(exe, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-sync', `--user-data-dir=${profile}`, '--window-size=500,2000', '--virtual-time-budget=8000', `--screenshot=${file}`, url], { windowsHide: true }, () => {
      clearTimeout(timer);
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* 系統會清暫存 */ }
      ok(existsSync(file));
    });
    const timer = setTimeout(() => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch { /* 已經結束 */ } }, 40e3);
  });
}
