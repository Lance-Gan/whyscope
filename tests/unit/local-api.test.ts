import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { request as httpRequest } from "node:http";
import { access, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { createServer, preview } from "vite";
import { localApiPlugin } from "../../apps/web/local-api.ts";
import { createCaseFromText } from "../../packages/diagnostic-core/src/index.ts";

async function setup(t: TestContext, mode: "dev" | "preview") {
  const directory = await mkdtemp(join(tmpdir(), "whyscope-web-api-"));
  const root = join(directory, "web");
  const data = join(directory, "private");
  await mkdir(join(root, "dist"), { recursive: true });
  await writeFile(join(root, "index.html"), "<!doctype html><title>Local test fixture</title><p>Local UI</p>");
  await writeFile(join(root, "dist", "index.html"), "<!doctype html><title>Local test fixture</title><p>Local UI</p>");
  const previous = process.env["WHYSCOPE_DATA_DIR"];
  process.env["WHYSCOPE_DATA_DIR"] = data;
  const plugin = localApiPlugin();
  if (previous === undefined) delete process.env["WHYSCOPE_DATA_DIR"];
  else process.env["WHYSCOPE_DATA_DIR"] = previous;
  const config = {
    configFile: false as const, root, plugins: [plugin], logLevel: "silent" as const,
    server: { host: "127.0.0.1", port: 0, strictPort: true, fs: { allow: [directory] } },
    preview: { host: "127.0.0.1", port: 0, strictPort: true },
  };
  const vite = mode === "dev" ? await createServer(config) : await preview(config);
  t.after(async () => { await vite.close(); await rm(directory, { recursive: true, force: true }); });
  if (mode === "dev") await (vite as Awaited<ReturnType<typeof createServer>>).listen();
  const address = vite.httpServer?.address();
  assert.ok(address && typeof address !== "string");
  assert.equal(address.address, "127.0.0.1");
  return { vite, origin: `http://127.0.0.1:${address.port}`, data, root };
}

async function rawRequest(origin: string, headers: Record<string, string | string[]>) {
  return new Promise<{ status: number; body: string; cors: string | undefined }>((resolve, reject) => {
    const request = httpRequest(`${origin}/api/session`, { method: "POST", headers }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => { body += chunk; });
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body, cors: response.headers["access-control-allow-origin"] }));
      response.on("error", reject);
    });
    request.on("error", reject);
    request.end("{}");
  });
}

