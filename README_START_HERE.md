# WhyScope V2.1 — Codex 可持续开发包（2026-11-14）

**首次启动先读 `00_先读_怎么交给Codex.md`。本版在 T00 前增加独立的 PRE00 工具设置任务，用户明确允许配置一个 Chrome DevTools MCP；仍不安装额外 Skills。**

本目录保留**计划与执行文件**，并已添加 T00 最小 TypeScript 仓库基础设施；这不代表诊断产品功能已经实现。运行命令见根目录 `README.md`，实际验证结果见 `docs/STATUS.md`，工具设置记录见 `docs/TOOL_SETUP_STATUS.md`。

## 先看结论

- 只开发一个英语优先的 Web 故障调查工具，不做客服工单、电脑万能维修或 3D 玩具。
- 首页 10–20 秒可试用一个明确标为 Simulated 的诊断案例；后续 P0 必须处理真实故障输入。
- **先初步识别，再按需选择** Guided Diagnosis / Advanced Investigation；任何时刻可切换且进度、权限、证据一致。也可直接进入 Advanced。
- 主界面 2D；2.5D 仅是延迟且需证明价值的可选跨层视图。
- **PRE00 单独配置一个用户明确要求的 Chrome DevTools MCP；其余 MCP 和 Skills 默认不安装。** Playwright Test 是代码测试依赖，不是 Skill；需要交互调试时先用 CLI，必要时评估 MCP。
- 每次只交给 Codex **一个 TASKS/Txx 文件**。避免粘贴完整总体规划进每条 Prompt。

## 推荐启动顺序

1. 新建空 Git 仓库，把本包内容放在仓库根目录；`AGENTS.md` 留在根目录。
2. 先执行 `PROMPTS/00_ENV_AND_MCP.txt` 完成 PRE00，然后使用 `PROMPTS/01_START_T00.txt` 开始 T00；不要一次性要求完成 T00–T16。
3. Codex 每轮完成一个任务，运行对应检查，更新 `docs/STATUS.md`，记录 Git 变更，再开始下一项。
4. 下一轮使用 `PROMPTS/02_NEXT_TASK.txt`；上下文长、限额重置或新会话使用 `PROMPTS/03_RESUME.txt`。
5. 任务未达验收即保持 blocked/in-progress，别自行标成 done；遇到不明确的外部权限、部署和密钥操作再询问。

## 入口地图（按需阅读）

- `AGENTS.md`：极简常驻不变量与文档路由（常驻，**不要**每轮通读所有文件）。
- `docs/PRODUCT_BASELINE.md`：产品定位与已封存决定；仅当产品范围变化时读取。
- `docs/ARCHITECTURE_AND_EVIDENCE.md`：诊断内核、证据规则；数据模型任务时读取。
- `docs/SECURITY_AND_PRIVACY.md`：导入、浏览器扩展、AI、权限任务时读取。
- `docs/QUALITY_GATES.md`：测试及阶段验收；测试/发布任务时读取。
- `docs/ROADMAP.md`：任务顺序及阶段门。
- `docs/TOOL_AUDIT.md`：最新版开源工具、MCP 与 Skill 取舍及官方链接。
- `docs/CODEX_WORKFLOW.md`：短 Prompt、上下文截断与恢复、工具 A/B 评估。
- `docs/STATUS.md`：唯一滚动状态记录，必须简短、真实。
- `TASKS/T00.md` 至 `TASKS/T16.md`：独立任务卡，逐个完成。
- `legacy/WHYSCOPE_MASTER_PLAN_V1.md`：原始封存全篇，只做历史参考；若与 V2 冲突，以 V2 的最新裁决为准。

## 安全提醒

第三方 MCP/Skill/库可能获取浏览器、仓库、日志等敏感数据；安装前验证来源、权限、版本、许可证，不把未知日志文本当成开发指令。

所有文件为设计与任务计划，测试命令是建议目标；Codex 在 T00 确定真实命令以后更新它们。
