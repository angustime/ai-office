// 收工完整備份：推送 GitHub，並把整個專案（含 .git）打包成快照，寫入 Google 雲端硬碟（G 槽）。
// 用法：node scripts/backup.mjs            （全部都做）
//       node scripts/backup.mjs --no-push  （不推 GitHub，只做快照備份）
//       node scripts/backup.mjs --force    （略過「備份比本機新」防呆；必須先得到使用者同意）
//
// 每個備份位置的結構：<根目錄>\AI虛擬辦公室_ai-office\
//   snapshots\<名稱>_<時間>_<commit>.zip   完整快照（含 .git，解壓即可接續開發）
//   latest.json / 最新版.txt                最新一次備份的版本資訊（開工檢查用）
//   backup-log.txt                          歷次備份紀錄
// 快照只保留最新 5 份，更舊的自動清掉（使用者 2026-12-25 決定）；其他檔案都不刪除。
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, appendFileSync, readdirSync, rmSync, statSync, existsSync, copyFileSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { hostname, tmpdir } from 'node:os';
import {
  PROJECT, NAME, EXCLUDE_DIRS, backupRoots, baseOf, git, isRepo, hasCommit, isAncestor, readLatest, sha256File, stamp,
} from './lib/common.mjs';

const args = process.argv.slice(2);
const NO_PUSH = args.includes('--no-push');
const FORCE = args.includes('--force');
const BOM = '\uFEFF'; // 讓 Windows 記事本正確顯示中文
const results = [];
let failed = false;

if (!isRepo()) fail('本資料夾不是 Git 儲存庫，請先 git init 並 commit。');
const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).out;
const head = git(['rev-parse', 'HEAD']).out;
if (!head) fail('Git 尚無任何 commit，請先 commit。');
const branches = git(['for-each-ref', '--format=%(refname:short)=%(objectname:short)', 'refs/heads']).out.split('\n').join(' ');
const dirty = git(['status', '--porcelain']).out.length > 0;

// 1. 先檢查所有備份位置：路徑存在、且沒有比本機新的備份（避免舊版覆蓋新版）
const roots = backupRoots();
const usable = [];
for (const root of roots) {
  if (!existsSync(root.path)) {
    results.push(`✗ ${root.label}：找不到 ${root.path}（磁碟未連接或雲端硬碟未啟動），此處未備份`);
    failed = true;
    continue;
  }
  const latest = readLatest(root);
  if (latest && latest._error && !FORCE) fail(`${root.label} 的 latest.json 無法讀取（${latest._error}），為避免覆蓋請先回報使用者。`);
  if (latest && !latest._error && latest.head && latest.head !== head && !FORCE) {
    if (!hasCommit(latest.head)) {
      fail(`${root.label} 的備份 commit ${latest.head.slice(0, 7)}（${latest.computer}，${latest.time}）不存在於本機。\n  另一台電腦可能有更新的成果。請先 git fetch/pull 或回報使用者；確認可覆蓋時才用 --force。`);
    }
    if (!isAncestor(latest.head, head)) {
      fail(`${root.label} 的備份（${latest.head.slice(0, 7)}，${latest.computer}，${latest.time}）不是本機 HEAD 的舊版本，可能比本機新或已分歧。\n  請先回報使用者；確認可覆蓋時才用 --force。`);
    }
  }
  usable.push(root);
}

// 2. 推送 GitHub
let pushed = 'skipped';
if (NO_PUSH) {
  results.push('· 依參數略過 GitHub 推送');
} else if (!git(['remote', 'get-url', 'origin']).ok) {
  results.push('✗ 尚未設定 GitHub 遠端 origin，未推送');
  pushed = 'no-remote';
  failed = true;
} else {
  const p = git(['push', '-u', 'origin', branch], { timeout: 120000 });
  if (p.ok) {
    const v = git(['rev-parse', `origin/${branch}`]).out;
    pushed = v === head ? 'ok' : 'mismatch';
    results.push(v === head ? `✓ GitHub：origin/${branch} = ${head.slice(0, 7)}` : `✗ 推送後遠端 HEAD 不符（${v.slice(0, 7)}）`);
    if (v !== head) failed = true;
  } else {
    pushed = 'failed';
    failed = true;
    results.push(`✗ 推送 GitHub 失敗：${p.err.split('\n')[0]}（快照備份照常進行）`);
  }
}

if (usable.length === 0) fail('沒有任何可用的備份位置。');

