# AI虛擬辦公室（ai-office）

一間看得到 AI 同事在做什麼的網頁辦公室，手機和電腦都能開。給 Angus 自己用。

- 網址：https://angustime.github.io/ai-office/
- 沒有輸入金鑰時只會看到示範畫面，內容都是假的。

## 功能

- **常駐六位**：Angus 坐主管室，ChatGPT、Claude、Gemini、Claude Code 固定坐上排，Codex 坐下排右邊。不管有沒有工作都在，會在座位、Angus 辦公室、咖啡吧、洗手間之間走動。
- **做專案**：Claude Code 和 Codex 在自己的位子做，名牌加上專案簡稱。同時做好幾個專案時，多的專案各派一位同造型的人手，從門口進來坐其他 3 張桌子，做完或收工就離開。
- 坐一陣子會自己去喝咖啡或上洗手間，再回座位。有事要問 Angus 時會留在座位舉手。
- **對話框**：點人物、對話框或清單標題，直接看回報、輸入回覆，或標成完成，不用到 GitHub。也可以在這裡交代新工作；Claude Code 和 Codex 要選專案。
- **打開 AI App**：電腦優先開桌面版，手機優先開手機版，也可以選網頁版。在電腦上按「手機版」會出現 QR code，用手機掃。Gemini 桌面版不能從網頁打開。
- **派工**：點 ChatGPT、Claude、Gemini（查資料、回答問題）或 Codex、Claude Code（改專案的程式，要選專案）交代工作，家裡電腦會自己叫它開工，做完舉手。回覆後會接著做，直到按「可以，這件完成」。見下方「自動開工」。
- **會議室**：點會議室、寫下題目，按「開始三輪討論」：各自看法（同時寫、互相看不到）→ 互相檢查 → 各自結論，最後由 Angus 決定。小問題按「只問一句」，寫 `@Gemini` 就只問那一位。決定不了就寫下方向，按「再討論三輪」。順序由程式控制。
- **專案簡報**：會議裡的 AI 看不到專案。在會議室或 Claude Code、Codex 的視窗按「寫專案簡報」，選專案、寫題目，寫好會舉手。看過後按「帶去會議室」，會放進輸入框，修改後再自己送出。
- **會後派工**：開會時可以選專案，第三輪結束後會列出分工單（最多兩件）。每件選由 Claude Code 或 Codex 做，也可以先改內容，按「派出這 1 件」才開始。選「討論完直接派」就照建議的人選自動派；公開專案、或還有事要 Angus 決定時不會直接派。可以在「會後派工」寫下決定，再按「列出分工單」重列一張，會議結束後也可以，不會重新開會。大家有共識的最多兩件；要不要做還沒決定的也最多列兩件，預設「先不做」，選了由誰做才會派。
- **審查**：派給 Claude Code 或 Codex 時，可以選「請另一位審查」。做完自動送審，審查的人只能看、不能改；新加的連結由派工程式先試開；有改到網頁時，他會在背後的手機大小瀏覽器實際按按鈕、輸入、換頁，再寫「實際操作」和「沒試到」。有問題時按「請 ○○ 照審查修改」，改完自動再審一次。沒先選的，做完後也可以按「請 ○○ 審查」。審查通過也不會自己上線，還是要按「可以」。每審一次會多用一次方案額度。
- **三塊白板**：注意事項（可以修改）、會議議事規則、今日工作日誌（預設今天；可以翻到任何一天，或用關鍵字搜尋以前的工作和對話，點標題看內容）。
- 點小視窗外面就能關掉，沒送出的字會留著。
- ChatGPT、Claude、Gemini 接到工作單時（例如請 ChatGPT 生圖），在自己的位子工作，名牌加上專案簡稱。
- **主管室清單**：等你回答、等你拍板、等你審核的事。
- **白板**：三塊在上排桌子上方排成一排，點一下看完整內容，可以直接新增或修改。手機和電腦看到的一樣。
- **魚缸**：立體的，魚會前後繞著游，魚、水草和氣泡會動。點不到魚。裝置設定「減少動態」時會停住。
- 每 2 分鐘更新一次，網頁在背景時暫停。網站有新版時會自動換上，不用手動重新載入。

