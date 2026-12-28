# Quoridor Brilliant（步步為營妙手大師）

**線上直接遊玩**：https://peterkuo.github.io/quoridor-brilliant/

一款可完全離線遊玩的 9×9 步步為營妙手大師（Quoridor Brilliant，MIT 授權），內建雙向最短路徑 BFS＋關鍵切點剪枝＋PVS Alpha-Beta 六段 AI，強化「最後一牆逆轉、遠距幽靈牆、繞道陷阱、斜跳穿牆」`!!` 妙手判定、多步編號虛影牆與虛影棋子推演、魔術師／陪練餵球 AI、6 組精選封牆起手、名局打譜 `!!` 專區與一鍵跳轉，以及零伺服器 WebRTC P2P 線上開房與觀戰。

## 本機開發與驗收
```powershell
node tools/offline.mjs
node --test tools/verify.mjs tests/quoridor-brilliant.test.mjs
node tools/preview.mjs 4186
```

MIT License · by TaiOne