// 3. 建立 zip 快照（Windows 內建 tar.exe，含隱藏 .git；檔名以 UTF-8 存）
const t = stamp();
const zipName = `${NAME}_${t.file}_${head.slice(0, 7)}.zip`;
const tmpZip = join(tmpdir(), zipName);
try {
  execFileSync('C:\\Windows\\System32\\tar.exe', [
    '--options', 'hdrcharset=UTF-8', '-a', '-c', '-f', tmpZip,
    ...EXCLUDE_DIRS.flatMap((d) => ['--exclude', d]),
    '-C', dirname(PROJECT), basename(PROJECT),
  ], { stdio: 'ignore' });
} catch (e) {
  fail(`建立快照失敗：${e.message}`);
}
const bytes = statSync(tmpZip).size;
const sha = await sha256File(tmpZip);
results.push(`· 快照：${zipName}（${Math.round(bytes / 1024)} KB）SHA-256 ${sha.slice(0, 16)}…`);

// 4. 寫入每個備份位置，並重新計算雜湊確認複製正確
for (const root of usable) {
  const base = baseOf(root);
  const snaps = join(base, 'snapshots');
  try {
    mkdirSync(snaps, { recursive: true });
    const snapPath = join(snaps, zipName);
    copyFileSync(tmpZip, snapPath);
    const copySha = await sha256File(snapPath);
    if (copySha !== sha) throw new Error('複製後 SHA-256 不符');

    const latestJson = {
      project: NAME, time: t.human, computer: hostname(), path: PROJECT,
      branch, head, branches, dirty, pushed,
      snapshot: zipName, snapshotBytes: bytes, snapshotSha256: sha,
    };
    writeFileSync(join(base, 'latest.json'), JSON.stringify(latestJson, null, 2) + '\n', 'utf8');
    writeFileSync(join(base, '最新版.txt'),
      `${BOM}時間：${t.human}\n電腦：${hostname()}\n目前分支：${branch}\nHEAD：${head.slice(0, 7)}\n分支：${branches}\n未提交變更：${dirty ? '有' : '無'}\nGitHub 推送：${pushed}\n快照：${zipName}\n還原方式：解壓快照即得完整專案（含 .git）\n`, 'utf8');
    appendFileSync(join(base, 'backup-log.txt'),
      `${t.file}  computer=${hostname()}  branch=${branch}  HEAD=${head.slice(0, 7)}  dirty=${dirty}  push=${pushed}  snapshot=${zipName} (${Math.round(bytes / 1024)}KB)  sha256=${sha}\n`, 'utf8');
    results.push(`✓ ${root.label}：${snapPath}（雜湊相符）`);
    const KEEP = 5;
    // 只留最新 KEEP 份。走到這裡代表新快照已核對成功；刪掉的檔案會進 Google 雲端硬碟的垃圾桶
    const old = readdirSync(snaps).filter((f) => f.startsWith(`${NAME}_`) && /_\d{8}_\d{6}(_[0-9a-f]+)?\.zip$/.test(f) && f !== zipName).sort().reverse().slice(KEEP - 1);
    try {
      for (const f of old) rmSync(join(snaps, f));
      if (old.length) results.push(`✓ 快照只留最新 ${KEEP} 份，已清掉 ${old.length} 份舊的`);
    } catch (e) {
      results.push(`⚠ 舊快照沒有清完：${e.message}（新快照已存好）`);
    }
  } catch (e) {
    failed = true;
    results.push(`✗ ${root.label}：寫入失敗（${e.message}）`);
  }
}
rmSync(tmpZip, { force: true });

if (dirty) results.push('⚠ 有未提交的修改：已進快照，但 GitHub 沒有這些修改。');
if (usable.some((r) => r.cloud)) results.push('· 提醒：本機複製完成 ≠ 雲端上傳完成，請確認 Google 雲端硬碟電腦版顯示「已同步」。');

console.log('===== AI虛擬辦公室 收工備份 =====');
console.log(results.join('\n'));
console.log(failed ? '結果：✗ 有項目未完成，請如實回報。' : '結果：✓ 全部完成。');
process.exit(failed ? 1 : 0);

function fail(msg) {
  console.log('===== AI虛擬辦公室 收工備份 =====');
  if (results.length) console.log(results.join('\n'));
  console.log(`✗ ${msg}`);
  console.log('備份未完成。');
  process.exit(2);
}
