# AI虛擬辦公室（ai-office）專案規則

## 專案是什麼
把 GitHub 工作單和 PR 的狀態畫成一間 AI 辦公室的網頁，給 Angus 自己在手機和電腦上看。

## 位置
- 本機：C:\projects\ai-office
- GitHub：https://github.com/angustime/ai-office（公開）
- G 槽：G:\我的雲端硬碟\AI_Projects_Backup\AI虛擬辦公室_ai-office
- 正式網址：https://angustime.github.io/ai-office/
- 推上 main 會不會自動更新網站：會
- 會議單和白板：https://github.com/angustime/ai-office-notes（私人）

## 開工（必做）
執行 `node scripts/check-latest.mjs`，比較本機、GitHub、G 槽，確認是最新版才能開始。版本不同先更新到最新版；有衝突先問我。再讀 WORKLOG.md 最上方。

## 收工（必做）
`node --test` → 更新 WORKLOG.md → 提交 → `node scripts/backup.mjs`（推上 GitHub、完整快照存到 G 槽）→ 回報結果。

## 辦公室打卡（每次開發都要做）

Angus 用「AI 虛擬辦公室」網頁看誰在做什麼，網頁只看得懂 GitHub 工作單（issue）的標籤。Angus 已同意 AI 直接建立和更新本專案的工作單，不用每次問。只是回答問題、沒有要改東西時不用打卡。

辦公室只是用來看狀態，偶爾共同討論和派工。Angus 平常直接在各個 AI App 裡處理事情，不需要打開辦公室：問題照樣在對話裡直接問，打卡由 AI 自己在背後做，不要叫 Angus 去網頁操作。

1. **開工**：先找這件事有沒有開著的工作單：`gh issue list -R angustime/ai-office --state open`。
   - 沒有就開一張：`gh issue create -R angustime/ai-office --title "簡短說明要做的事" --body "內容" --label "Claude Code" --label "工作中"`
   - 有就沿用：`gh issue edit 編號 -R angustime/ai-office --add-label "Claude Code,工作中" --remove-label "收工,等你回答,等你審核"`
   - 名字標籤寫實際執行的工具：`Claude Code`、`Codex` 或 `ChatGPT`，只留一個。
2. **有問題要問 Angus**：拿掉 `工作中`，加上 `等你回答`。得到回答後改回 `工作中`。
3. **做完**：拿掉 `工作中`，加上 `等你審核`，留言說明做了什麼和測試結果。Angus 說可以之後才關閉工作單。
4. **Angus 說「收工」**：拿掉 `工作中`，加上 `收工`。還沒處理的 `等你回答`、`等你審核` 要保留。收工備份照常做。

- `工作中`、`等你回答`、`等你審核` 同時只留一個。
- 工作單不可以寫密碼、金鑰或個人資料。**本儲存庫是公開的**，任何人都看得到工作單：只寫簡短的工作說明，不可以寫公司資料、其他專案的內容或對話網址。
- 沒有 `gh` 時（例如雲端環境），改用當下可用的 GitHub 工具。打卡失敗不用停下開發，但要告訴 Angus。

## 在外面用手機（雲端）修改時
G 槽連不上不用停。不做 G 槽備份，改在 WORKLOG.md 最上方加「待辦：G 槽備份尚未更新」，不可以說已備份。

## 開發總覽
新增網站、工具、軟體或服務時，更新「我的開發專案總覽.xlsx」中本專案的工作頁。

## 不在 GitHub 上的必要檔案
美術原檔：G:\我的雲端硬碟\AI 辦公室\美術素材 v5（定稿）。專案內是轉成 WebP 的版本。

## 這是公開儲存庫
- 不可以寫入金鑰、密碼、個人信箱，也不可以寫入其他私人專案的工作單內容。
- 提交用的信箱是 GitHub 的 noreply 信箱，不要改成個人信箱。

