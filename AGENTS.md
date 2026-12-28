# quoridor-brilliant 專案規則

- 語言：使用繁體中文（台灣）。
- 授權：**MIT License**（純 JS 雙向 BFS＋PVS Alpha-Beta 步步為營引擎＋`QuoridorBrilliant` 妙手分類器，無外部執行期依賴）。
- 獨立專案：派生自 `quoridor`，**嚴禁殘留母版 URL／slug**（含 `site.js` GoatCounter `/quoridor-brilliant/`、`versions.js` 歷史檔名、`sw.js`、`manifest.webmanifest`、`sitemap.xml`、`.webapp-kit`、`tools/history.mjs`、`tools/directory-names.mjs`、`tools/verify.mjs`、`app.js` `CANONICAL_URL` 與 PvP 命名空間），由 `tests/quoridor-brilliant.test.mjs` 鎖死回歸測試。
- 主列介面與 `quoridor` 一致（無額外堆疊按鈕），妙手評估選單收於 `#evalPanel` 內且僅在開啟評估時顯示；AI 棋風／虛影步數／陪練提示收於設定；6 組精選封牆起手收於擺殘局彈窗；名局 `!!` 專區與跳轉收於名局打譜。
- 每次修改程式碼後必須重建單檔 `node tools/offline.mjs`，並通過 `node --test tools/verify.mjs tests/quoridor-brilliant.test.mjs`、`stability-lint --strict` 與 `stability-smoke`。