## 第一次使用：建立金鑰

1. 打開 https://github.com/settings/personal-access-tokens/new ，名稱填 `ai-office`，選到期日。
2. Repository access 選 **All repositories**。
3. Permissions 加入 **Issues**（選 **Read and write**）和 **Pull requests**（選 **Read-only**）。
4. 產生後複製，到網頁的「設定」貼上。手機和電腦各做一次貼上的動作。

已經有唯讀金鑰時：到 https://github.com/settings/personal-access-tokens 點 ai-office → Edit，把 Issues 改成 Read and write → Update。金鑰不會變，不用重新貼。沒有改的話只能看，不能回覆。

金鑰只存在該裝置的瀏覽器，只會送到 GitHub。手機遺失時，到 GitHub 刪除這組金鑰就會失效。

## 工作單怎麼寫，辦公室才看得懂

在**各專案自己的** GitHub 儲存庫開工作單（issue），用標籤表示狀態：

| 標籤 | 意思 |
|---|---|
| `Codex`、`Claude Code` 或 `ChatGPT` | 由誰執行 |
| `工作中` | 開工，人物入座 |
| `等你回答` | 有問題要問 Angus，人物舉手 |
| `等你審核` | 做好了，等 Angus 看，人物舉手 |
| `收工` | 今天先到這裡，人物停止工作、回到平常的活動。再開工時拿掉 |

- 沒有狀態標籤的工作單會顯示「待開始」。
- PR 不用加標籤：草稿是「工作中」，開放中是「等你審核」，合併後是「完成」。
- 關閉的工作單是「完成」，顯示 7 天。以「不做了」關閉的不顯示。
- 要讓連結打開 AI 對話頁，在內文加一行：`對話：https://claude.ai/code/...`

會議和白板放在**私人**儲存庫 `ai-office-notes`：

- 從網頁開的會議，討論內容留在會議單裡。也可以自己開一張加上 `會議` 標籤的單，內文寫 `會議紀錄：<Google 文件網址>`。要 Angus 決定時加 `等你拍板`，結束就關閉。
- 某位成員有問題時，再加上該成員的名字（例如 `Gemini`）和 `等你回答`。
- 專案簡稱：一張加上 `專案簡稱` 標籤的單，一行寫一個，例如 `nihongo_daily：日語`。沒寫的專案顯示儲存庫名稱。
- 白板：一張加上 `白板` 標籤的單，標題和內文就是白板內容。可加一行 `會議資料夾：<Google 雲端硬碟網址>`。

連結只接受 GitHub、Claude、ChatGPT、Gemini、Meta AI、Google 文件和雲端硬碟。公開儲存庫裡陌生人開的單不會顯示。

## 自動開工（家裡電腦）

`scripts/worker.mjs` 在電腦背後執行，登入 Windows 就會啟動，約每 20 秒看一次有沒有新交代的工作或回覆（檢查不用 AI 額度）。

| 人物 | 能做什麼 | 限制 |
|---|---|---|
| ChatGPT、Claude、Gemini | 上網查資料、回答問題 | 不能讀寫電腦的檔案，不能傳圖片 |
| 會議室 | ChatGPT、Claude、Gemini 討論 | 同上；三輪討論每位發言 3 次，比較花額度 |
| Codex、Claude Code | 修改選定的專案 | 在獨立副本裡改，不能寫入別的資料夾 |

