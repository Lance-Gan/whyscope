import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { compileControlledArtifact, mapCodeContextFrame, runCodeContextDemo } from "../../apps/demo-app/src/code-context-lab.ts";
import { previewCodeContextCapture } from "../../packages/diagnostic-core/src/index.ts";

const digest = (text: string) => createHash("sha256").update(text).digest("hex");

test("real compiled errors map through native v3 source maps to actual committed source with 1-based positions", async () => {
  const started = Date.now();
  const capture = await runCodeContextDemo({ permission: "read-controlled-repository", sourceMap: "present" });
  const finished = Date.now();
  assert.deepEqual(previewCodeContextCapture(capture).capture, capture);
  assert.match(capture.repository.commitSha, /^[0-9a-f]{40}$/);
  assert.equal(capture.repository.subject, "Add controlled failure module");
  assert.ok(Date.parse(capture.repository.committedAt) >= started - 1_000);
  assert.ok(Date.parse(capture.repository.committedAt) <= finished);
  assert.ok(capture.release.activatedAt && Date.parse(capture.release.activatedAt) >= started);
  assert.equal(capture.errors.length, 3);
  const artifact = compileControlledArtifact();
  assert.doesNotMatch(artifact.artifactText, /sourceMappingURL/);
  assert.equal(capture.release.artifactFile, "dist/failure.cjs");
  assert.equal(capture.release.artifactSha256, artifact.artifactSha256);
  assert.equal(capture.release.sourceMapSha256, artifact.sourceMapSha256);
  const expected = ["TypeError", "TypeError", "RangeError"];
  for (const [index, error] of capture.errors.entries()) {
    assert.ok(error.occurredAt && Date.parse(error.occurredAt) >= Date.parse(capture.release.activatedAt!));
    assert.ok(error.occurredAt && Date.parse(error.occurredAt) <= finished);
    assert.match(error.stack, new RegExp(`^${expected[index]}:`));
    assert.equal(error.generated.file, "dist/failure.cjs");
    assert.equal(error.mapping.status, "mapped");
    assert.equal(error.mapping.sourcePath, "src/failure.ts");
    const lines = artifact.sourceText.split("\n");
    const sourceLineIndex = lines.findIndex((line) => line.includes(`throw new ${expected[index]}`));
    assert.equal(error.mapping.line, sourceLineIndex + 1);
    assert.equal(error.mapping.column, lines[sourceLineIndex]!.indexOf("new ") + 1);
    assert.match(error.mapping.excerpt!, new RegExp(`${sourceLineIndex + 1} \\|.*throw new ${expected[index]}`));
  }
  assert.equal(capture.errors[0]!.stack, capture.errors[1]!.stack);
  assert.notEqual(capture.errors[0]!.message, capture.errors[2]!.message);
  assert.notEqual(capture.errors[0]!.generated.line, capture.errors[2]!.generated.line);
  assert.doesNotMatch(JSON.stringify(capture), /example\.invalid|\/private\/|\/tmp\/|node:vm|\/Users\/|sourceRoot/);
});

test("missing source map preserves real runtime errors and artifact identity without guessing original locations", async () => {
  const capture = await runCodeContextDemo({ permission: "read-controlled-repository", sourceMap: "missing" });
  assert.equal(capture.release.sourceMapSha256, null);
  assert.equal(capture.release.artifactSha256, compileControlledArtifact().artifactSha256);
  assert.equal(capture.errors.length, 3);
  for (const error of capture.errors) {
    assert.equal(error.mapping.status, "missing");
    assert.equal(error.mapping.sourcePath, null);
    assert.equal(error.mapping.line, null);
    assert.equal(error.mapping.column, null);
    assert.equal(error.mapping.excerpt, null);
    assert.match(error.mapping.reason, /unknown/);
    assert.match(error.stack, /dist\/failure\.cjs:[0-9]+:[0-9]+/);
  }
});

test("artifact/source/map byte mismatches fail closed rather than mapping an unrelated build", () => {
  const artifact = compileControlledArtifact();
  const generated = { file: "dist/failure.cjs", line: 1, column: 1 };
  for (const change of [
    { artifactText: `${artifact.artifactText}\n// unrelated build` },
    { sourceText: `${artifact.sourceText}\n// unrelated source` },
    { mapText: `${artifact.mapText} ` },
    { sourceMapSha256: "0".repeat(64) },
    { generated: { ...generated, file: "https://untrusted.invalid/failure.js" } },
    { generated: { ...generated, line: -1 } },
  ]) assert.throws(() => mapCodeContextFrame({ ...artifact, generated, ...change }), /Source map/);
});

test("source-map boundary rejects URLs, traversal, sourceRoot, embedded sources, malformed VLQ and oversized maps", () => {
  const artifact = compileControlledArtifact();
  const original = JSON.parse(artifact.mapText) as Record<string, unknown>;
  const generated = { file: "dist/failure.cjs", line: 1, column: 1 };
  for (const changed of [
    { ...original, sources: ["https://untrusted.invalid/failure.ts"] },
    { ...original, sources: ["../src/failure.ts"] },
    { ...original, sources: ["/private/source.ts"] },
    { ...original, sources: ["src/.env.ts"] },
    { ...original, sourceRoot: "https://untrusted.invalid/" },
    { ...original, sourcesContent: ["untrusted code"] },
    { ...original, file: "dist/other.cjs" },
    { ...original, version: 2 },
    { ...original, mappings: "!!!!" },
    { ...original, mappings: "AA" },
    { ...original, mappings: "ggggggg" },
    { ...original, mappings: "A," },
    { ...original, mappings: "AAAA".repeat(9_000) },
  ]) {
    const mapText = JSON.stringify(changed);
    assert.throws(() => mapCodeContextFrame({ ...artifact, generated, mapText, sourceMapSha256: digest(mapText) }), /Source map/);
  }
  assert.throws(() => mapCodeContextFrame({ ...artifact, generated, mapText: "{", sourceMapSha256: digest("{") }), /Source map/);
});

test("valid matching map without a generated entry returns unmapped, not invented source coordinates", () => {
  const artifact = compileControlledArtifact();
  const mapping = mapCodeContextFrame({ ...artifact, generated: { file: "dist/failure.cjs", line: 1, column: 1 } });
  assert.equal(mapping.status, "unmapped");
  assert.equal(mapping.line, null);
  assert.equal(mapping.sourcePath, null);
  assert.match(mapping.reason, /unknown/);
});

test("controlled code lab requires explicit bounded permission and cleans up temporary Git repositories", async () => {
  const prefix = `whyscope-code-context-${process.pid}-`;
  const before = new Set((await readdir(tmpdir())).filter((name) => name.startsWith(prefix)));
  await assert.rejects(runCodeContextDemo({ permission: "denied", sourceMap: "present" } as unknown as Parameters<typeof runCodeContextDemo>[0]), /Explicit permission/);
  await assert.rejects(runCodeContextDemo({ permission: "read-controlled-repository", sourceMap: "present", repositoryRoot: "/private" } as Parameters<typeof runCodeContextDemo>[0]), /Explicit permission/);
  await Promise.all([
    runCodeContextDemo({ permission: "read-controlled-repository", sourceMap: "present" }),
    runCodeContextDemo({ permission: "read-controlled-repository", sourceMap: "missing" }),
  ]);
  const remaining = (await readdir(tmpdir())).filter((name) => name.startsWith(prefix));
  assert.ok(remaining.every((name) => before.has(name)));
});
