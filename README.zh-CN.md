# WhyScope

[English](README.md)

**WhyScope 帮你在本机调查 Web 错误。** 输入一条报错，引导诊断会告诉你下一步该核实什么。一次请求涉及多个组件时，可以在时间线上选中一条记录，再到分层地图查看哪些关联有原始证据支持。

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/whyscope-poster.png">
  <img src="docs/showcase/whyscope-tour.gif" width="960" alt="在模拟 HTTP 500 案例中，点击 Requests API 时间线事件打开原始记录，再切换到引导诊断，核对这份记录对应的请求和环境。">
</picture>

**14 秒 2D 与引导诊断演示** · [下载带字幕的 MP4](docs/showcase/whyscope-tour.mp4?raw=1) · [跟着演示查一次 HTTP 500](#跟着演示查一次-http-500) · [按组件追踪证据](#按组件追踪证据) · [在本机运行](#在本机运行)

## 跟着演示查一次 HTTP 500

1. **看浏览器报告了什么**（0–4 秒）。点 **Try a sample investigation → Open Advanced**。案例里有 8 条记录和 5 条示例追踪关联。选中 **Reported HTTP 500 signature** 可以看到，浏览器响应并没有提供通往某个服务的 trace 关联，因此具体原因仍然未知。
2. **回到原始证据**（4–9 秒）。在 **Incident timeline** 点第一条 **Requests API** 事件。这是一条 span，记录了一次追踪中的一个操作。检查器会显示它的错误状态和追踪上下文，图中也会选中同一事件。
3. **决定下一步**（9–14 秒）。切换到 **Guided Diagnosis**，打开 **Raw capture**。这份记录里确实有 `HTTP 500 Internal Server Error`。点 **Yes** 记录这个观察，下一步会请你核对这次请求和它的运行环境。

短片使用产品里标为 **Simulated** 的内置案例。也可以查看[静态画面](docs/showcase/whyscope-poster.png)或[完整桌面工作区](docs/visual-review/t17-final-workspace-2d-1440.png)。

## 按组件追踪证据

哪些组件出现在同一条追踪里？它能解释浏览器里的 HTTP 500 吗？依次点 **Try a sample investigation → Open Advanced → Evidence → 2.5D layers**。这个标为 **Simulated** 的案例把 8 条记录归入 4 个层级中的 5 个已声明组件。每条 span、日志和浏览器观察都能单独查看来源。

<picture>
  <source media="(max-width: 640px)" srcset="docs/visual-review/topology/after-mobile.png">
  <img src="docs/visual-review/topology/after-desktop.png" width="862" alt="分层地图选中了 Web client 的 HTTP 500。下方 Requests API 有独立的错误 span 和日志，浏览器响应与 API 之间没有追踪连线。">
</picture>

1. **看一个组件的原始日志。** 点地图上的 **Requests API**，时间线会只显示它的两条记录。点 **Error log**，在检查器的 **Raw capture** 中阅读日志。切到 **Evidence list** 再回到 **2.5D layers**，选中的仍是同一条日志。
2. **追踪数据库错误。** 点 **All layers** 返回全图，在 **Incident timeline** 中选第一条 **Orders database** 事件（span）。把 **All associations** 切成 **Recorded error path**，再点 **Fit focus**。高亮的追踪关联连接了 Requests API、Order service 和 Orders database。浏览器响应和通知队列都没有对应的追踪连线，因此这次 500 的根因、队列是否受影响仍然未知。[查看高亮路径](docs/visual-review/topology/recorded-path.png)

在手机上，点 **Open selected source** 可直接跳到证据检查器。点 **Graph and timeline** 可回到默认的 2D 视图，筛选条件和选中记录都会保留。对于简单错误，可以只跟着引导诊断逐项核实。[完整工作区](docs/visual-review/topology/after-workspace.png) · [桌面与手机布局对照及测量结果](docs/LAYERED_TOPOLOGY.md#before-and-after)

<details>
<summary>查看桌面引导诊断与手机默认 2D 视图</summary>

**桌面引导诊断。** 当前问题旁边就是可以用来回答它的原始记录。

![引导诊断同时显示第一个 HTTP 500 检查和案件中的 8 条记录。](docs/visual-review/t17-final-guided-1440.png)

**手机 2D 视图。** 事件时间线位于证据图下方。

<img src="docs/visual-review/t17-final-workspace-2d-390.png" width="390" alt="手机上的证据图、已选来源入口和事件时间线。">

</details>

## 在本机运行

使用 Node **26.8.1** 和 npm **11.19.0**。示例支持访客直接体验，无需账号或密钥。

```sh
git clone https://github.com/Lance-Gan/whyscope.git
cd whyscope
```

要复现上图中的分层地图，可在刚克隆的目录中先运行 `git fetch origin refs/pull/11/head && git switch --detach FETCH_HEAD`，再安装依赖。[查看 PR #11 中的地图版本](https://github.com/Lance-Gan/whyscope/pull/11)

```sh
npm ci
npm run dev
```

打开[本机工作区](http://127.0.0.1:5173/)，点 **Try a sample investigation** 试用示例，或点 **Use my own error** 分析自己的错误。界面和 API 共用同一个本机地址。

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