- 同一張工作單是同一段對話，AI 記得前面說過的話。每位一次做一件，不同人可以同時做。
- 改好後在隔離環境跑自動測試（沒有網路，只能寫副本）；有網頁的專案附上「先看改好的樣子」（只有這台電腦打得開）。
- 按「可以，上線並完成」或「可以，存好並完成」才會合併、推上 GitHub、備份。回報會先寫明按下去會怎樣：推上去會自動更新的網站才會跟著上線，其他要到 Claude Code 對話發布。
- 審查時實際操作網頁：`scripts/operate.mjs` 在背後開手機大小的 Edge，照審查的 AI 說的步驟做，一次最多 8 步、最多來回 10 次。瀏覽器是全新的，沒有登入，只開得了這份預覽，不連外面。只改文件或測試、專案沒有網頁時不操作，審查裡會寫明。
- 網頁需要的公開資料可以先錄起來：`node scripts/record-sample.mjs 儲存庫 本機預覽網址 步驟檔.json`，存在 `AI_Projects_Tools\office\samples`（備份在 G 槽本專案的資料夾，不放 GitHub）。操作時日期會固定在錄的那天。畫面改成要讀新的資料時要重錄。
- 改到備份、發布、登入、套件或規則檔時不能從網頁核准，要到 Claude Code 對話處理。
- 各專案的設定在 `AI_Projects_Tools\office\projects.json`（備份在 G 槽本專案的資料夾）。新專案要加進去才會自動開工。
- 使用 Claude 和 ChatGPT 方案的額度，不用 API 金鑰。額度用完會舉手說明。Claude 的「額外用量」要保持關閉，才不會另外收費：https://claude.ai/settings/usage
- Gemini 用 Google 官方的 Antigravity CLI（`%LOCALAPPDATA%\agy\bin\agy.exe`）和 Google 帳號的免費額度，每週重算。權限寫在這台電腦的 `AI_Projects_Tools\office\gemini.json`：不能讀寫檔案、不能執行指令、不會超額扣點數。換電腦時要重新安裝、登入，並在 `/config` 把 Enable Telemetry 關掉。
- Google 仍會為了提供服務和安全使用部分內容，不要請 Gemini 處理公司資料、個人資料或密碼。
- 電腦關機或睡眠時不會動，開機後補做（7 天內的）。
- 單次最多 30 分鐘，超過會停下來舉手。
- 網頁派的工作和會議不會出現在 Claude、ChatGPT、Gemini App 的聊天列表，因為是用指令版執行的。完整內容在工作單裡，從網頁或 GitHub 看。
- 記錄在 `AI_Projects_Tools\office\log.txt`。「不做了」關閉的工作，副本留在 `AI_Projects_Tools\office\copies`。
- 停用：`powershell -ExecutionPolicy Bypass -File C:\projects\ai-office\scripts\install-worker.ps1 -Remove`。重新安裝：拿掉 `-Remove`。

## 自動打卡（家裡電腦的 Claude Code）

Claude Code 改到 angustime 的專案檔案時，會在背後執行 `scripts/punch.mjs`，把工作單標成「工作中」；沒有工作單就開一張「開發中（自動打卡）」。Angus 在對話只說「收工」時，自動標成「收工」。不用打開辦公室網頁。

- 設定在 `C:\Users\<使用者>\.claude\settings.json` 的 `hooks`（PostToolUse 和 UserPromptSubmit）。要停用就刪掉這兩段。
- 失敗不影響開發，原因記在 `AI_Projects_Tools\punch\log.txt`。
- 只在這台電腦有效。雲端和其他電腦仍靠各專案規則檔，由 AI 自己打卡。
- Codex 的共用規則在 `.codex\AGENTS.md`，由 Codex 自己打卡。

## 自動讀取回覆（家裡電腦的 Claude Code）

Angus 每次對 Claude Code 說話時，會先執行 `scripts/replies.mjs`，把在網頁送出的新回覆和新交代的工作交給它，約多花 1～2 秒。

- 也會把辦公室派工 7 天內的進度（做了什麼、審查結果、上線了沒）交給 Claude Code，由它先講給 Angus 聽；同一個對話有變化才再說。
- Codex 讀這台電腦的 `AI_Projects_Tools\office\news\<儲存庫>.md`（派工程式每次回報時更新，只留 15 則），規則寫在 `.codex\AGENTS.md`。
- 雲端和手機的對話讀不到這兩個，靠各專案的工作日誌；派工做完都會寫進日誌。
- 在專案資料夾：讀那個專案的回覆。在 `C:\projects`：讀這個對話做過的專案，其他專案只提醒一次。
- 只讀 7 天內、由 Angus 帳號從網頁送出的回覆。標成 Codex、ChatGPT、Gemini 的工作單和會議不讀。
- 每則只給一次，記錄在 `AI_Projects_Tools\punch\replies-seen.json`。
- 設定在 `.claude\settings.json` 的 UserPromptSubmit。要停用就刪掉 `replies.mjs` 那一段。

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
