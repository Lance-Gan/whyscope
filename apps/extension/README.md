# WhyScope Quick Capture

Build with the repository's existing tools:

```sh
npm run build --workspace @whyscope/extension
```

For development, load `apps/extension/dist` as an unpacked extension in a
**disposable Chromium/Chrome profile** (Chrome 116 or later). This package is not
published to a store and does not configure the user's personal browser.

1. Open the controlled page to inspect, then click the WhyScope toolbar action.
2. Review the selected origin and click **Allow this site and start capture**.
   Chrome asks for that site's optional permission. Denial leaves capture off.
3. Reproduce the failure in that tab. **Stop capture**, inspect the redacted
   preview, and check **I reviewed this redacted capture.**
4. Enter the running local WhyScope address and choose **Review in WhyScope**.
   A new tab receives a one-use handoff; the workspace reviews the capture again
   before creating a case. Saving is a separate existing workspace action.
5. **Revoke site access** removes the optional grant and clears the extension's
   capture and pending handoff. **Clear capture** clears extension memory without
   removing the grant. Previously accepted workspace copies are deleted there.

## Boundary

- Required API permissions: `activeTab`, `sidePanel`, `storage`, `webRequest`.
  There are **no granted host permissions on installation**. Broad HTTP(S)
  patterns appear only under `optional_host_permissions`, allowing the native
  permission prompt to request one discovered site.
- Chrome host grants do not distinguish ports. Collection applies the stricter
  exact origin (including port), selected tab and same-origin initiator checks.
  It stops after changing tabs, five minutes, 20 events or 16 KiB. Leaving the
  selected origin, closing that tab or revoking access clears pending data.
- Only failed HTTP responses and request errors emitted after Start are recorded.
  Headers, bodies, cookies, URL queries/fragments/userinfo, past history and
  server internals are not collected. No debugger is attached. Same-origin
  request IDs are retained as identifiers, never promoted to distributed traces.
- Shared core validation/redaction runs before any diagnostic event enters
  `chrome.storage.session`. That storage stays in extension memory and clears
  on browser restart/extension reload. No local/sync storage is used. Paths may
  still contain sensitive context; review the preview before transfer.
- Transfer performs **no network fetch or upload**. It opens an explicitly
  selected `http://127.0.0.1` or `http://localhost` workspace tab. The URL fragment
  contains only the extension ID and random ticket, not diagnostic content.
  The handoff expires after five minutes, is single-use, and is bound to the
  created tab ID and exact destination origin/port. Wrong-origin/tab/replayed
  claims fail closed. The extension CSP forbids network connections.
- Captures and permission status are rechecked after worker wake-up. Starting
  capture and transferring a preview check their current state/revision, so a
  changed target or newly captured event cannot silently reuse earlier consent.

## Official references checked for T12

- [MV3 side panel](https://developer.chrome.com/docs/extensions/reference/api/sidePanel):
  `sidePanel.open()` is available from Chrome 116 and requires a user gesture.
- [Optional permissions](https://developer.chrome.com/docs/extensions/reference/api/permissions):
  request permissions from a user gesture and handle denial/removal.
- [webRequest](https://developer.chrome.com/docs/extensions/reference/api/webRequest):
  request/initiator host access is required; this package uses observational
  completion/error listeners, never blocking or header listeners.
- [Session storage](https://developer.chrome.com/docs/extensions/reference/api/storage):
  memory retention and service-worker state restoration.
- [Playwright extension testing](https://playwright.dev/docs/chrome-extensions):
  isolated persistent Chromium with `channel: "chromium"` supports headless
  extensions; use the bundled Chromium for automated side-loading.

Actual integration verification and environment limitations are recorded in
`docs/STATUS.md` and the Phase C verification record, not inferred from this build.