## 已決定的事
- 2027-01-02：儲存庫公開，網頁用金鑰讀取。原因：免費方案的 GitHub Pages 需要公開，私人專案內容不能外流。
- 2027-01-02：Angus 要在網頁上直接回覆、改白板，不要跳到 GitHub。金鑰的 Issues 改成可讀寫，其他維持唯讀；只有 Angus 按下按鈕才寫入。
- 2027-01-02：會議用 GitHub 會議單表示狀態，紀錄留在 Google 雲端硬碟。
- 2027-01-02：白板寫所有專案都要遵守的工作規則，手機和電腦要同步。
- 2027-01-02：常駐人物是 Angus、Claude、ChatGPT、Gemini、Claude Code、Codex，不管有沒有工作都在辦公室。開會固定前四位。Muse 不出現（不確定能不能接進來）。
- 2027-01-02：Claude Code 和 Codex 在自己的位子做最早開始的專案；同時有其他專案才多派人手，一個專案一張桌子，標「收工」就離開。
- 2027-01-02：角色圖用人物名稱命名：angus（原本叫 codex，黑髮眼鏡男生）、claude、chatgpt、gemini；worker-1（原本叫 muse）是 Codex，worker-2（原本叫 claude-code）是 Claude Code。
- 2027-01-02：辦公室是輔助的顯示和討論工具，不是必經的工作流程。平常在各 AI App 直接處理。
- 2027-01-02：固定座位：Angus 在主管室，ChatGPT、Claude、Gemini、Claude Code 在上排，Codex 在下排右邊。沒開會時在座位、Angus 辦公室、咖啡吧、洗手間之間走動。
- 2027-01-02：白板縮小，放在上排桌子上方，不可以擋到任何物品。板上的字看不清楚沒關係，點開看內容。
- 2027-01-02：會議室旁是會動的魚缸（原本是窗戶）。
- 2027-01-02：打開 AI App 的順序是桌面版、手機版、網頁版。
- 2027-01-02：這台電腦的 Claude Code 改檔案時自動打卡；Codex 用共用規則檔。
- 2027-01-02：審查要實際操作網頁，不能只看程式和一張圖。操作的是還沒上線的那一份，瀏覽器不連外面、沒有登入；只改文件時不用。
- 2027-01-02：辦公室派工的進度要自動同步給 App 裡的 Claude Code 和 Codex，由它們先用一兩句話告訴 Angus。派工的對話不會出現在 App 清單。
- 2027-01-02：Angus 同意這台電腦的 Claude Code 自動讀取他在網頁送出的回覆。
- 2027-01-02：Angus 的椅子改成淺棕色，黑髮才不會和椅子混在一起、看起來像長髮。
- 2027-01-02：坐姿方向：一般辦公桌朝右下，老闆椅朝左下，會議室靠走道側看背面。
- 2027-01-02：Angus 同意在這台電腦安裝自動開工（`scripts/worker.mjs`）：在網頁點人物派工，AI 自己做、做完舉手，他沒說結束就繼續下一步。
- 2027-01-02：Angus 同意把自動開工開放到其他專案。各專案的測試、預覽和備份方式寫在這台電腦的 `AI_Projects_Tools\office\projects.json`（備份在本專案的 G 槽資料夾），不寫進公開的儲存庫。新專案要加進去才會自動開工。
- 2027-01-02：按「可以」只會合併和備份；推上去會自動更新的網站才會跟著更新。其他專案的發布、安裝到裝置、APP 打包，仍到 Claude Code 對話處理。
- 2027-01-02：自動開工只用方案登入，不用 API 金鑰；要另外收費就不做。改好的內容等 Angus 按「可以，上線並完成」才上線。
- 2027-01-02：Angus 同意安裝 Google 的 Antigravity CLI，讓 Gemini 也能自動開工。只用免費額度，不開超額點數；只能上網查資料，權限寫在這台電腦的 `AI_Projects_Tools\office\gemini.json`，不可放寬。「Enable Telemetry」由 Angus 關閉。
- 2027-01-02：會議照議事規則進行：三輪（各自看法、互相檢查、各自結論），順序由程式控制，最後由 Angus 決定。規則只寫在 `js/rules.js`，白板和給 AI 的說明都讀它；改規則要先問 Angus。討論內容留在私人儲存庫的會議單。
- 2027-01-02：辦公室有三塊白板：注意事項、會議議事規則、今日工作日誌。
- 2027-01-02：三塊白板在上排桌子上方排成對稱的一排。
- 2027-01-02：會後派工：討論結果由 Claude 列成分工單，最多兩件；每件由誰做由 Angus 選。預設 Angus 看過才派，也可以在開會時選「討論完直接派」；公開專案一律要先看過。做完照舊要 Angus 按「可以」才上線。
- 2027-01-02：人物走路要避開桌子、白板和牆，可以走斜線；進會議室、主管室和洗手間要走門，門會打開再關上。
- 2027-01-02：工作日誌要能找以前的紀錄（翻日期、搜尋），不限 7 天。
- 2027-01-02：會議裡的 AI 不可以自己讀 Angus 的專案，也不自動附專案內容。要討論專案時，由 Angus 請 Claude Code 或 Codex 寫簡報，他看過再自己貼進會議。
- 2027-01-02：三家的 AI 助理（dot、Duet、Muse）暫時不接進辦公室，沒找到官方的接入方法。
- 2027-01-02：點小視窗外面就關掉；派工和回覆成功要有明顯的訊息。
- 不使用付費 API。不用框架和套件，直接用瀏覽器執行。

## 程式在哪裡
- `js/status.js`：標籤和 PR 轉成狀態的規則（改規則時要一起改測試和 README）
- `js/github.js`：讀取和寫入 GitHub
- `js/apps.js`：打開各 AI App 的連結
- `js/aquarium.js`：魚缸
- `js/update.js`：有新版時自動換上
- `js/map.js`：走道、座位、前景遮罩的座標（以 1920×1080 背景為準）
- `js/scene.js`：角色動作和畫面
- `js/main.js`：清單、視窗、設定
- `scripts/punch.mjs`：自動打卡。這台電腦的 Claude Code 每次都會用到，搬移或改名前要先改 `.claude/settings.json`
- `scripts/replies.mjs`：自動讀取網頁回覆，同樣裝在 `.claude/settings.json`，搬移或改名前要先改設定
- `js/auto.js`：誰可以自動開工
- `js/walk.js`：走路和避障。障礙物在 `js/map.js` 的 OBSTACLES，移動桌子或白板時要一起改
- `js/doors.js`：會議室、主管室、洗手間會開的門
- `js/diary.js`：工作日誌翻日期和搜尋
- `js/brief.js`：「寫專案簡報」按鈕交代給寫程式的 AI 的內容
- `js/rules.js`：會議議事規則和發言順序（改了網頁要推上去，派工程式會自己換新）
- `scripts/worker.mjs`：自動開工的派工程式，由 Windows 排程在背後執行；安裝和移除用 `scripts/install-worker.ps1`。搬移或改名後要重新安裝
- `js/qr.js`：在電腦上選手機版時的 QR code
- `docs/魚缸圖指令.md`：請 ChatGPT 畫魚缸（選做）
- `docs/坐姿圖指令.md`：請 ChatGPT 再畫兩位做專案的人（選做）

## 一定要先問我
新增套件或服務、刪除檔案或資料、改變規格、花錢、公開、正式發布或送審。

完整規則：G:\我的雲端硬碟\AI_Projects_Backup\新專案開發規則.md
