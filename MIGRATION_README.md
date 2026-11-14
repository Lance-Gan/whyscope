# WhyScope GitHub 增量补丁 (V2.1 -> GitHub)

适用：已启动 V2.1 的 PRE00 环境安装 Prompt，并不想覆盖当前项目、重做安装。

1. 等正在执行的 PRE00 安全结束并确认 docs/STATUS.md / docs/TOOL_SETUP_STATUS.md 已记录实际结果。
2. 将本 ZIP 内的四个增量文件解压到现有 WhyScope 项目根目录，保留目录结构。
3. 不要覆盖既有 AGENTS.md、docs/STATUS.md、docs/TOOL_SETUP_STATUS.md、TASKS 及代码。补丁没有这些文件。
4. 可选：把 AGENTS_GITHUB_APPEND.txt 的末尾规则追加到原有 AGENTS.md（Codex 也可以安全追加）。
5. 在原有 Codex 工作目录中发送 CODEx_GITHUB_MIGRATE_PROMPT.txt 的内容。
6. 验证创建私有 GitHub 仓库及推送成功，再执行原有 T00 任务。

若已有 git 仓库或 GitHub 远端，Codex 应先审计并复用，不可强行初始化、覆盖或 force push。
