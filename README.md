# WhyScope

[简体中文](README.zh-CN.md)

**WhyScope is a local workspace for debugging web errors.** Click a request, span, or log entry to read the original evidence beside the timeline. Switch to Guided Diagnosis when you want to know what to check next.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/whyscope-poster.png">
  <img src="docs/showcase/whyscope-tour.gif" width="960" alt="WhyScope investigating a simulated HTTP 500. A click on the Requests API timeline event opens its source, then Guided Diagnosis asks which request and environment the capture describes.">
</picture>

**14-second demo** · [Download the captioned MP4](docs/showcase/whyscope-tour.mp4?raw=1) · [Read the walkthrough](#follow-the-http-500) · [Run locally](#run-locally)

## Follow the HTTP 500

1. **Inspect the symptom** (0–4 s). Choose **Try a sample investigation → Open Advanced**. The sample has eight records and five authored trace links. Select **Reported HTTP 500 signature**. The browser response has no trace link to a particular service, so its cause remains unknown.
2. **Read the source** (4–9 s). In the **Incident timeline**, select the first **Requests API** span. The inspector shows the underlying record, including its error status and trace context. The graph highlights the same event.
3. **Decide what to check** (9–14 s). Switch to **Guided Diagnosis** and open **Raw capture**. The sample contains `HTTP 500 Internal Server Error`. Answering **Yes** records that observation and brings up the next question about the request and environment.

The film uses the built-in **Simulated** case. [View a still frame](docs/showcase/whyscope-poster.png) or open the [full desktop workspace](docs/visual-review/t17-final-workspace-2d-1440.png).

## Run locally

Use Node **26.8.1** and npm **11.19.0**. The sample works as a guest without credentials.

```sh
git clone https://github.com/Lance-Gan/whyscope.git
cd whyscope
npm ci
npm run dev
```

Open [WhyScope on your machine](http://127.0.0.1:5173/) and choose **Try a sample investigation**. For your own error, choose **Use my own error**. The web app and its API share the same loopback address.

## Inside the workspace

The default **2D graph** connects records with supporting evidence. For a case with declared components, choose **2.5D layers** to explore the frontend, API, services, and infrastructure. The timeline and inspector keep your selection as you switch views. Simple errors open a short decision path.

![The simulated HTTP 500 investigation. Five declared components group eight records across four layers. The selected browser observation has its own source in the inspector.](docs/visual-review/topology/after-workspace.png)

<details>
<summary>See Guided Diagnosis on desktop and the evidence view on a phone</summary>

**Guided Diagnosis.** The current question and the captures that can answer it appear side by side.

![Guided Diagnosis showing the first HTTP 500 check beside its eight captured records.](docs/visual-review/t17-final-guided-1440.png)

**Mobile.** Select an event, then use **Open selected source** to jump to the inspector.

<img src="docs/visual-review/t17-final-workspace-2d-390.png" width="390" alt="Phone view of the evidence canvas, selected-source shortcut and incident timeline.">

</details>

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
