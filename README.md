# WhyScope

A minimal TypeScript monorepo with a versioned, validated DiagnosticCase core and deterministic error recognition,
a deterministic manual-check engine, and three reproducible, explicitly
**Simulated** fault examples with an evidence inspector. A loopback API saves owned cases to private local files.
Product diagnostic UI, user-facing evidence import, AI service, and deployment
are not implemented.

## Local setup

Use Node **26.8.1** (`.node-version`) and npm **11.19.0** (`packageManager`).
If needed, install the pinned npm with `npm install --global npm@11.19.0`.
From the repository root, including in a fresh clone:

```sh
npm ci
npm run check
npm run dev
```

Open http://127.0.0.1:5173. The server binds to loopback and fails if that port is
occupied. Stop it with Ctrl+C. No credentials or `.env` file are required.

| Command | Actual behavior |
| --- | --- |
| `npm run typecheck` | Strict TypeScript check of web/API, core, fixtures, and tests |
| `npm run lint` | ESLint recommended JavaScript/TypeScript rules; warnings fail |
| `npm test` / `npm run test:unit` | Compile and run Node core/file/real loopback HTTP tests; delete stale compiled tests first |
| `npm run build` | Build the sample into `apps/web/dist` |
| `npm run preview` | Serve the built sample at http://127.0.0.1:4173 |
| `npm run api` | Start the separate anonymous local API at http://127.0.0.1:3080 |
| `npm run check` | Typecheck, lint, unit tests, then build; stop at the first failure |
| `npm run test:e2e` | Real isolated headless Chromium checks; run `npx playwright install chromium` first |
| `npm run demo` | Intentionally faulty loopback application at http://127.0.0.1:5174 |
| `npm run capture:demos` | Re-record actual controlled faults with isolated Chromium and redact the demo catalog |

The inspector opens recorded connection reset, JavaScript TypeError and HTTP 500
evidence. The separate demo app actually emits these controlled failures. See
[reproduction and evidence limits](docs/DEMO_FIXTURES.md).

## Layout and tooling

- `apps/web`: Vite + TypeScript controlled-example inspector; homepage/modes are subsequent tasks.
- `apps/api`: Node built-in HTTP and atomic private JSON files; session/owner checks,
  revisions and restart recovery. See [local API setup and retention](docs/LOCAL_API.md).
- `packages/diagnostic-core`: strict versioned case schemas, provenance and update
  invariants, bounded JSON round trips, redacted error recognition, scoped manual
  diagnostic checks with replay, and the original fixture summary helper.
  See [the model contract](docs/DIAGNOSTIC_MODEL.md) and
  [recognition contract](docs/ERROR_RECOGNITION.md), and
  [check/replay contract](docs/DIAGNOSTIC_ENGINE.md); Zod validates unknown inputs.
- `tests/fixtures`, `tests/unit`: shared synthetic data and the Node test harness,
  including real HTTP integration tests. A sandbox may request permission for
  loopback test ports; no production service or personal browser is contacted.
- `apps/demo-app`: loopback-only faulty browser/API app; no accounts or production services.
- `tests/e2e`: Playwright checks with isolated Chromium; CI installs its pinned browser.
- `scripts`: test-output cleanup and actual controlled capture collection.
- `.github/workflows/ci.yml`: locked install and only the implemented checks, on
  pushes to main/task branches and PRs into main. No deployment or automatic merge.

Direct development dependencies and the npm lockfile are pinned. TypeScript 5.9.3
is used because the selected typescript-eslint release supports it; its current
peer range excludes TypeScript 7. Node supplies unit/integration testing; pinned Playwright supplies real browser testing. The API uses native TypeScript in pinned Node; strict typechecking, native startup
smoke and HTTP tests verify it. Build output currently refers to the web bundle.

The scoped minimatch 11.0.8 override removes
[GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249)
from typescript-estree's development dependency. Its named `minimatch` API is
retained; lint and unit checks must remain green when updating this override.

The existing development MCP allows HTTP loopback only, so its browser blocks
Vite's `ws:` hot-reload connection. This does not prevent the sample from loading.
Use `npm run build` then `npm run preview` for a browser smoke test without HMR;
no MCP permissions need to change. Ordinary local browsers can use `npm run dev`.

See [README_START_HERE.md](README_START_HERE.md) for the planning-document index,
[docs/STATUS.md](docs/STATUS.md) for observed results, and
[docs/GITHUB_SYNC.md](docs/GITHUB_SYNC.md) for the approved private branch/PR workflow.
The authorized Phase A checkpoint ledger is [docs/PHASE_A.md](docs/PHASE_A.md).
The current frontend checkpoint ledger is [docs/FRONTEND_BATCH.md](docs/FRONTEND_BATCH.md).
The T05 inspector does not yet implement the homepage or investigation modes.
