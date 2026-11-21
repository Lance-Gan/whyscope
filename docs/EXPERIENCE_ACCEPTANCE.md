# Investigation experience — final acceptance

Reviewed2026-11-21 for the explicitly authorized T16/expandedT17 batch. Accepted
main is `854d7125b6450dbd5ba96ae9a21056193cb4e986`, containing merged PhaseC PR#8
and T15. Product under test is `e08dc101ee61c9fcf0292cac4ac955edbb920638` on
`feat/investigation-experience`; subsequent closeout changes are tests/docs only.
One final [PR#9](https://github.com/Lance-Gan/whyscope/pull/9) targets main.
Product checkpoint [CI44872019871](https://github.com/Lance-Gan/whyscope/actions/runs/44872019871)
passed in8m35s. Final closeout SHA and subsequent checks are visible on the PR.
No automatic merge or deployment.

## Delivered and verified

| Area | Actual acceptance evidence |
| --- | --- |
| First interaction and visual system | Canonical authored8record/5link preview opens exact sources without writing a case/history. Rich sample is explicit; returning work and unreviewed drafts are protected. Refined Trace W, warm-white tokens and1440/768/390 layouts reviewed. |
| Optional layered investigation | Same engine, canonical IDs, source proofs, selection, filters and timeline as2D/list. Only supplied roles form layers; missing/mixed roles and disconnected records remain explicit. Trace-path/related-scope controls disclose bounds and do not establish causality. |
| Simple investigations | Guided decision path and2D/list alternatives retain the existing check engine, source reader, uncertainty and permissions. Mode/tab changes preserve answers, notes and evidence selection. |
| Guest history and optional accounts | Explicit local save/search/filter/paginate/open/export/delete. Server-side owner isolation, revision preconditions, protected requests, nonce/token/session validation and explicit idempotent guest copying tested. Live Google is deferred. |
| Spotlight onboarding | Optional real-control guide,45% cutout overlay, trusted actions, skip/back/next/exit/replay and minimal completion preference. Keyboard/focus/reduced-motion/mobile placement, missing-target and lazy-load failure recovery tested. No diagnostic answer, permission or save is performed by the guide. |
| Existing integrations | Actual isolated browser capture, local OTel sampling-on/off, temporary read-only Git/source-map context and controlled before/after repair verification remain in the full regression. No production system is contacted or changed. |
| Privacy and security | Untrusted import/redaction/prompt-injection cases, evidence/reference validation, report exclusion of raw captures, owner/cursor isolation, stale response races, expired credentials, local signing-key verification and copy recovery pass. No runtime test-login flag or external AI connection. |

## Commands and observed results

- `npm run check`: **PASS** — typecheck, lint,408/408 core/API tests and web/extension
  production builds. Final log `.cache/checkpoint6-check-final.txt`.
- `npm run test:e2e`: **154/154 PASS (1.6m)**, two workers, zero retries. Includes
  earlier integration/security/state coverage and new preview/readability/resize
  checks. Log `.cache/checkpoint5-browser-final.txt`; product unchanged afterward.
- `npx playwright test --config playwright.t16.config.ts`: **9/9 PASS (1.1m)**,
  one worker, zero retries. Five actual integration/accessibility/performance
  checks plus four explicitly automated study-instrument checks. No human result.
- Existing `home-preview.spec.ts` and `workspace-design.spec.ts` against the
  final production preview: **18/18 PASS (10.0s)**, one worker, zero retries.
  Used an ignored config with baseURL4194, no development webServer, unchanged
  existing assertions; log `.cache/checkpoint6-production-browser.txt`.
- `npm audit --omit=dev --json`: **0 known vulnerabilities** at this check;
 72production dependencies in the reported tree. No dependency changed in the
 visual/acceptance checkpoints. This is a registry audit, not proof of no defects.
- Chrome DevTools actually reviewed final production at1440×1000 and390×844:
  exact viewport/document width,8nodes/5links, live source selection, shared
  Advanced state, no external resource requests, and no console errors/warnings
  in the fresh production context. Production assets contain no study-panel,
  study-storage or instrument-only markers. No live Google script loaded.
- Final staged whitespace/path/credential-pattern review and remote SHA/visibility
  verification are recorded in STATUS and GitHub; no real diagnostic captures,
  browser profiles, tokens or private keys belong to this PR.

Earlier failures are retained in STATUS and ignored logs rather than omitted:
CP2/CP3 remote CI failures were repaired at CP4; CP5 exposed a real timeline crop,
tablet overflow and excessive mobile pre-canvas height. Final source fixes passed
regressions. The first CP5 full run was153/154 because a new test confused evidence
and observation IDs; the final154/154 run uses the actual canonical projection.

## Actual visual review and comparison

| Surface | Before | Final |
| --- | --- | --- |
| Desktop entry | [Before](visual-review/experience-before-home-desktop.png) | [Interactive source preview](visual-review/t17-final-home-1440.png) |
| Mobile entry | [Before](visual-review/experience-before-home-mobile.png) | [Final390px](visual-review/t17-final-home-390.png) |
| Desktop investigation | [Before](visual-review/experience-before-workspace-desktop.png) | [2D](visual-review/t17-final-workspace-2d-1440.png) / [layered](visual-review/t17-final-workspace-layered-1440.png) |
| Responsive workspace | Historical tiny overview is documented in T16_EVALUATION | [768px](visual-review/t17-final-workspace-2d-768.png) / [390px](visual-review/t17-final-workspace-2d-390.png) |
| Guided and account | Existing engine/session boundaries preserved | [Guided](visual-review/t17-final-guided-390.png) / [account](visual-review/t17-final-account-390.png) |
| Interactive tour | New optional feature | [Desktop](visual-review/t17-spotlight-desktop-1440.png) / [mobile source step](visual-review/t17-spotlight-source-mobile-390.png) |

All committed images contain authored simulated fixtures, not personal captures.
Final gallery includes1440/768/390 home, Guided,2D, layered and account states;
workspace images may show the scrolled reading position, while the independent
[layout measurements](visual-review/t17-final-layout-measurements.json) include
absolute page coordinates. Mobile2D canvas starts677.7px from the page top,
previously929px; document width equals viewport width at all three sizes.

Both views now start at approximately13.5px node-title size on390px with zero
extra zoom actions. Inspector body is13px and raw source12px. Explicit overview
may reduce text size, with readable recovery/pan/list alternatives. Full graph
extent is not promised to fit readably on a phone.

[T16 final comparison](T16_EVALUATION.md) retains all four performance materials:
actual sampling-on selectionp95 is51.6/51.6ms (2D/layered), synthetic128 is
95.7/81.5ms; all original guards pass. Three warmups and20paired trials per
condition measure matching DOM plus two frames, **not** human efficiency or
field INP. Layer grouping/navigation is a verified capability; human advantage
and the isolated benefit of depth remain unmeasured.

## Limits and deferred verification

- **Live Google sign-in is not configured or verified.** Local generated signed
  tokens and constructor-injected test identities verify boundaries only.
  Owned GIS Web client/origin setup and real login/cancel/logout/expiry/return
  tests remain listed in [ACCOUNTS_HISTORY.md](ACCOUNTS_HISTORY.md). No billing,
  paid API, client secret, access/refresh token or external AI was activated.
- Saved history is private to this local server/device, not cloud synchronization.
  Guest cookie loss/expiry can remove access to retained files; explicit export
  and consent-based copying remain available while access is valid.
- Human T16 task timing/correctness/clarity and screen-reader-user study remain
  unmeasured. The participant agreed, but automated submissions are not evidence
  of their experience. No general novice/performance claim is made.
- Seven official enterprise sources informed design; external hands-on/pixel
  research was unavailable under access policy. See ENTERPRISE_UI_RESEARCH.
- Redaction is best effort; downloaded reports cannot be recalled. Controlled
  integrations do not certify arbitrary production infrastructure or repairs.
- Main bundle579.59kB minified/169.58kB gzip retains Vite's nonblocking chunk-size
  notice and existing ReactFlow directive notice. Graph/tour code is lazy-loaded;
  no claim of broad device/field performance follows from local measurements.

Next action: review the single PR and the local preview. Merge, owned Google
setup/live verification and any further product scope require separate user
instruction. The authorized experience batch stops here after PR delivery.
