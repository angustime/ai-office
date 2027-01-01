// 開工檢查：比對「本機 ↔ GitHub ↔ Google 雲端硬碟（G 槽）」，確認目前是否為最新版本。
// 用法：node scripts/check-latest.mjs
// 本腳本只讀取與 git fetch，不會修改、覆蓋或刪除任何檔案。
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { hostname } from 'node:os';
import {
  PROJECT, NAME, GITHUB, backupRoots, baseOf, git, isRepo, hasCommit, isAncestor, readLatest, sha256File,
} from './lib/common.mjs';

const lines = [];
let level = 0; // 0=OK 1=WARN 2=STOP
const ok = (m) => lines.push(`  ✅ ${m}`);
const warn = (m) => { lines.push(`  ⚠ ${m}`); level = Math.max(level, 1); };
const stop = (m) => { lines.push(`  ❌ ${m}`); level = Math.max(level, 2); };
const info = (m) => lines.push(`  · ${m}`);
const short = (s) => String(s || '').slice(0, 7);

console.log('===== AI虛擬辦公室 開工檢查 =====');
console.log(`電腦：${hostname()}　專案：${PROJECT}`);

// 1. 本機 Git
lines.push('【本機】');
if (!isRepo()) {
  warn('本資料夾尚未初始化 Git');
  finish();
}
const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).out;
const headRes = git(['rev-parse', 'HEAD']);
const head = headRes.ok ? headRes.out : '';
if (!head) warn('Git 尚無任何 commit');
else info(`分支 ${branch}，HEAD ${short(head)}（${git(['log', '-1', '--format=%ci %s']).out}）`);
const dirty = git(['status', '--porcelain']).out;
if (dirty) warn(`有未提交的修改（${dirty.split('\n').length} 個檔案）。開始新工作前請先確認這些修改要保留還是提交。`);
else if (head) ok('沒有未提交的修改');

// 2. GitHub
lines.push('【GitHub】');
let remoteHead = '';
const origin = git(['remote', 'get-url', 'origin']);
if (!origin.ok) {
  warn(`尚未設定 GitHub 遠端 origin（應為 ${GITHUB}）`);
} else if (head) {
  const f = git(['fetch', 'origin', '--prune'], { timeout: 60000 });
  if (!f.ok) {
    stop(`無法連線 GitHub（git fetch 失敗）：${f.err.split('\n')[0]}。無法確認 GitHub 上是否有更新版本。`);
  } else {
    const r = git(['rev-parse', `origin/${branch}`]);
    if (!r.ok) {
      warn(`GitHub 上還沒有分支 ${branch}（尚未推送過）`);
    } else {
      remoteHead = r.out;
      const [aheadS, behindS] = git(['rev-list', '--left-right', '--count', `HEAD...origin/${branch}`]).out.split(/\s+/);
      const ahead = Number(aheadS), behind = Number(behindS);
      info(`origin/${branch} ${short(remoteHead)}（${git(['log', '-1', '--format=%ci', remoteHead]).out}）`);
      if (ahead === 0 && behind === 0) ok('本機與 GitHub 一致');
      else if (ahead === 0 && behind > 0) {
        if (dirty) stop(`本機落後 GitHub ${behind} 個 commit，且有未提交修改。請先回報使用者，不可直接 pull 或覆蓋。`);
        else warn(`本機落後 GitHub ${behind} 個 commit。經使用者同意後執行：git pull --ff-only`);
      } else if (ahead > 0 && behind === 0) warn(`本機比 GitHub 多 ${ahead} 個 commit 尚未推送（上次收工可能 push 失敗）`);
      else stop(`本機與 GitHub 分歧（本機多 ${ahead}、GitHub 多 ${behind}）。請先回報使用者決定如何合併。`);
    }
  }
}

// 3. 各備份位置
for (const root of backupRoots()) {
  lines.push(`【${root.label}】${baseOf(root)}`);
  await checkRoot(root);
}

finish();

async function checkRoot(root) {
  const base = baseOf(root);
  if (!existsSync(root.path)) {
    stop(`找不到備份根目錄 ${root.path}（磁碟未連接、Google 雲端硬碟未啟動或路徑不同）。不得宣稱已確認最新版本。`);
    return;
  }
  if (!existsSync(base)) {
    warn(`尚無本專案備份資料夾 ${NAME}（第一次收工備份後才會建立）`);
    return;
  }
  const latest = readLatest(root);
  if (!latest) { warn('備份資料夾存在，但沒有 latest.json（可能尚未完成第一次備份或仍在同步）'); return; }
  if (latest._error) { stop(`latest.json 無法讀取：${latest._error}`); return; }
  info(`${latest.time}　電腦 ${latest.computer}　分支 ${latest.branch}　HEAD ${short(latest.head)}${latest.dirty ? '（當時有未提交修改）' : ''}`);

  if (head && latest.head) {
    if (latest.head === head) ok('與本機 HEAD 相同');
    else if (!hasCommit(latest.head)) {
      stop('備份的 commit 不存在於本機與 GitHub：另一台電腦可能有新成果但沒有成功 push。請回報使用者，必要時從該處快照取回。');
    } else if (isAncestor(latest.head, head)) {
      warn('G 槽備份比本機舊。本機確認是最新版後，先執行 node scripts/backup.mjs 補上。');
    } else if (isAncestor(head, latest.head)) {
      warn('備份比本機新。請先 git pull（GitHub 也有時）或回報使用者。');
    } else {
      stop('備份與本機分歧。請回報使用者。');
    }
  }
  if (remoteHead && latest.head && latest.head !== remoteHead && hasCommit(latest.head) && isAncestor(remoteHead, latest.head)) {
    warn('備份比 GitHub 新（上次收工的 push 可能失敗）');
  }
  if (latest.dirty) warn('上次備份時有未提交修改，這些修改只存在備份快照中，GitHub 沒有。');

  // 快照完整性（也用來確認 Google 雲端硬碟已同步完成）
  if (latest.snapshot) {
    const snap = join(base, 'snapshots', latest.snapshot);
    if (!existsSync(snap)) {
      warn(`快照 ${latest.snapshot} 不存在${root.cloud ? '（可能仍在同步）' : ''}`);
    } else {
      const size = statSync(snap).size;
      if (latest.snapshotBytes && size !== latest.snapshotBytes) {
        warn(`快照大小不符（${size} / 應為 ${latest.snapshotBytes}）${root.cloud ? '，可能仍在同步' : ''}`);
      } else if (latest.snapshotSha256) {
        const sha = await sha256File(snap);
        if (sha === latest.snapshotSha256) ok(`快照完整（SHA-256 相符：${latest.snapshot}）`);
        else warn('快照 SHA-256 不符，可能仍在同步或已損毀');
      }
    }
  }
}

function finish() {
  console.log(lines.join('\n'));
  console.log('-----');
  if (level === 0) console.log('結論：✅ 三處一致，可以開工。');
  else if (level === 1) console.log('結論：⚠ 有需要注意的項目。請先把上面 ⚠ 項目告訴使用者，確認後再開工。');
  else console.log('結論：❌ 不可直接開工。請把上面 ❌ 項目回報使用者，不得自行覆蓋、重設或刪除。');
  console.log('（下一步：閱讀 WORKLOG.md 最上方「目前進度」，並用幾句話回報目前版本、上次進度、這次要做什麼）');
  process.exit(0);
}
