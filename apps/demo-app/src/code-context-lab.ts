import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { SourceMap } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { createContext, Script } from "node:vm";
import ts from "typescript";
import { openReadOnlyRepository } from "../../api/src/repository-context.ts";
import { previewCodeContextCapture, type CodeContextCapture } from "../../../packages/diagnostic-core/src/index.ts";

const execute = promisify(execFile);
const ARTIFACT_FILE = "dist/failure.cjs";
const SOURCE_FILE = "src/failure.ts";
const MAP_FILE = "dist/failure.cjs.map";
const TRUSTED_SOURCE = `type FailureKind = "repeat" | "different";
function repeatFailure(): never {
  const state: { ready: boolean } = { ready: false };
  if (!state.ready) {
    throw new TypeError("Controlled dependency is unavailable");
  }
  throw new Error("Unreachable controlled branch");
}
function distinctFailure(): never {
  throw new RangeError("Controlled batch size is outside its limit");
}
export function runFailure(kind: FailureKind): never {
  if (kind === "repeat") return repeatFailure();
  return distinctFailure();
}
`;
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const invalidMap = () => new Error("Source map is unavailable, mismatched, or outside the controlled artifact scope.");

/** Fixed repository-owned source only. No imported or repository-supplied code is compiled or executed. */
export function compileControlledArtifact() {
  const compiled = ts.transpileModule(TRUSTED_SOURCE, {
    fileName: SOURCE_FILE, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, sourceMap: true, inlineSources: false },
  });
  if (!compiled.sourceMapText || compiled.diagnostics?.some((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)) throw invalidMap();
  const original = JSON.parse(compiled.sourceMapText) as { mappings: string; names: string[] };
  // Package the compiler's unchanged mappings with explicit repository-relative
  // artifact names. There is no sourceRoot resolution or external source fetch.
  const mapText = JSON.stringify({ version: 3, file: ARTIFACT_FILE, sources: [SOURCE_FILE], names: original.names, mappings: original.mappings });
  // Keep lookup explicit even if the host enabled global automatic source maps.
  const artifactText = compiled.outputText.replace(/\/\/# sourceMappingURL=failure\.js\.map(?:\r?\n)?$/, "");
  return {
    sourceText: TRUSTED_SOURCE, artifactText, mapText,
    sourceSha256: sha256(TRUSTED_SOURCE), artifactSha256: sha256(artifactText), sourceMapSha256: sha256(mapText),
  };
}

function validateMappings(mappings: string, lines: string[], names: string[]): void {
  if (!mappings || mappings.length > 24_000 || !/^[A-Za-z0-9+/;,]+$/.test(mappings)) throw invalidMap();
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let source = 0; let originalLine = 0; let originalColumn = 0; let name = 0; let mapped = 0;
  for (const line of mappings.split(";")) {
    let generatedColumn = 0;
    if (!line) continue;
    for (const segment of line.split(",")) {
      const values: number[] = [];
      let value = 0; let shift = 0;
      for (const character of segment) {
        const digit = alphabet.indexOf(character);
        value += (digit & 31) * 2 ** shift;
        if (digit & 32) { shift += 5; if (shift > 25) throw invalidMap(); }
        else { values.push(value & 1 ? -Math.floor(value / 2) : Math.floor(value / 2)); value = 0; shift = 0; }
      }
      if (shift !== 0 || ![1, 4, 5].includes(values.length) || values[0]! < 0) throw invalidMap();
      generatedColumn += values[0]!;
      if (generatedColumn < 0 || generatedColumn > 32_768) throw invalidMap();
      if (values.length >= 4) {
        source += values[1]!; originalLine += values[2]!; originalColumn += values[3]!;
        if (source !== 0 || originalLine < 0 || originalLine >= lines.length || originalColumn < 0 || originalColumn > lines[originalLine]!.length) throw invalidMap();
        mapped++;
      }
      if (values.length === 5) { name += values[4]!; if (name < 0 || name >= names.length) throw invalidMap(); }
    }
  }
  if (!mapped) throw invalidMap();
}

/** Validates artifact identity before invoking Node's native source-map lookup. */
export function mapCodeContextFrame(options: {
  generated: { file: string; line: number; column: number };
  sourceText: string; artifactText: string; mapText: string | null;
  sourceSha256: string; artifactSha256: string; sourceMapSha256: string | null;
}): CodeContextCapture["errors"][number]["mapping"] {
  if (options.generated.file !== ARTIFACT_FILE || !Number.isSafeInteger(options.generated.line) || options.generated.line < 1
      || !Number.isSafeInteger(options.generated.column) || options.generated.column < 1
      || Buffer.byteLength(options.sourceText) > 32_768 || Buffer.byteLength(options.artifactText) > 32_768
      || sha256(options.sourceText) !== options.sourceSha256 || sha256(options.artifactText) !== options.artifactSha256) throw invalidMap();
  const missing = { sourcePath: null, line: null, column: null, excerpt: null };
  const generatedLines = options.artifactText.split("\n");
  if (options.generated.line > generatedLines.length || options.generated.column > generatedLines[options.generated.line - 1]!.length + 1) throw invalidMap();
  if (options.mapText === null) {
    if (options.sourceMapSha256 !== null) throw invalidMap();
    return { status: "missing", ...missing, reason: "No source map was retained for this executed artifact; original source location is unknown." };
  }
  if (Buffer.byteLength(options.mapText) > 32_768 || sha256(options.mapText) !== options.sourceMapSha256) throw invalidMap();
  let payload: { version: 3; file: string; sources: string[]; names: string[]; mappings: string };
  try {
    const value = JSON.parse(options.mapText) as Record<string, unknown>;
    if (!value || typeof value !== "object" || Array.isArray(value)
        || Object.keys(value).sort().join(",") !== "file,mappings,names,sources,version"
        || value.version !== 3 || value.file !== ARTIFACT_FILE
        || !Array.isArray(value.sources) || value.sources.length !== 1 || value.sources[0] !== SOURCE_FILE
        || !Array.isArray(value.names) || value.names.length > 100 || value.names.some((name) => typeof name !== "string" || !/^[A-Za-z_$][A-Za-z0-9_$]{0,99}$/.test(name))
        || typeof value.mappings !== "string") throw invalidMap();
    payload = value as typeof payload;
  } catch { throw invalidMap(); }
  const lines = options.sourceText.split("\n");
  if (payload.mappings.split(";").length > generatedLines.length) throw invalidMap();
  validateMappings(payload.mappings, lines, payload.names);
  const native = new SourceMap({ ...payload, sourceRoot: "", sourcesContent: [] });
  const origin = native.findOrigin(options.generated.line, options.generated.column);
  if (!("fileName" in origin)) return { status: "unmapped", ...missing, reason: "The matching source map has no entry for this generated frame; original source location is unknown." };
  if (origin.fileName !== SOURCE_FILE || origin.lineNumber < 1 || origin.lineNumber > lines.length
      || origin.columnNumber < 1 || origin.columnNumber > lines[origin.lineNumber - 1]!.length + 1) throw invalidMap();
  const first = Math.max(1, origin.lineNumber - 1);
  const last = Math.min(lines.length, origin.lineNumber + 1);
  const excerpt = lines.slice(first - 1, last).map((line, index) => `${first + index} | ${line}`).join("\n");
  return {
    status: "mapped", sourcePath: SOURCE_FILE, line: origin.lineNumber, column: origin.columnNumber, excerpt,
    reason: "Native source-map entry from the executed artifact; excerpt read from the same committed source. Location association, not proof of the failure cause.",
  };
}

async function seedGit(root: string, args: string[]): Promise<string> {
  try {
    return (await execute("/usr/bin/git", [
      "--no-pager", "--no-replace-objects", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false",
      "-c", "commit.gpgsign=false", "-c", "protocol.allow=never", "-c", "init.templateDir=", ...args,
    ], {
      cwd: root, timeout: 3_000, maxBuffer: 32_768, encoding: "utf8",
      env: {
        PATH: "/usr/bin:/bin", LANG: "C", LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_SYSTEM: "/dev/null", GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_COUNT: "0", GIT_TERMINAL_PROMPT: "0", GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "",
        GIT_AUTHOR_NAME: "WhyScope controlled demo", GIT_AUTHOR_EMAIL: "controlled-demo@example.invalid",
        GIT_COMMITTER_NAME: "WhyScope controlled demo", GIT_COMMITTER_EMAIL: "controlled-demo@example.invalid",
      },
    })).stdout;
  } catch { throw new Error("The controlled local Git fixture could not be prepared."); }
}

/** Temp-repository writes seed this fixed demo only; all context reads use the read-only adapter. */
export async function runCodeContextDemo(options: {
  permission: "read-controlled-repository"; sourceMap: "present" | "missing";
}): Promise<CodeContextCapture> {
  if (!options || Object.getPrototypeOf(options) !== Object.prototype
      || Object.keys(options).sort().join(",") !== "permission,sourceMap"
      || options.permission !== "read-controlled-repository" || !["present", "missing"].includes(options.sourceMap)) {
    throw new TypeError("Explicit permission for the controlled repository and a source-map choice are required.");
  }
  const root = await realpath(await mkdtemp(join(tmpdir(), `whyscope-code-context-${process.pid}-`)));
  try {
    const artifact = compileControlledArtifact();
    await mkdir(join(root, "src")); await mkdir(join(root, "dist"));
    await writeFile(join(root, SOURCE_FILE), artifact.sourceText, { mode: 0o600 });
    await writeFile(join(root, ARTIFACT_FILE), artifact.artifactText, { mode: 0o600 });
    if (options.sourceMap === "present") await writeFile(join(root, MAP_FILE), artifact.mapText, { mode: 0o600 });
    await seedGit(root, ["init", "--quiet"]);
    await seedGit(root, ["add", "--", "src", "dist"]);
    await seedGit(root, ["commit", "--quiet", "--no-verify", "-m", "Add controlled failure module"]);
    const commitSha = (await seedGit(root, ["rev-parse", "--verify", "HEAD"])).trim();
    const reader = await openReadOnlyRepository({ repositoryRoot: root, approvedRepositoryRoot: root, permission: options.permission });
    const commit = await reader.readCommit(commitSha);
    const sourceText = await reader.readTextFile(commitSha, SOURCE_FILE);
    const committedArtifact = await reader.readTextFile(commitSha, ARTIFACT_FILE);
    const mapText = options.sourceMap === "present" ? await reader.readTextFile(commitSha, MAP_FILE) : null;
    if (sha256(sourceText) !== artifact.sourceSha256 || sha256(committedArtifact) !== artifact.artifactSha256
        || (mapText !== null && sha256(mapText) !== artifact.sourceMapSha256)) throw invalidMap();
    const context = createContext({ exports: Object.create(null) as Record<string, unknown> }, { codeGeneration: { strings: false, wasm: false } });
    // Execute the trusted compiler output from memory, never a blob loaded from Git.
    new Script(artifact.artifactText, { filename: ARTIFACT_FILE }).runInContext(context, { timeout: 100 });
    const activatedAt = new Date().toISOString();
    const errors: CodeContextCapture["errors"] = [];
    for (const kind of ["repeat", "repeat", "different"] as const) {
      try {
        new Script(`exports.runFailure("${kind}")`, { filename: "controlled-invocation.cjs" }).runInContext(context, { timeout: 100 });
        throw new Error("The controlled error did not occur.");
      } catch (error) {
        const occurredAt = new Date().toISOString();
        const recorded = error as { name?: unknown; message?: unknown; stack?: unknown };
        if (!["TypeError", "RangeError"].includes(String(recorded.name)) || typeof recorded.message !== "string" || typeof recorded.stack !== "string") {
          // eslint-disable-next-line preserve-caught-error -- Do not retain raw host stack paths in an API error cause.
          throw new Error("The controlled runtime error could not be captured.");
        }
        const frame = recorded.stack.split("\n").find((line) => /^\s+at (?:repeatFailure|distinctFailure) \(dist\/failure\.cjs:[0-9]+:[0-9]+\)$/.test(line));
        const location = frame?.match(/dist\/failure\.cjs:([0-9]+):([0-9]+)\)/);
        // eslint-disable-next-line preserve-caught-error -- Do not retain raw host stack paths in an API error cause.
        if (!frame || !location) throw new Error("The controlled runtime frame could not be captured.");
        const generated = { file: ARTIFACT_FILE, line: Number(location[1]), column: Number(location[2]) };
        errors.push({
          id: `runtime-${errors.length + 1}`, occurredAt, message: recorded.message,
          stack: `${String(recorded.name)}: ${recorded.message}\n${frame}`, generated,
          mapping: mapCodeContextFrame({ ...artifact, sourceText, artifactText: committedArtifact, mapText,
            sourceMapSha256: mapText === null ? null : artifact.sourceMapSha256, generated }),
        });
      }
    }
    return previewCodeContextCapture({
      version: 1, collectedAt: new Date().toISOString(), repository: { label: "Controlled local repository", ...commit },
      release: { label: "Local controlled artifact", activatedAt, artifactFile: ARTIFACT_FILE, artifactSha256: artifact.artifactSha256,
        sourceMapSha256: mapText === null ? null : artifact.sourceMapSha256 }, errors,
    }).capture;
  } finally { await rm(root, { recursive: true, force: true }); }
}
