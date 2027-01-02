// 審查時實際操作網頁：在背後開一個手機大小的 Edge，照 AI 說的步驟按按鈕、輸入、換頁，再把看到的交給 AI。
// 只開得了還沒上線的那份預覽，連不到外面；設定是全新的，用完就刪，沒有 Angus 的登入資料。
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const EDGE = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).map((d) => join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const MAX_STEPS = 8; // 一次最多做幾步
const DO = ['click', 'type', 'select', 'scroll', 'open', 'back', 'wait'];

// 只改文件或測試時不用操作
export const needsHands = (files) => files.some((f) => !/\.(md|txt|docx?|xlsx?|pdf)$|^(文件|docs?|tests?|\.github)\/|(^|\/)test-|\.test\./i.test(f));

// AI 的回答 → 要做的步驟；不是步驟就回 null（代表他寫好結論了）
export function parseSteps(text) {
  if (/【(沒問題|要修改)】/.test(text)) return null;
  const from = text.indexOf('{'), to = text.lastIndexOf('}');
  try {
    const list = JSON.parse(text.slice(from, to + 1)).steps;
    const ok = Array.isArray(list) ? list.filter((s) => s && DO.includes(s.do)).slice(0, MAX_STEPS) : [];
    return ok.length ? ok : null;
  } catch { return null; }
}
export function stepText(s) {
  const on = s.name || s.text ? `「${String(s.name || s.text).slice(0, 40)}」` : s.no != null ? `第 ${s.no} 個` : '';
  return { click: `按${on}`, type: `在${on}輸入「${String(s.value ?? '').slice(0, 40)}」`, select: `把${on}選成「${String(s.value ?? '').slice(0, 40)}」`, scroll: s.value === 'up' ? '往上滑' : '往下滑', open: `打開 ${String(s.value ?? '/').slice(0, 80)}`, back: '回上一頁', wait: on ? `等${on}出現` : '等一下' }[s.do];
}

// 在網頁裡執行：列出看得到、可以按的東西
const LOOK = `(() => {
  const shown = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.opacity !== '0'; };
  const name = (e) => (e.getAttribute('aria-label') || e.innerText || e.labels?.[0]?.innerText || e.placeholder || e.title || e.alt || (/INPUT|SELECT|TEXTAREA/.test(e.tagName) && e.closest('label,li,p,div')?.innerText) || e.id || '').trim().replace(/\\s+/g, ' ').slice(0, 60);
  const all = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=option],[role=link],[onclick],[tabindex="0"]')].filter(shown).slice(0, 120);
  window.__office = all;
  const list = all.map((e, i) => {
    const r = e.getBoundingClientRect(), t = e.tagName.toLowerCase(), more = [];
    if (e.disabled) more.push('不能按'); if (e.checked) more.push('已勾選');
    if (e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-pressed') === 'true') more.push('已選');
    if (t === 'select') more.push('選項：' + [...e.options].slice(0, 12).map((o) => o.text.trim()).join('／') + '，現在是 ' + (e.selectedOptions[0]?.text.trim() || '空的'));
    else if ('value' in e && /input|textarea/.test(t) && e.type !== 'password') more.push('內容「' + String(e.value).slice(0, 40) + '」');
    if (r.bottom < 0) more.push('在上面，要捲動'); else if (r.top > innerHeight) more.push('在下面，要捲動');
    return i + 1 + '. ' + ({ a: '連結', input: e.type === 'checkbox' || e.type === 'radio' ? '勾選' : '輸入框', select: '選單', textarea: '輸入框' }[t] || '按鈕') + '「' + name(e) + '」' + (more.length ? '（' + more.join('、') + '）' : '');
  });
  const wide = document.documentElement.scrollWidth - innerWidth;
  return { url: location.pathname + location.search + location.hash, title: document.title, text: (document.body?.innerText || '').replace(/\\n{2,}/g, '\\n').trim().slice(0, 5000), list, wide, y: Math.round(scrollY), full: document.documentElement.scrollHeight };
})()`;
// 找到要按的東西，捲到看得見的地方，回傳手指該按的位置
const FIND = (s) => `(() => {
  const shown = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden'; };
  const no = ${JSON.stringify(s.no ?? null)}, text = ${JSON.stringify(s.text == null ? '' : String(s.text))}.replace(/\\s+/g, '');
  let e = no ? (window.__office || [])[no - 1] : null;
  if (!e?.isConnected || !shown(e)) e = null;
  if (!e && text) {
    const says = (x) => [x.getAttribute('aria-label'), x.innerText, x.labels?.[0]?.innerText, x.placeholder, x.title].filter(Boolean).map((t) => t.replace(/\\s+/g, ''));
    const all = [...document.querySelectorAll('a[href],button,input,select,textarea,summary,label,[role],[onclick],[tabindex]')].filter(shown);
    e = all.find((x) => says(x).includes(text)) || all.filter((x) => says(x).some((t) => t.includes(text))).sort((a, b) => a.innerText.length - b.innerText.length)[0];
  }
  if (!e) return null;
  const r0 = e.getBoundingClientRect(); if (r0.top < 60 || r0.bottom > innerHeight - 60) e.scrollIntoView({ block: 'center', behavior: 'instant' });
  const r = e.getBoundingClientRect(), x = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1), y = Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1), top = document.elementFromPoint(x, y);
  window.__target = e;
  const name = (e.getAttribute('aria-label') || e.innerText || e.labels?.[0]?.innerText || e.placeholder || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
  return { x, y, name, covered: top && !e.contains(top) && !top.contains(e) && !(e.labels && [...e.labels].some((l) => l.contains(top))) ? (top.innerText || top.id || top.className || top.tagName).toString().trim().slice(0, 40) : '', disabled: !!e.disabled };
})()`;
// 每一頁一打開就執行：固定日期、不另開視窗、不裝離線程式
const BEFORE = (now) => `(() => {
  const note = (t) => { try { officeNote(t); } catch { /* 沒有接 */ } };
  window.open = (u) => { note('會另開頁面：' + new URL(u || '', location.href).href); return null; };
  addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (a && /^https?:/.test(a.href) && (a.target === '_blank' || a.origin !== location.origin)) { e.preventDefault(); note('會另開頁面：' + a.href); } });
  try { navigator.serviceWorker.register = () => new Promise(() => {}); } catch { /* 沒有這個功能 */ }
  const shift = ${now ? `${Date.parse(now)} - ${Date.now()}` : 0};
  if (shift) { const D = Date; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + shift); } static now() { return D.now() + shift; } }; }
})()`;

// sample：事先錄好的公開資料 { now, pages: { 網址: { status, type, body } } }。record 有給時才准連外面，用來錄資料
export async function openPhone(url, { sample, record } = {}) {
  const exe = EDGE.find(existsSync);
  if (!exe) throw new Error('這台電腦沒有 Edge');
  const home = new URL(url), profile = mkdtempSync(join(tmpdir(), 'office-phone-'));
  const p = spawn(exe, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--mute-audio', `--user-data-dir=${profile}`, '--remote-debugging-port=0',
    ...(record ? [] : ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE *.localhost , EXCLUDE 127.0.0.1']), 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let ws, dead = false;
  const close = async () => {
    if (dead) return; dead = true;
    try { ws?.close(); } catch { /* 已經關了 */ }
    try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch { /* 已經結束 */ }
    await sleep(300);
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* 系統會清暫存 */ }
  };
  p.on('error', () => { dead = true; });
  try {
    const port = join(profile, 'DevToolsActivePort');
    for (let i = 0; !existsSync(port) || !readFileSync(port, 'utf8').includes('\n'); i++) { if (i > 100 || dead) throw new Error('Edge 沒有打開'); await sleep(150); }
    const at = `127.0.0.1:${readFileSync(port, 'utf8').split('\n')[0].trim()}`;
    const tab = (await (await fetch(`http://${at}/json/list`)).json()).find((t) => t.type === 'page');
    ws = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('接不上 Edge')); });
    let id = 0, busy = 0, moved = 0; const wait = new Map(), news = [], seen = new Set();
    const tell = (t) => { const s = t.replace(/\s+/g, ' ').slice(0, 300); if (!seen.has(s) || s.startsWith('會')) news.push(s); seen.add(s); };
    ws.onclose = () => { for (const w of wait.values()) w.no(new Error('Edge 中途關掉了')); wait.clear(); };
    const send = (method, params = {}) => new Promise((ok, no) => {
      if (ws.readyState !== 1) { no(new Error('Edge 中途關掉了')); return; }
      const n = ++id, timer = setTimeout(() => { wait.delete(n); no(new Error(`網頁沒有反應（${method}）`)); }, 20e3);
      wait.set(n, { ok: (v) => { clearTimeout(timer); ok(v); }, no: (e) => { clearTimeout(timer); no(e); } }); ws.send(JSON.stringify({ id: n, method, params }));
    });
    const short = (u) => { try { const x = new URL(u); return x.origin === home.origin ? x.pathname + x.search : x.href; } catch { return u; } };
    const on = {
      'Fetch.requestPaused': async ({ requestId, request, responseStatusCode, responseHeaders, responseErrorReason }) => {
        const key = short(request.url), local = key.startsWith('/'), hit = sample?.pages[key];
        if (record) {
          if (responseStatusCode || responseErrorReason) {
            if (responseStatusCode && (!local || key.startsWith('/api/'))) { const b = await send('Fetch.getResponseBody', { requestId }); record(key, { status: responseStatusCode, type: responseHeaders.find((h) => /^content-type$/i.test(h.name))?.value || '', body: b.base64Encoded ? Buffer.from(b.body, 'base64').toString('utf8') : b.body }); }
            await send('Fetch.continueRequest', { requestId });
          } else await send('Fetch.continueRequest', { requestId, interceptResponse: true });
        } else if (hit) await send('Fetch.fulfillRequest', { requestId, responseCode: hit.status, responseHeaders: [{ name: 'Content-Type', value: hit.type }, { name: 'Access-Control-Allow-Origin', value: '*' }], body: Buffer.from(hit.body).toString('base64') });
        else if (local || /^(data|blob):/.test(request.url)) await send('Fetch.continueRequest', { requestId });
        else { tell(`審查環境不連外面，沒有讀到：${key}`); await send('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' }); }
      },
      'Network.requestWillBeSent': () => { busy++; moved = Date.now(); },
      'Network.loadingFinished': () => { busy--; moved = Date.now(); },
      'Network.loadingFailed': () => { busy--; moved = Date.now(); },
      'Network.responseReceived': ({ response }) => { if (response.status >= 400 && !/favicon\.ico/.test(response.url)) tell(`檔案讀不到（${response.status}）：${short(response.url)}`); },
      'Runtime.exceptionThrown': ({ exceptionDetails: d }) => tell(`網頁程式出錯：${d.exception?.description?.split('\n').slice(0, 2).join(' ') || d.text}`),
      'Runtime.consoleAPICalled': ({ type, args }) => { if (type === 'error') tell(`網頁記下的錯誤：${args.map((a) => a.value ?? a.description ?? '').join(' ')}`); },
      'Runtime.bindingCalled': ({ payload }) => tell(payload),
      'Page.javascriptDialogOpening': ({ type, message }) => { tell(`會跳出${type === 'alert' ? '訊息' : '確認（審查時按了確定）'}：${message}`); return send('Page.handleJavaScriptDialog', { accept: true }); },
    };
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) { const w = wait.get(m.id); wait.delete(m.id); if (m.error) w?.no(new Error(m.error.message)); else w?.ok(m.result); } else Promise.resolve(on[m.method]?.(m.params)).catch(() => { /* 換頁時舊的請求會失效 */ });
    };
    const js = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    // 等到畫面停下來：不再讀檔案，最多 8 秒
    const settle = async () => { await sleep(500); for (const end = Date.now() + 8e3; Date.now() < end && (busy > 0 || Date.now() - moved < 400);) await sleep(150); await sleep(200); };
    for (const d of ['Page', 'Runtime', 'Network']) await send(`${d}.enable`);
    await send('Runtime.addBinding', { name: 'officeNote' });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1.5, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: BEFORE(sample?.now) });
    const go = async (path) => {
      const to = new URL(path, home); if (to.origin !== home.origin) throw new Error('只能打開這個預覽裡的頁面');
      busy = 0; const r = await send('Page.navigate', { url: to.href }); if (r.errorText) throw new Error(`打不開：${r.errorText}`); await settle();
      for (let i = 0; i < 20 && !await js("!!document.body?.innerText.trim()"); i++) await sleep(300); // 有的網頁比較慢才畫出來
    };
    await go(home.href);

    return {
      close, js,
      news: () => news.splice(0),
      look: () => js(LOOK),
      async shot(file, tall) { // tall：把整頁拍下來，最多 2400 高
        const h = tall ? Math.min(2400, await js('document.documentElement.scrollHeight')) : 0;
        const r = await send('Page.captureScreenshot', { format: 'png', ...(h > 844 ? { captureBeyondViewport: true, clip: { x: 0, y: 0, width: 390, height: h, scale: 1 } } : {}) });
        writeFileSync(file, Buffer.from(r.data, 'base64'));
      },
      // 做一步，回傳發生什麼事。做不到就直說，不會假裝做了
      async step(s) {
        const before = await js('location.href + document.body.innerHTML.length + document.body.innerText + scrollY'), said = [];
        if (s.do === 'open') await go(String(s.value || '/'));
        else if (s.do === 'back') { await js('history.back()'); }
        else if (s.do === 'scroll') await js(`scrollBy({ top: innerHeight * ${s.value === 'up' ? -0.8 : 0.8}, behavior: 'instant' })`);
        else if (s.do === 'wait') {
          const want = String(s.text || '').replace(/\s+/g, '');
          if (!want) await sleep(Math.min(Math.max(Number(s.value) || 2, 1), 15) * 1000);
          else { let ok = false; for (const end = Date.now() + 45e3; Date.now() < end && !ok;) { ok = await js(`document.body.innerText.replace(/\\s+/g, '').includes(${JSON.stringify(want)})`); if (!ok) await sleep(400); } return ok ? '出現了' : '等了 45 秒沒有出現'; }
        } else {
          const f = await js(FIND(s));
          if (!f) return '畫面上找不到這個東西，沒有做';
          s.name = f.name; // 紀錄寫按鈕的名稱，下次才看得懂
          if (f.covered) said.push(`手指按的位置被「${f.covered}」蓋住`);
          if (f.disabled) said.push('這個現在不能按');
          const tap = async () => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: f.x, y: f.y, button: 'left', clickCount: 1 }); };
          if (s.do === 'select') {
            const ok = await js(`(() => { const e = window.__target, o = [...(e.options || [])].find((x) => x.text.trim() === ${JSON.stringify(String(s.value))} || x.value === ${JSON.stringify(String(s.value))}); if (!o) return false; e.value = o.value; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); return true; })()`);
            if (!ok) return '沒有這個選項，沒有做';
          } else {
            await tap();
            if (s.do === 'type') {
              if (!await js('(() => { const e = document.activeElement; if (!e || !/^(INPUT|TEXTAREA)$/.test(e.tagName) && !e.isContentEditable) return false; e.select?.(); return true; })()')) return '按了之後沒辦法輸入文字';
              await send('Input.insertText', { text: String(s.value ?? '') });
              if (s.enter) for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
            }
          }
        }
        await settle();
        const after = await js('location.href + document.body.innerHTML.length + document.body.innerText + scrollY');
        said.unshift(after === before ? '做了，畫面看起來沒有變化' : '做了，畫面有變化');
        return said.join('；');
      },
    };
  } catch (e) { await close(); throw e; }
}
