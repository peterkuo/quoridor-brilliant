# Handoff — `quoridor-brilliant` (步步為營妙手大師)

- **狀態**：`v001` 首發本機開發與硬防線驗收完成，**待 GH 發布員單線建倉、推送、啟用 GitHub Pages 並投遞 `directory-queue`**。
- **核心技術**：純 JS 雙向 BFS＋PVS Alpha-Beta 步步為營引擎（MIT 授權，支援單檔離線 `offline.html`）＋ `QuoridorBrilliant`（最後一牆逆轉、遠距幽靈牆、繞道陷阱、斜跳穿牆 `!!` 判定、多步編號虛影牆／虛影棋子預覽、魔術師／陪練 AI、6 組精選封牆起手、名局 `!!` 專區與跳轉）。
- **驗證紀錄**：
  - `node tools/offline.mjs`：已重建單檔 `offline.html`
  - `node --test tools/verify.mjs tests/quoridor-brilliant.test.mjs`：全數 PASS（含零母版殘留回歸測試）
  - `node ../webapp-kit/tools/test-profile.mjs . --require-confirmed`：PASS
  - `node ../webapp-kit/tools/stability-lint.mjs . --strict`：0 error(s), 0 warn(s)
  - `node ../webapp-kit/tools/stability-smoke.mjs .`：8/8 gates PASS
  - 獨立唯讀評審團 2.1（Round 1 一發通過，實看桌機／手機 5 張截圖與零殘留稽核）：**96 / 100 PASS**（0 P0、0 P1、1 minor P2）
- **下一步（交 GH 發布員）**：
  1. 建立公開倉 `peterkuo/quoridor-brilliant` 並推送 `main`
  2. 啟用 GitHub Pages（`https://peterkuo.github.io/quoridor-brilliant/`）
  3. 投遞 `directory-queue` 登記至 `webApps` 總目錄

## 2026-12-29 多語增量（v002）

修正牆向、先後手、主要按鍵，防止難度切換覆寫語言偏好。依 R234 r2 核對 18 語入口、德語與阿語切換及已存偏好，已重建 offline.html。verify、嚴格 lint、smoke 通過。由 v001 升至 v002。僅複驗此變動及直接影響，未重評整款。

## v003 回歸檢查

切桌時撤銷單人 AI，防止舊局干預新局。R252 檢查局面與控制權，保留正常單人回合。另處理重新開局時沿用舊計時器。離線測試直接使用檔案網址，避免中文與空白路徑被二次編碼。
