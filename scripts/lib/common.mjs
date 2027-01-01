// 共用設定與工具：check-latest.mjs 與 backup.mjs 都會使用。
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';

export const PROJECT = resolve(import.meta.dirname, '..', '..');
export const NAME = 'AI虛擬辦公室_ai-office'; // 中文正式名稱在前，英文與 GitHub repo 名稱一致
export const GITHUB = 'angustime/ai-office';

// 備份位置：只有 GitHub 和 Google 雲端硬碟 G 槽（使用者 2026-12-25 決定）。
const CLOUD = { label: 'Google 雲端硬碟', path: 'G:\\我的雲端硬碟\\AI_Projects_Backup', cloud: true };

// 不備份、可重建的資料夾（以名稱比對，任何層級都排除）
export const EXCLUDE_DIRS = ['node_modules', 'dist', 'dev-dist', 'coverage', '.firebase', '.vite', '.cache'];

// 回傳本次要比對／寫入的備份位置清單。
// 雲端硬碟不是 G 槽的電腦，可用 scripts/backup.local.json（不進 Git）覆寫：{ "roots": [{ "label": "...", "path": "...", "cloud": true }] }
export function backupRoots() {
  const local = join(PROJECT, 'scripts', 'backup.local.json');
  if (existsSync(local)) {
    try {
      const cfg = JSON.parse(readFileSync(local, 'utf8').replace(/^\uFEFF/, ''));
      if (Array.isArray(cfg.roots) && cfg.roots.length) return cfg.roots;
    } catch (e) {
      console.log(`⚠ scripts/backup.local.json 格式錯誤，改用預設路徑：${e.message}`);
    }
  }
  return [CLOUD];
}

export function baseOf(root) {
  return join(root.path, NAME);
}

// 執行 git；失敗不丟例外，回傳 { ok, out, err }
export function git(args, { timeout = 30000 } = {}) {
  try {
    const out = execFileSync('git', args, {
      cwd: PROJECT,
      timeout,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    }).toString().trim();
    return { ok: true, out, err: '' };
  } catch (e) {
    return { ok: false, out: (e.stdout || '').toString().trim(), err: (e.stderr || e.message || '').toString().trim() };
  }
}

export function isRepo() {
  return git(['rev-parse', '--is-inside-work-tree']).out === 'true';
}

export function hasCommit(sha) {
  return !!sha && git(['cat-file', '-e', `${sha}^{commit}`]).ok;
}

// a 是否為 b 的祖先（含相同）
export function isAncestor(a, b) {
  return git(['merge-base', '--is-ancestor', a, b]).ok;
}

export function readLatest(root) {
  const p = join(baseOf(root), 'latest.json');
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    return { _error: e.message };
  }
}

export function sha256File(path) {
  return new Promise((res, rej) => {
    const h = createHash('sha256');
    createReadStream(path).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej);
  });
}

export function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return {
    file: `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`,
    human: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`,
  };
}
