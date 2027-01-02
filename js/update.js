// 網站有新版時自動換上。用伺服器給的發布時間判斷；先把新檔案抓下來再重新載入，避免新舊混用。
const KEY = 'ai-office.version';

export async function checkUpdate({ get = fetch, store = localStorage, files = ownFiles, busy = () => false, reload = () => location.reload() } = {}) {
  try {
    const res = await get('./', { method: 'HEAD', cache: 'no-store' });
    const version = res.ok && res.headers.get('last-modified');
    if (!version || version === store.getItem(KEY)) return false;
    if (store.getItem(KEY) && busy()) return false; // 正在看視窗或打字，下次再換
    const first = !store.getItem(KEY);
    if (!first) {
      const got = await Promise.all(files().map((f) => get(f, { cache: 'reload' })));
      if (got.some((r) => !r.ok)) return false;
    }
    store.setItem(KEY, version);
    if (first) return false;
    reload();
    return true;
  } catch { return false; } // 沒有網路時照常使用目前版本
}

const ownFiles = () => [location.pathname, ...new Set(performance.getEntriesByType('resource').map((e) => e.name.split('?')[0]).filter((u) => u.startsWith(location.origin + '/') && /\.(js|css|webp)$/.test(u)))];
