# GitHub sync policy — WhyScope

## Goal
Use GitHub as the durable remote backup and collaboration/review surface for the existing WhyScope product plan, source code, tests and task checkpoints. GitHub is not the deployment platform; pushing is not publishing a running service.

## Approved destination
- Personal owner: `Lance-Gan` (GitHub API account type `User`, verified 2026-11-14).
- Repository: `https://github.com/Lance-Gan/whyscope`, **PRIVATE** only.
- Approved `origin`: `https://github.com/Lance-Gan/whyscope.git`; initial baseline branch: `main`.
- Use persistent GitHub CLI HTTPS authentication via the system credential store. Never copy credentials into this repository or chat.
- The initial upload to `main` is explicitly authorized. For subsequent tasks, use the branch/PR procedure below; this authorization does not allow automatic merges or deployments.

## Defaults
- Target repository: `whyscope`, **private**. Determine the authenticated GitHub owner with `gh auth status`; never guess an account or organization.
- Initial baseline: after checking filenames, `.gitignore`, secrets and git status, push a single documented initial commit to `main` using the authorized account. If a repository/remote already exists, inspect it first: do **not** overwrite, replace, force-push or merge unrelated histories without explicit user instruction.
- Subsequent product tasks: complete the selected task and pass its relevant validation before publishing. Prefer a descriptive feature branch from the latest reviewed baseline; push the branch and open a PR. **Do not automatically merge**. Keep branch strategy consistent with actual existing repository rules. If the user explicitly authorizes direct-to-main for a solo prototype, allow normal non-force commits only after checks pass.
- On blocked/incomplete tasks: record truthful status locally and, if a backup is needed, push to a clearly labeled work-in-progress branch; never present it as passing or merged.
- `docs/STATUS.md` reflects actual results, commit SHA, branch, push success/failed state, PR URL if created, and next step.
- Never assume a prior Codex cloud task has left uncommitted files available; Git remote and verified commits are the recovery baseline.

## Initial upload procedure
1. Inspect files under repository root. Upload the **unpacked project files**, not the ZIP archive.
2. Run `git status`, `git remote -v`, `gh auth status`, `gh repo view` as applicable. Check existing `.git` and `origin` before changing them.
3. Ensure `.gitignore` excludes `.env`, `.env.*` (except `.env.example`), tokens, private keys, node_modules, build outputs, test traces, and local browser profiles. Do not commit user diagnostic logs, HAR captures or screenshots that may contain sensitive data.
4. Review staged paths (`git diff --cached --name-only`, `git diff --cached --stat`), scan for accidental credentials and sensitive files. If a token is detected, remove it and revoke/rotate it as appropriate; never bypass GitHub push protection.
5. If needed and allowed, run `gh auth login` interactively. Do not ask the user to paste tokens in the chat or codebase.
6. For a new local repo, `git init -b main`. Create baseline commit after validation. Use `gh repo create whyscope --private --source=. --remote=origin --push` only if no conflicting remote/repo exists and the CLI is authorized.
7. Verify with `git ls-remote --heads origin` and `gh repo view --web` or `gh repo view --json url,visibility` before claiming upload success.

## Subsequent per-task upload
- Read AGENTS.md + current TASKS/Txx.md + docs/STATUS.md.
- Verify task acceptance. Update docs/STATUS.md with actual command outputs and limitations.
- Inspect staged diff and secret safety, commit a scoped change with a meaningful message, push to the approved branch; open PR via `gh pr create` when possible.
- Never use `git push --force`, `--force-with-lease`, `git reset --hard`, `git clean -fd`, or overwrite remote histories without explicit authorization.
- Stop at current task. The user reviews/merges PR; next task should begin against the latest accepted baseline.

### Explicit Phase A exception (2026-11-14)
The user authorizes sequential T01–T04 checkpoints on `codex/phase-A-diagnostic-core`, each independently verified, committed and pushed. A passing checkpoint permits the next task in this batch; a failure blocks dependent tasks. Create one PR targeting main after T04 and complete Phase A/CI verification. Do not merge or begin T05. This bounded authorization, recorded in `docs/PHASE_A.md`, supersedes only the normal per-task stop/PR cadence.

## Codex Cloud
Codex Cloud tasks use isolated workspaces. Publishing an environment, creating a PR, and pushing commits are distinct operations. Confirm repository access and that the final changes actually reached the remote. Never claim that a cloud task's temporary filesystem is the GitHub backup.

## Minimum repository policy
Private by default; protect secrets. Commit source, plans, tests, lockfiles, small non-sensitive fixtures and CI definitions. Do not commit credentials, user recordings, live production telemetry, environment-specific secrets or huge generated artifacts. Consider GitHub Actions after T00. Never automatically deploy production from a GitHub push.

### Authorized frontend batch (2026-11-14)
The user authorizes T05–T08 sequentially on `feat/interactive-diagnostics` from accepted main. Verify and push each task checkpoint before the next; produce one PR after T08 with design decisions, screenshots, actual tests and limitations. This supersedes only the per-task stop/PR cadence for this batch. Public names should describe the feature, without unnecessary tool branding. Preserve authorship/audit records; no auto-merge, force push, deployment or T09.

### Authorized Phase B2 batch (2026-11-14)
The user now authorizes T09–T11 sequentially on `feat/diagnostic-completion` from
accepted main after UI integration. Verify, document, commit and confirm each
checkpoint push before the next task. Create one reviewable PR to main at the
batch boundary. See `PHASE_B2.md`; no auto-merge, T12 or live AI connection.

### Authorized Phase C batch (2026-11-15)
The user authorizes T12–T15 sequentially on `feat/professional-diagnostics`, based
on accepted main with T09–T11 merged. Each verified task is committed and its
remote SHA confirmed before continuing. One PR to main after T15 and complete
Phase C verification; no automatic merge, external AI, paid services, production
writes or T16/T17 work. See PHASE_C.md.

### Authorized T16/T17 experience upgrade (2026-11-21)
The user authorizes the six checkpoints in `EXPERIENCE_UPGRADE.md` sequentially
on `feat/investigation-experience` from accepted main854d712. Verify, document,
commit and confirm each checkpoint push; continue automatically through expanded
T17. Create one final PR to main. No automatic merge, public deployment, billing
or external AI; live Google verification remains explicitly deferred when owned
configuration is unavailable. This supersedes earlier task-stop wording only for
this approved batch.