for (const mode of ["dev", "preview"] as const) {
  test(`${mode} serves UI and native case API on one loopback origin, preserving owner checks`, async (t) => {
    const { vite, origin, data } = await setup(t, mode);
    assert.equal((await fetch(origin)).status, 200);
    await assert.rejects(access(join(data, ".lock")), { code: "ENOENT" });
    const health = await fetch(`${origin}/api/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: "ok", access: "loopback-only" });
    const headers = { Origin: origin, "Content-Type": "application/json" };
    const session = await fetch(`${origin}/api/session`, { method: "POST", headers, body: "{}" });
    assert.equal(session.status, 201);
    const cookie = session.headers.get("set-cookie")!.split(";")[0]!;
    assert.match(session.headers.get("set-cookie")!, /HttpOnly; SameSite=Strict; Path=\/api/);
    const identity = await session.json() as { ownerId: string };
    const value = createCaseFromText("HTTP 500", {
      caseId: "same-origin-case", ownerId: identity.ownerId, recordedAt: new Date().toISOString(),
      occurredAt: null, environment: "Authored local test", sourceLabel: "Authored same-origin test",
      simulated: true, retention: "until-deleted",
    });
    const saved = await fetch(`${origin}/api/cases`, { method: "POST", headers: { ...headers, Cookie: cookie }, body: JSON.stringify(value) });
    assert.equal(saved.status, 201);
    assert.deepEqual(await saved.json(), { revision: 1, case: value });
    assert.equal((await fetch(`${origin}/api/cases/${value.id}`)).status, 401);
    const restored = await fetch(`${origin}/api/cases/${value.id}`, { headers: { Cookie: cookie } });
    assert.deepEqual(await restored.json(), { revision: 1, case: value });
    const files = await readdir(join(data, "cases"));
    const privateFile = join(data, "cases", files[0]!);
    assert.match(await readFile(privateFile, "utf8"), /same-origin-case/);
    for (const suffix of ["", "?raw", "?import"]) {
      const leak = await fetch(`${origin}/@fs/${privateFile}${suffix}`);
      if (mode === "dev") assert.notEqual(leak.status, 200, `Private stored JSON was served via ${suffix || "static"}`);
      // Preview may return its HTML app fallback for an unknown path, never JSON.
      assert.doesNotMatch(leak.headers.get("content-type") ?? "", /application\/json/);
      assert.doesNotMatch(await leak.text(), /same-origin-case|revision/);
    }
    await vite.close();
    await assert.rejects(access(join(data, ".lock")), { code: "ENOENT" });
  });

  test(`${mode} rejects cross-origin and malformed API requests without CORS or header rewriting`, async (t) => {
    const { origin } = await setup(t, mode);
    const base = { "Content-Type": "application/json" };
    for (const headers of [
      base,
      { ...base, Origin: "https://untrusted.invalid" },
      { ...base, Origin: origin, "Sec-Fetch-Site": "cross-site" },
      { ...base, Origin: origin, "Sec-Fetch-Site": "same-site" },
      { ...base, Origin: origin, Host: "untrusted.invalid" },
    ]) {
      const response = await rawRequest(origin, headers);
      assert.equal(response.status, 403, JSON.stringify(headers));
      assert.equal(response.cors, undefined);
    }
    const duplicate = await rawRequest(origin, { ...base, Origin: [origin, origin] });
    assert.equal(duplicate.status, 400);
    assert.match(duplicate.body, /DUPLICATE_HEADER/);
    const query = await fetch(`${origin}/api/health?target=http://169.254.169.254/`);
    assert.equal(query.status, 400);
    assert.equal(query.headers.get("cache-control"), "no-store");
    const preflight = await fetch(`${origin}/api/session`, { method: "OPTIONS", headers: { Origin: origin } });
    assert.equal(preflight.status, 405);
    assert.equal(preflight.headers.get("access-control-allow-origin"), null);
  });
}

test("the UI integration rejects non-loopback listener overrides before opening private storage", async () => {
  await assert.rejects(createServer({
    configFile: false, plugins: [localApiPlugin()], logLevel: "silent",
    server: { host: "0.0.0.0", strictPort: true }, preview: { host: "127.0.0.1", strictPort: true },
  }), /127\.0\.0\.1/);
});

for (const command of ["dev", "preview"] as const) {
  test(`npm ${command} releases private storage after forwarded shutdown signals`, { timeout: 20_000 }, async (t) => {
    const data = await mkdtemp(join(tmpdir(), `whyscope-${command}-shutdown-`));
    const child = spawn("npm", ["run", command, "--workspace", "@whyscope/web", "--", "--port", "0"], {
      cwd: process.cwd(), detached: true, stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, CI: "true", WHYSCOPE_DATA_DIR: data, NO_COLOR: "1" },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString("utf8"); });
    child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString("utf8"); });
    // npm can exit while Vite is still releasing its store. The child keeps
    // the inherited output streams open until its shutdown hooks finish.
    const closed = new Promise<void>((resolve) => child.once("close", () => resolve()));
    const signalGroup = (signal: NodeJS.Signals) => {
      if (!child.pid) return;
      try { process.kill(-child.pid, signal); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error; }
    };
    t.after(async () => {
      signalGroup("SIGKILL");
      await closed;
      await rm(data, { recursive: true, force: true });
    });
    const origin = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`npm ${command} startup timed out: ${stderr}`)), 10_000);
      child.once("error", (error) => { clearTimeout(timeout); reject(error); });
      child.once("exit", () => { clearTimeout(timeout); reject(new Error(`npm ${command} exited before startup: ${stderr}`)); });
      const check = () => {
        const match = /http:\/\/127\.0\.0\.1:\d+/.exec(stdout);
        if (match) { clearTimeout(timeout); resolve(match[0]); }
      };
      child.stdout.on("data", check);
      check();
    });
    assert.equal((await fetch(`${origin}/api/health`)).status, 200);
    assert.ok(Number(await readFile(join(data, ".lock"), "utf8")) > 0);
    // npm forwards the same process-group signal to its child again. The store
    // must finish closing even after Vite's own one-shot listener is removed.
    signalGroup(command === "dev" ? "SIGINT" : "SIGTERM");
    await closed;
    await assert.rejects(access(join(data, ".lock")), { code: "ENOENT" });
    // npm may report the conventional signal exit after Vite already released
    // its lock; that is distinct from an application exception during cleanup.
    if (stderr) {
      assert.match(stderr, /npm error code (?:130|143)/);
      assert.doesNotMatch(stderr, /(?:TypeError|ReferenceError|SyntaxError|Error:|UNSAFE_DIRECTORY|STORE_LOCKED)/);
    }
  });
}
