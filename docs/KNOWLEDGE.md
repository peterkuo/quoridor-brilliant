# quoridor-brilliant 專案知識庫

> 本檔為 `quoridor-brilliant`（步步為營妙手大師）專案專屬知識（≤ 150 行）。

## 🎯 願景、憲法與真人原話
- 介面與按鈕與 `quoridor` 一致：跟電腦對戰提供 AI 棋風（標準／魔術師／陪練餵球，陪練預設不提示、可開分級提示）；我方 `◎ 評估` 提供 `off`／偏好妙手／主動鋪局／浪漫冒險，搭配多步編號虛影牆與虛影棋子（`②③④`）＋青色 `!!` 標記；擺殘局彈窗內建 6 組精選封牆起手；名局打譜提供 `!! 妙手` 分類與一鍵跳轉。
- 零母版殘留鐵律：統計（GoatCounter）、歷史版本下載檔名、封存隔離前綴、`.webapp-kit`、PWA manifest、sitemap 全數指向 `quoridor-brilliant`。

## 💡 給人看的技術真相與決策依據
- **引擎**：純 JS 靜態緩衝雙向 BFS + 關鍵切點牆剪枝 + Zobrist 置換表 + 確定性 PVS Alpha-Beta + 無牆精確算透（`ai.js`），100% 離線零依賴。
- **步步為營 `!!` 定義**：涵蓋最後一牆逆轉（`last_wall_brilliant`）、遠距幽靈牆（`remote_wall_brilliant`，離對手曼哈頓距離 ≥ 3 仍迫使繞路 ≥ 2 步）、繞道陷阱（`detour_trap_brilliant`，迫使繞路 ≥ 3 步或反轉路徑競速）、斜跳穿牆（`diagonal_jump_brilliant`）與唯一解防守。
- **`#evalPanel` 響應式設計**：`quoridor` 本身在操作列下方擁有獨立 `#evalPanel`，將 `#evalBrilliantSelect` 置於 `#evalPanel` 內可同時保持桌機與 390px 手機零裁切、零堆疊。

## ⭐ 核心決策與踩坑解法
- `brilliant.js` 嚴禁在註解中出現裸字 `localStorage`，僅保留直接 `localStorage.getItem/setItem/removeItem` 呼叫，以通過 `tools/history.mjs` 封存隔離檢查。
- 猜著模式（`studyGuessMode`）下自動隱藏虛影牆、虛影棋子與評估標記；匯出／分享時標記 `data-share-omit="1"`。
