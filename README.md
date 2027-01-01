# AI虛擬辦公室（ai-office）

一間看得到 AI 同事在做什麼的網頁辦公室，手機和電腦都能開。給 Angus 自己用。

- 網址：https://angustime.github.io/ai-office/
- 沒有輸入金鑰時只會看到示範畫面，內容都是假的。

## 功能

- **會議室**：Claude、ChatGPT、Gemini、Muse。有會議時四位會進會議室。
- **辦公桌**：Codex、Claude Code。有工作時會坐下來做事。
- **主管室**：列出等 Angus 處理的事（等你回答、等你拍板、等你審核）。
- 需要 Angus 時，角色會舉手，旁邊出現連結，一按就打開對話、PR 或會議紀錄。
- 閒著時會散步、喝咖啡、上洗手間。
- **白板**：顯示共同工作規則，手機和電腦看到的一樣。按「到 GitHub 編輯」修改。
- 每 2 分鐘更新一次，網頁在背景時暫停。

## 第一次使用：建立唯讀金鑰

1. 打開 https://github.com/settings/personal-access-tokens/new ，名稱填 `ai-office`，選到期日。
2. Repository access 選 **All repositories**。
3. Permissions 加入 **Issues** 和 **Pull requests**，都選 **Read-only**。
4. 產生後複製，到網頁的「設定」貼上。手機和電腦各做一次貼上的動作。

金鑰只存在該裝置的瀏覽器，只會送到 GitHub。手機遺失時，到 GitHub 刪除這組金鑰就會失效。

## 工作單怎麼寫，辦公室才看得懂

在**各專案自己的** GitHub 儲存庫開工作單（issue），用標籤表示狀態：

| 標籤 | 意思 |
|---|---|
| `Codex` 或 `Claude Code` | 由誰執行 |
| `工作中` | 正在做 |
| `等你回答` | 有問題要問 Angus |
| `等你審核` | 做好了，等 Angus 看 |

- 沒有狀態標籤的工作單會顯示「待開始」。
- PR 不用加標籤：草稿是「工作中」，開放中是「等你審核」，合併後是「完成」。
- 關閉的工作單是「完成」，顯示 7 天。以「不做了」關閉的不顯示。
- 要讓連結打開 AI 對話頁，在內文加一行：`對話：https://claude.ai/code/...`

會議和白板放在**私人**儲存庫 `ai-office-notes`：

- 會議：開一張加上 `會議` 標籤的單，內文寫 `會議紀錄：<Google 文件網址>`。要 Angus 決定時加 `等你拍板`，結束就關閉。
- 某位成員有問題時，再加上該成員的名字（例如 `Gemini`）和 `等你回答`。
- 白板：一張加上 `白板` 標籤的單，標題和內文就是白板內容。可加一行 `會議資料夾：<Google 雲端硬碟網址>`。

連結只接受 GitHub、Claude、ChatGPT、Gemini、Meta AI、Google 文件和雲端硬碟。公開儲存庫裡陌生人開的單不會顯示。

## 在電腦上執行

需要 Node.js，不用安裝任何套件。

- 看網頁：`node scripts/serve.mjs`，打開 http://localhost:4173
- 測試：`node --test`
- 開工檢查：`node scripts/check-latest.mjs`
- 收工備份：`node scripts/backup.mjs`

## 資料放在哪裡

| 東西 | 位置 |
|---|---|
| 程式、壓縮過的圖 | 這個儲存庫 |
| 美術原檔（v5 定稿） | Google 雲端硬碟「AI 辦公室／美術素材 v5（定稿）」 |
| 會議紀錄 | Google 雲端硬碟「AI 辦公室」 |
| 會議單、白板 | 私人儲存庫 `ai-office-notes` |
| 專案快照 | G 槽 AI_Projects_Backup |

不使用付費 API。
