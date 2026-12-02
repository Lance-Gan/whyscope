# WhyScope

[简体中文](README.zh-CN.md)

**WhyScope helps you investigate web errors on your own machine.** Start with a symptom. Guided Diagnosis walks you through the next check. When several components are involved, select a record in the timeline, then use the layered map to see which links have supporting evidence.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/whyscope-poster.png">
  <img src="docs/showcase/whyscope-tour.gif" width="960" alt="WhyScope investigating a simulated HTTP 500. A click on the Requests API timeline event opens its source, then Guided Diagnosis asks which request and environment the capture describes.">
</picture>

**14-second 2D and Guided demo** · [Captioned MP4](docs/showcase/whyscope-tour.mp4?raw=1) · [Follow the HTTP 500](#follow-the-http-500) · [Explore the layered map](#explore-the-layered-map) · [Run locally](#run-locally)

## Follow the HTTP 500

1. **Inspect the symptom** (0–4 s). Choose **Try a sample investigation → Open Advanced**. The sample has eight records and five authored trace links. Select **Reported HTTP 500 signature**. The browser response has no trace link to a particular service, so its cause remains unknown.
2. **Read the source** (4–9 s). In the **Incident timeline**, select the first **Requests API** event. It is a span, a record of one operation within a trace. The inspector shows its error status and trace context. The graph highlights the same event.
3. **Decide what to check** (9–14 s). Switch to **Guided Diagnosis** and open **Raw capture**. The sample contains `HTTP 500 Internal Server Error`. Answering **Yes** records that observation and brings up the next question about the request and environment.

The film uses the built-in **Simulated** case. [View a still frame](docs/showcase/whyscope-poster.png) or open the [full desktop workspace](docs/visual-review/t17-final-workspace-2d-1440.png).

## Explore the layered map

Which components share a trace, and can it explain the browser’s HTTP 500? Open **Try a sample investigation → Open Advanced → Evidence → 2.5D layers**. The **Simulated** case groups eight records under five declared components across four layers. Each span, log and browser observation keeps its own source.

<picture>
  <source media="(max-width: 640px)" srcset="docs/visual-review/topology/after-mobile.png">
  <img src="docs/visual-review/topology/after-desktop.png" width="862" alt="Layered map with the Web client’s HTTP 500 selected. The Requests API has a separate error span and log. No line connects the browser response to the API.">
</picture>

1. **Inspect one component.** Select **Requests API** on the map. The timeline narrows to its two records. Select **Error log** and read **Raw capture** in the inspector. Switch to **Evidence list** and back to **2.5D layers**. The same log stays selected.
2. **Trace the database error.** Choose **All layers**. In the **Incident timeline**, select the first **Orders database** event (the span). Change **All associations** to **Recorded error path**, then choose **Fit focus**. The highlighted trace connects the Requests API, Order service and Orders database. The browser response and notification queue have no supplied trace links, so the cause of the HTTP 500 and any queue impact remain unknown. [See the highlighted path](docs/visual-review/topology/recorded-path.png)

On a phone, **Open selected source** jumps straight to the inspector. Use **Graph and timeline** to return to the default 2D view with the same filters and selection. Simple errors can be investigated through the guided checks alone. [Full workspace](docs/visual-review/topology/after-workspace.png) · [Layout comparisons and measurements](docs/LAYERED_TOPOLOGY.md#before-and-after)

<details>
<summary>See Guided Diagnosis on desktop and the default 2D view on a phone</summary>

**Guided Diagnosis.** The current question and the captures that can answer it appear side by side.

![Guided Diagnosis showing the first HTTP 500 check beside its eight captured records.](docs/visual-review/t17-final-guided-1440.png)

**Mobile 2D view.** The incident timeline sits below the graph.

<img src="docs/visual-review/t17-final-workspace-2d-390.png" width="390" alt="Phone view of the evidence canvas, selected-source shortcut and incident timeline.">

</details>

## Run locally

Use Node **26.8.1** and npm **11.19.0**. The sample works as a guest without credentials.

```sh
git clone https://github.com/Lance-Gan/whyscope.git
cd whyscope
```

To try the exact map revision shown above, run `git fetch origin refs/pull/11/head && git switch --detach FETCH_HEAD` in this fresh clone before installing. [Map revision in PR #11](https://github.com/Lance-Gan/whyscope/pull/11)

```sh
npm ci
npm run dev
```

Open [WhyScope on your machine](http://127.0.0.1:5173/) and choose **Try a sample investigation**. For your own error, choose **Use my own error**. The web app and its API share the same loopback address.

## Bring your own evidence

| Start with | What you can do |
| --- | --- |
| Error text or a log file | Paste text or import a UTF-8 `.txt` or `.log` file up to 8 KiB. Review the redaction preview before creating a case. [Imports and reports](docs/IMPORT_AND_REPORTS.md) |
| A browser failure | Use the unpacked Chrome extension to grant access to one site, reproduce the failure in the selected tab, and review the capture before sending it to your local workspace. [Quick Capture setup](apps/extension/README.md) |
| A saved investigation | Save a device copy, then search, filter, reopen, export, or delete it from **Investigation history**. A redacted JSON report includes evidence references and omits raw capture bodies. [Local history](docs/ACCOUNTS_HISTORY.md) |

Cases start in your browser tab. A device save is explicit, and access to saved guest cases depends on the browser's local session cookie. Review redactions and exported reports before sharing them.

## Reproduce a failure locally

The included labs run on your machine. The Node.js telemetry lab makes an actual HTTP request between two instrumented services. Turn sampling on to inspect three OpenTelemetry spans and two logs, or turn it off to see which records survive. [Telemetry lab](docs/TELEMETRY.md)

The code-context lab maps a JavaScript stack frame to committed source and groups repeated errors in a disposable repository. The repair lab runs the same regression checks before and after a controlled change and retains the HTTP responses and test exits. [Code and release context](docs/CODE_CONTEXT.md) · [Repair verification](docs/REPAIR_VERIFICATION.md)

For development, `npm run check` runs type checking, lint, unit and integration tests, and both builds. Install Chromium with `npx playwright install chromium` before running `npm run test:e2e`. [CI results](https://github.com/Lance-Gan/whyscope/actions/workflows/ci.yml) · [Evidence model](docs/DIAGNOSTIC_MODEL.md) · [Verification and limitations](docs/EXPERIENCE_ACCEPTANCE.md)
