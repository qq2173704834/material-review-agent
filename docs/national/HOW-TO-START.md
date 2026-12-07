# 用户操作说明（最简版）

1. 把交接包解压到仓库根目录（会生成 `docs/national/`）。
2. 可选：打开 `docs/national/DECISIONS.md`，修改授权（例如允许调用真实模型、每批多少次）。不改就按默认：不推送、不部署、不调用付费模型。
3. 在仓库根目录打开 Codex，发送：

   请按 docs/national/CODEX-RUNBOOK.md 执行

4. 它会从 B1 一直做到 B10，每批结束发一段简报后自动继续。它停下来时（需要你决定、出现无法解决的问题，或提示开新会话），看 `docs/national/progress.md` 里的“待用户决定”，改 `DECISIONS.md` 或直接回复，然后再发同一句话继续。

随时可以打开 `docs/national/progress.md` 看进度和需要你看的东西。
