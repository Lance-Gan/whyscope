# Controlled repair verification (T15)

`runVerificationDemo({ permission: "run-controlled-verification", change: "fix" | "none" })` runs a bounded before/after experiment in a disposable local Git repository. It requires explicit permission. The API accepts no user command, source code, repository path, destination URL or production target.

## What actually runs

1. The lab writes a fixed repository-owned TypeScript HTTP service and fixed regression tests into a private temporary directory. The existing TypeScript compiler produces `dist/api.mjs`; no dependency is installed and no imported/user-repository code is executed.
2. It creates the real Git branch `controlled/baseline` and commits the failing source, artifact and tests. It records the actual commit SHA and compiled artifact SHA-256.
3. It starts the installed Node executable with this exact fixed command, using an argument array without a shell:

   ```sh
   node --test --test-isolation=none --test-timeout=6000 --test-reporter=tap tests/regression.test.mjs
   ```

4. The child imports the compiled service, opens an ephemeral `127.0.0.1` listener, records its real activation time and reads the actual artifact bytes to confirm their hash. Three real requests check the failing route (expected HTTP 200), health route (expected HTTP 200) and missing-permission response (expected HTTP 403). The baseline actually returns HTTP 500 for the first check; Node emits the failed assertion and exits 1. This expected baseline failure is evidence, not an infrastructure failure.
5. It creates `controlled/repair-verification`. `fix` changes the fixed demo's dependency-readiness condition, recompiles and commits it. `none` creates a real unchanged checkpoint, preserving the same artifact as a negative control. Both variants rerun exactly the same command and checks.
6. The child closes the real server in its test teardown and emits a completion record only from the close callback. The parent waits for process completion, removes the disposable repository in `finally`, checks that it is absent, and then returns the validated capture. Cleanup flags are based on these checks, not assumed defaults.

The fixed variant must actually yield HTTP 200 and exit 0, with three passing checks. The negative control remains HTTP 500 and exit 1. A new Git checkpoint alone therefore cannot establish a repair. The same tests also check that the health response and permission boundary remain intact.

## Evidence and interpretation

`RepairCapture` retains a unique run ID, actual Node version, `controlled-local-node` environment, before/after Git branches and commit SHAs, artifact hashes, local activation and command start/end times, command, actual exit codes, sanitized stdout/stderr, and timestamped HTTP observations. Each request has a named `checkId`, so the authenticated `/failure` request is never confused with the separate denied request to the same path.

Machine-readable JSON observation markers accompany the real TAP output; they do not replace the test runner's assertions. The lab validates the loaded artifact hash, all three observations, successful teardown, test totals, cancellation/skipping counts and actual exit code before accepting a phase. Timeout, killed process, oversized output, missing records, or failed process startup produces an unavailable run. It never manufactures an exit code, successful check, timestamp or cleanup result for those failures.

The same fixed-runner consistency checks apply at capture preview and canonical case validation. TAP test outcomes/totals, JSON request/activation/closure records, build hash, exit status and structured facts must agree. The retained check evidence text must also match its stored command/output metadata. A review found and fixed the case where a failed TAP log could otherwise accompany a claimed successful result; both capture substitution and direct evidence-text substitution are now rejected. These are consistency checks on supplied evidence, not cryptographic authentication of an imported capture.

The local artifact activation is the only deployment-like event in this experiment. It is not a production release. A passing run establishes only the three named checks on the recorded local artifact, runtime and environment. It does not prove production repair, complete regression coverage, browser compatibility, performance, or absence of unrelated faults. The `none` variant provides a reproducible unresolved result; the workspace can preserve it when a case is reopened.

The workspace's verification history, scoped result/reopen semantics and report behavior are implemented by the shared repair capture and case model. Manual diagnostic answers remain distinct from these actual regression runs. Test ideas are recommendations until run; they are not additional passed checks.

## Safety and limits

- All source and test code are fixed constants owned by this repository. This workflow is not an arbitrary command runner or untrusted-code sandbox.
- Only the temporary repository is initialized, branched or committed. The project repository, user repositories, remotes and production systems are not modified. Git uses a fixed executable, explicit environment, no hooks/signing, and disabled network protocols.
- The child receives a small clean environment; it does not inherit `NODE_OPTIONS`, `NODE_PATH`, Git settings, proxies or credentials. Its HTTP agent explicitly disables environment proxies.
- The listener binds only IPv4 loopback, uses a fresh memory-only capability, checks the exact Host, rejects browser Origin headers and closes connections. Headers, capability values, cookies, arbitrary request bodies and port numbers are not retained.
- Each HTTP request has a two-second deadline and 1 KiB response limit. The Node test runner has a six-second deadline; the parent has an eight-second process limit and 32 KiB output bound. `--test-isolation=none` keeps this controlled fixture in the one child process, so terminating it cannot leave a test-runner descendant behind.
- Captured output preserves actual TAP results while replacing only the known temporary root with `[controlled-repository]`; shared capture validation/redaction then applies. Git author emails, external configuration and temporary absolute paths are not exposed.
- Teardown closes the server even when an assertion fails. The temporary directory is removed on success or failure. These are local cleanup operations, not production rollback or automated deployment.

The [official Node test runner](https://nodejs.org/api/test.html#test-runner-execution-model) documents process isolation and actual test execution. The fixed command's options were checked against this environment's Node 26.8.1 before implementation. No new dependency, external service, API key, model request, MCP or Skill is part of T15.

## Focused verification

`tests/unit/verification-lab.test.ts` runs real fixed and unchanged variants, checks the observed HTTP/TAP/build evidence and temporal ordering, rejects unsupported permission/command/path input, verifies temporary-repository cleanup, and runs again under hostile inherited Node/Git/proxy variables to verify environment isolation. API and case-history tests separately cover persistence, scoped outcomes, reopening and permissions.

On 2026-11-16, all four focused lab integration tests passed using actual temporary Git repositories and Node/HTTP execution. The fixed run observed `500 → 200` and exit `1 → 0`; the unchanged negative control observed `500 → 500` and exit `1 → 1`. Health and denied-permission checks remained `200` and `403` in both runs. Focused ESLint passed; the full TypeScript, core/API and browser gates are recorded by the task closeout in STATUS.

```sh
npx tsc --project tsconfig.test.json
node --test .cache/unit/tests/unit/verification-lab.test.js
```

Actual results and the complete Phase C gate are recorded in `docs/STATUS.md`. This task does not start T16 or T17 and does not activate automatic healing, external AI or deployment.
