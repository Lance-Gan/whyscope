# WhyScope — Codex 正式交接（V2.1）

## 用户操作：本地 Codex / IDE 推荐路径

1. 解压 V2.1 ZIP 到新文件夹 `WhyScope`。确认 `AGENTS.md`、`TASKS/`、`docs/` 直接位于文件夹根目录。
2. 用 Codex App / VS Code Codex 扩展 / Codex CLI 打开 **WhyScope 文件夹**，不是直接把 ZIP 作为文字发进聊天。
3. 将 `PROMPTS/00_ENV_AND_MCP.txt` 全文作为 **第一条消息** 发给 Codex：先让它检查真实环境、配置一个最相关的 Chrome DevTools MCP，并记录验证结果。此阶段不开发产品。
4. Codex 如果提示受限网络、修改用户的 MCP 配置或需要安装包，请检查并批准明确、安全的操作；不要打开无条件跳过所有确认的权限模式。MCP 配置变更后若新会话才能看到工具，请重新打开 Codex。
5. 将 `PROMPTS/01_START_T00.txt` 作为 **第二条消息** 发给 Codex，正式进入 T00 工程阶段。
6. 以后按 `TASKS/T00.md` 到 `TASKS/T16.md` 顺序，发送 `PROMPTS/02_NEXT_TASK.txt`（把 TXX 改成实际编号）。一个任务通过验收再开始下一个。
7. 发生上下文压缩、限额或中断后：重新打开同一仓库，发送 `PROMPTS/03_RESUME.txt`。通过 `docs/STATUS.md`、Git 状态和测试结果恢复，而不是依赖过去聊天记忆。

## 如果你使用 Codex Web/Cloud

先将解压出来的**全部文件**上传/推送至一个 Git 仓库，再在 Codex 中连接该仓库、选择可用的已发布环境。Cloud 任务工作区彼此独立；新任务不会自动继承其他任务未提交的代码和临时环境配置。需要保证 Git 更新/合并并正确配置环境和网络。部分云端环境没有 `codex` CLI 或 Chrome，不能强求 `codex mcp add` 生效；让 Codex写出精确受限状态，必要时在本地 IDE/CLI 完成 MCP 注册。

## 工具策略

- PRE00 因用户明确要求，**仅**预授权 1 个官方 Chrome DevTools MCP（`chrome-devtools-mcp@1.13.0`，2026-11-11 发布），隔离浏览器、无私人登录。
- **额外 Skills 数量仍为 0**：不安装通用编程提示包；只在出现可重复的真实能力缺口时评估。
- 项目 UI 开始实现时，由 Codex 在仓库安装 **Playwright Test** 作为项目开发依赖，它不是 MCP 或 Skill。
- React Flow、OpenTelemetry 等属于以后指定任务的项目依赖，不应在准备阶段盲目安装。
- 配置成功 ≠ 服务器启动成功 ≠ 浏览器实测成功。必须分别报告。

## 每段结束应看到什么

变更文件、真实运行的检查命令与通过/失败结果、未解决问题、Git HEAD（若有）、下一任务编号。Codex 需要更新 `docs/STATUS.md`，不能把模拟数据说成真实的故障证据。

## 官方参考

- Codex MCP：https://developers.openai.com/codex/mcp
- Chrome DevTools MCP：https://github.com/ChromeDevTools/chrome-devtools-mcp
- Playwright CLI：https://github.com/microsoft/playwright-cli
- Codex Cloud：https://help.openai.com/en/articles/20001545-using-codex-cloud
