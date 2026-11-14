# 新会话 / 上下文变长 / 限额恢复

```
Resume WhyScope from the repository's durable state, not from prior chat assumptions. Read root AGENTS.md, docs/STATUS.md, git status/log and ONLY the currently active TASKS/Txx.md plus code/docs it depends on. Identify what is implemented, which tests actually passed, and what remains. Continue or repair the active task, verify, update docs/STATUS.md, and stop at its acceptance boundary. Don't restart completed work or silently begin another phase.
```

这不会突破平台的用量限制，也不会自动在限额重置后启动 Codex。只有在可用的会话/任务环境中再次调用时生效。可使用 Codex 自身支持的续会话或新会话功能，但文件/Git 记录始终是可信依据。
