# Read-only code and release context (T14)

The explicit **controlled repository** permission enables one local code-context experiment. It creates a private temporary Git repository, commits a fixed repository-owned TypeScript example and its compiled artifact, loads that trusted artifact, and captures three actual runtime errors. Two identical `TypeError` occurrences belong together; a different `RangeError` stays separate. Nothing is cloned, fetched, pushed or changed in the user's project or a production repository.

The local API accepts only `permission: "read-controlled-repository"` and `sourceMap: "present" | "missing"`. It accepts no repository path, command, source code, revision expression, arbitrary URL or remote credential. This integration demonstrates actual Git/source-map boundaries; it does not connect a personal repository, deployment service or GitHub API.

## Observed execution and source mapping

`compileControlledArtifact()` compiles only the fixed source literal in `apps/demo-app/src/code-context-lab.ts`, using the existing TypeScript 5.9.3 dependency and `transpileModule`. The compiler's v3 mappings remain unchanged; packaging names the artifact `dist/failure.cjs` and its source `src/failure.ts`. The optional `sourceMappingURL` comment is removed, so a host's global source-map setting cannot trigger automatic map resolution. No imported file or Git blob is executed.

The trusted compiler output executes in a fresh `vm` context with 100 ms invocation limits and dynamic code generation disabled. This is **not an untrusted-code sandbox**: only repository-owned fixed code is permitted. The captured stack retains the real error name/message and the first controlled function frame. Host frames, absolute temporary paths and unrelated process frames are omitted. Occurrence timestamps are taken when each error is caught; the local artifact activation time is recorded after the module loads. The commit date is read from the actual Git commit, at Git's second precision.

The read-only adapter retrieves the committed source, artifact and optional map. SHA-256 comparison binds them to the bytes produced by that compilation before mapping. Captures retain the executed artifact hash and, when present, map hash. These establish byte identity within this controlled run; they are not signatures or attestations about an external deployment.

The map boundary accepts only bounded v3 maps for those exact relative source/artifact names. It rejects `sourceRoot`, absolute paths, URLs, traversal, embedded sources, unknown map fields, malformed/out-of-range VLQ segments, excessive maps and byte mismatches. It then uses Node's native `SourceMap.findOrigin`, not line-number guessing. Both its input and output positions are **1-based**. In the current example, the genuine generated `7:15` frame maps to original `5:11`; the distinct `12:11` frame maps to `10:9`. The excerpt is at most three lines from the same committed source, then passes the shared redaction/validation boundary.

When the map is intentionally absent, no map file is committed or read, and its hash is null. Actual runtime frames remain available; original path, line, column and excerpt remain null. A valid map without an entry yields `unmapped`, also with unknown original coordinates. Neither case manufactures source locations.

The [official Node API](https://nodejs.org/api/module.html#sourcemapfindoriginlinenumber-columnnumber) documents `findOrigin`'s 1-based positions; source-map support is currently **Experimental**. It is verified on this repository's Node 26.8.1. The [official TypeScript compiler API guide](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API) documents `transpileModule`. No new dependency was added for T14.

## Read-only repository boundary

`apps/api/src/repository-context.ts` is an internal capability adapter. Each call requires the explicit permission and the exact approved, absolute, canonical repository root. The HTTP API never supplies that root; only the controlled lab creates it. The temporary directory is removed in `finally`, including on failure.

- Only fixed `/usr/bin/git` plumbing commands (`cat-file`, `ls-tree`) read context. Commands use argument arrays without a shell, full lowercase commit SHA identifiers, literal pathspecs, bounded output and two-second subprocess timeouts. Revision expressions, abbreviations and option injection are rejected.
- Git receives a small explicit environment, not inherited `GIT_*`, SSH, pager, proxy or configuration variables. System/global config are disabled; hooks, fsmonitor, external diff, attributes, replace refs, lazy fetch and protocols are disabled. This follows the [official Git environment controls](https://git-scm.com/docs/git#_environment_variables).
- The adapter deliberately supports simple local repositories with a small core-only configuration. It rejects configuration includes, remote/config sections, worktree indirection, shallow/promisor repositories, object alternates and symbolic links within metadata. It rechecks metadata before each Git read. Repositories outside that bounded subset are unavailable, not silently downgraded.
- Source reads require regular committed code/map blobs, approved relative ASCII paths and a 32 KiB limit. Dot/private paths, traversal, private-name components, unsupported extensions, symlinks, binary/malformed UTF-8 and oversized blobs are rejected. Current working-tree bytes are never substituted for committed source.
- Commit output contains only SHA, commit time and redacted subject. No author email, repository root, environment value, credential or remote URL is returned. The adapter's internal raw source is used only to verify bytes and construct a bounded excerpt; the final capture passes shared text redaction and validation before review/persistence.

Real tests take a repository content/mode/mtime snapshot before and after reads, including when malicious inherited config and a replace ref are present. Reads leave it unchanged. No hook or text-conversion helper runs. Temporary fixture creation uses its own explicit environment and disables signing/hooks; those temporary commits are the only writes needed to establish the test source.

This is not a multi-user filesystem isolation boundary. It relies on the current local OS account and a private temporary directory. It does not grant access to arbitrary user repositories; adding such an integration would require a separate explicit grant, revocation, repository compatibility and concurrent-mutation review. Windows and Git installations outside `/usr/bin/git` are currently unsupported rather than resolved through an untrusted PATH.

## Interpretation and verification

Grouping is deterministic over retained error identity/context. It does not claim every occurrence in one group has one proven cause. Commit, activation and nearby error timing describe a potential release association only; neither source mapping nor a temporal edge proves the commit caused the error. Source-map results are derived evidence linked to the retained runtime and repository evidence. The local artifact label is not a production release claim. T15 repair verification is separate and is not implemented here.

On 2026-11-16, the five real repository-adapter tests and six real code-context lab tests passed. They exercise actual temporary Git commits, read-only snapshot equality, authorization/root matching, private paths, symlinks, dangerous configuration, replace refs and inherited environment isolation; actual compilation/runtime/source-map matching; accurate 1-based coordinates; missing/unmapped cases; malicious/mismatched maps; and temporary-repository cleanup. Seven API tests separately passed the actual present/missing, permission and concurrency paths. Tests use no fabricated commit metadata or runtime stack to stand in for the integration.

Focused commands:

```sh
npx tsc --project tsconfig.test.json
node --test .cache/unit/tests/unit/repository-context.test.js .cache/unit/tests/unit/code-context-lab.test.js
```

Full regression/browser gates and the verified Git checkpoint are recorded in `docs/STATUS.md`. No external AI, production modification, automatic PR, deployment or repair outcome is part of this capture.
