# WhyScope

[English](README.md)

**WhyScope 是一个在本机运行的 Web 错误调查工具。** 点击时间线上的请求、span 或日志，就能看到它的原始证据。想知道下一步该查什么，可以切换到引导诊断，在同一个案件里继续。

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/whyscope-poster.png">
  <img src="docs/showcase/whyscope-tour.gif" width="960" alt="在模拟 HTTP 500 案例中，点击 Requests API 时间线事件打开原始记录，再切换到引导诊断，核对这份记录对应的请求和环境。">
</picture>

**14 秒实机演示** · [下载短片（MP4，可选中英文字幕）](docs/showcase/whyscope-tour.mp4?raw=1) · [阅读演示步骤](#跟着演示查一次-http-500) · [在本机运行](#在本机运行)

## 跟着演示查一次 HTTP 500

1. **看浏览器报告了什么**（0–4 秒）。点 **Try a sample investigation → Open Advanced**。案例里有 8 条记录和 5 条示例追踪关联。选中 **Reported HTTP 500 signature** 可以看到，浏览器响应并没有提供通往某个服务的 trace 关联，因此具体原因仍然未知。
2. **回到原始证据**（4–9 秒）。在 **Incident timeline** 点第一条 **Requests API** span。右侧会显示原始记录、错误状态和追踪上下文，图中也会选中同一事件。
3. **决定下一步**（9–14 秒）。切换到 **Guided Diagnosis**，打开 **Raw capture**。这份记录里确实有 `HTTP 500 Internal Server Error`。点 **Yes** 记录这个观察，下一步会请你核对这次请求和它的运行环境。

短片使用产品里标为 **Simulated** 的内置案例。也可以查看[静态画面](docs/showcase/whyscope-poster.png)或[完整桌面工作区](docs/visual-review/t17-final-workspace-2d-1440.png)。

## 在本机运行

使用 Node **26.8.1** 和 npm **11.19.0**。示例支持访客直接体验，无需账号或密钥。

```sh
git clone https://github.com/Lance-Gan/whyscope.git
cd whyscope
npm ci
npm run dev
```

打开[本机工作区](http://127.0.0.1:5173/)，点 **Try a sample investigation** 试用示例，或点 **Use my own error** 分析自己的错误。界面和 API 共用同一个本机地址。

## 工作区是什么样子

默认 **2D 证据图**展示有来源支持的关联。对于明确声明了组件角色的案例，选 **2.5D layers** 可按前端、API、服务和基础设施分层查看。切换视图时，时间线和检查器会保留正在查看的记录。证据较少的简单错误会显示简短的排查步骤。

![模拟案例的分层视图。Web client 与已记录的服务关联分开显示，右侧打开了 HTTP 500 的来源。](docs/visual-review/t17-final-workspace-layered-1440.png)

<details>
<summary>查看桌面引导诊断与手机证据图</summary>

**桌面引导诊断。** 当前问题旁边就是可以用来回答它的原始记录。

![引导诊断同时显示第一个 HTTP 500 检查和案件中的 8 条记录。](docs/visual-review/t17-final-guided-1440.png)

**手机工作区。** 选中事件后，点 **Open selected source** 跳到证据来源。

<img src="docs/visual-review/t17-final-workspace-2d-390.png" width="390" alt="手机上的证据图、已选来源入口和事件时间线。">

</details>

## 用自己的材料调查

| 手头有什么 | 能做什么 |
| --- | --- |
| 错误文本或日志 | 粘贴文本，或导入最大 8 KiB 的 UTF-8 `.txt`、`.log` 文件。确认脱敏预览后再创建案件。[导入与报告](docs/IMPORT_AND_REPORTS.md) |
| 浏览器故障 | 加载 Chrome 扩展，为一个站点授权，在选中的标签页复现故障。查看采集预览后再交给本机工作区。[Quick Capture 安装说明](apps/extension/README.md) |
| 保存过的案件 | 主动保存设备副本后，可在 **Investigation history** 搜索、筛选、重开、导出或删除。脱敏 JSON 报告保留证据引用，省略原始内容。[本机历史](docs/ACCOUNTS_HISTORY.md) |

工作中的案件位于浏览器标签页。保存设备副本需要手动选择，访客访问已保存案件依赖本机浏览器的会话 Cookie。对外分享前请复核脱敏内容和报告。

## 在本机复现故障

Node.js 遥测实验会让两个已接入 OpenTelemetry 的服务发起一次真实 HTTP 请求。开启采样可看到 3 条 span 和 2 条日志，关闭采样可观察哪些记录仍然存在。[遥测实验](docs/TELEMETRY.md)

代码上下文实验会在一次性仓库里把 JavaScript 栈帧映射到已提交的源码，并将重复错误归组。修复验证实验会在受控改动前后运行同一组回归检查，保留 HTTP 响应与测试退出结果。[代码与版本关联](docs/CODE_CONTEXT.md) · [修复验证](docs/REPAIR_VERIFICATION.md)

开发时运行 `npm run check` 可进行类型检查、lint、单元与集成测试，并构建 Web 和扩展。浏览器测试先执行 `npx playwright install chromium`，再执行 `npm run test:e2e`。[CI 记录](https://github.com/Lance-Gan/whyscope/actions/workflows/ci.yml) · [证据模型](docs/DIAGNOSTIC_MODEL.md) · [验收结果与限制](docs/EXPERIENCE_ACCEPTANCE.md)
