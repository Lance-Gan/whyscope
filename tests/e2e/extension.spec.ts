import { chromium, expect, test, type BrowserContext, type Page, type Worker } from "@playwright/test";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";

const demoOrigin = "http://127.0.0.1:5174";
const workspaceOrigin = "http://127.0.0.1:5173";
const hostPermission = "http://127.0.0.1/*";
const stateKey = "whyscope.quick-capture.v1";
interface RuntimeState { armed: boolean; events: unknown[]; target: { tabId: number; origin: string } | null; notice: string }
interface NativeChrome {
  permissions: { getAll(): Promise<{ origins: string[] }>; contains(value: { origins: string[] }): Promise<boolean> };
  storage: { session: { get(key: string): Promise<Record<string, RuntimeState>> } };
  developerPrivate: {
    addHostPermission(id: string, host: string): Promise<void>;
    addUserSpecifiedSites(value: { siteSet: string; hosts: string[] }): Promise<void>;
    getUserSiteSettings(): Promise<{ restrictedSites: string[] }>;
  };
}
// These evaluations call Chromium's actual APIs. No permissions, capture events,
// extension storage, or worker listeners are stubbed or seeded by this suite.

async function withExtension(run: (context: BrowserContext, worker: Worker, id: string) => Promise<void>) {
  const profile = await mkdtemp(join(tmpdir(), "whyscope-extension-test-"));
  let context: BrowserContext | undefined;
  try {
    const path = resolve("apps/extension/dist");
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true,
      args: ["--enable-unsafe-extension-debugging", `--disable-extensions-except=${path}`, `--load-extension=${path}`],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const id = new URL(worker.url()).hostname;
    expect(id).toMatch(/^[a-p]{32}$/);
    await run(context, worker, id);
  } finally { await context?.close(); await rm(profile, { recursive: true, force: true }); }
}

async function state(worker: Worker): Promise<RuntimeState | undefined> {
  return worker.evaluate(key => (globalThis as unknown as { chrome: NativeChrome }).chrome.storage.session.get(key).then(value => value[key]), stateKey);
}

async function pregrant(context: BrowserContext, id: string) {
  const manager = await context.newPage();
  await manager.goto(`chrome://extensions/?id=${id}`);
  // Browser-managed per-host preapproval; this is not a test of clicking the
  // native permission dialog's Accept button. The extension still invokes its
  // real permissions.request from its UI and must receive the actual grant.
  await manager.evaluate(({ id, host }) => (globalThis as unknown as { chrome: NativeChrome }).chrome.developerPrivate.addHostPermission(id, host), { id, host: hostPermission });
  await manager.close();
}

async function toolbar(context: BrowserContext, page: Page, id: string) {
  await page.bringToFront();
  const browser = context.browser();
  if (!browser) throw new Error("Persistent Chromium browser is unavailable");
  const cdp = await browser.newBrowserCDPSession();
  try {
    const { targetInfos } = await cdp.send("Target.getTargets", { filter: [{ type: "tab", exclude: false }, { exclude: true }] });
    const tab = targetInfos.find(target => target.url === page.url());
    if (!tab) throw new Error("The actual browser tab target is unavailable");
    await cdp.send("Extensions.triggerAction", { id, targetId: tab.targetId });
    await expect.poll(async () => (await cdp.send("Target.getTargets", { filter: [{}] })).targetInfos.some(target => target.url === `chrome-extension://${id}/sidepanel.html`)).toBe(true);
  } finally { await cdp.detach(); }
}

async function panelFor(context: BrowserContext, demo: Page, id: string) {
  await toolbar(context, demo, id);
  // The native side panel target is verified above. Playwright doesn't expose
  // that auxiliary target as a Page, so interact with the identical extension
  // document in a regular extension tab, as in Playwright's extension guide.
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${id}/sidepanel.html`);
  await panel.setViewportSize({ width: 390, height: 844 });
  expect(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(panel.locator("#target")).toHaveText(demoOrigin);
  return panel;
}

async function captureHttp(context: BrowserContext, worker: Worker, id: string) {
  await pregrant(context, id);
  const demo = await context.newPage();
  await demo.goto(demoOrigin);
  const panel = await panelFor(context, demo, id);
  await panel.getByRole("button", { name: "Allow this site and start capture", exact: true }).focus();
  await panel.keyboard.press("Enter");
  await expect.poll(async () => (await state(worker))?.armed).toBe(true);
  await demo.bringToFront();
  await demo.getByRole("button", { name: "Run HTTP 500", exact: true }).click();
  await expect(demo.getByRole("status")).toContainText("is ready");
  await expect(panel.getByLabel("Redacted browser capture", { exact: true })).toContainText("500");
  await expect.poll(async () => (await state(worker))?.events.length).toBe(1);
  return { demo, panel };
}

test("native scoped permission captures a real failure, reviews a one-use handoff and opens an evidence-backed workspace case", async () => {
  await withExtension(async (context, worker, id) => {
    const writes: string[] = [];
    context.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/cases") && request.method() !== "GET") writes.push(request.url()); });
    const { panel } = await captureHttp(context, worker, id);
    const granted = await worker.evaluate(() => (globalThis as unknown as { chrome: NativeChrome }).chrome.permissions.getAll());
    expect(granted.origins).toEqual([hostPermission]);
    await panel.getByRole("button", { name: "Stop capture", exact: true }).click();
    await mkdir(".cache/t12-qa", { recursive: true });
    await panel.screenshot({ path: ".cache/t12-qa/extension-panel-390.png", fullPage: true });
    await expect(panel.getByRole("button", { name: "Review in WhyScope", exact: true })).toBeDisabled();
    await panel.getByLabel("Local WhyScope address", { exact: true }).fill(`${workspaceOrigin}/`);
    await panel.getByRole("checkbox", { name: "I reviewed this redacted capture.", exact: true }).focus();
    await panel.keyboard.press("Space");
    await expect(panel.getByRole("checkbox", { name: "I reviewed this redacted capture.", exact: true })).toBeChecked();
    const created = context.waitForEvent("page");
    await panel.getByRole("button", { name: "Review in WhyScope", exact: true }).click();
    const web = await created;
    await web.waitForURL(`${workspaceOrigin}/#extension=*`);
    await web.setViewportSize({ width: 390, height: 844 });
    await expect(web.getByRole("heading", { name: "Review your browser capture", exact: true })).toBeFocused();
    expect(web.url()).not.toMatch(/500|api%2Ffailure|token|Authorization|Cookie/i);
    const handoffUrl = web.url();
    const wrongTab = await context.newPage();
    await wrongTab.goto(handoffUrl);
    await wrongTab.getByRole("button", { name: "Load reviewed browser capture", exact: true }).click();
    await expect(wrongTab.getByRole("alert")).toContainText("capture is unavailable");
    expect(await wrongTab.evaluate(() => sessionStorage.getItem("whyscope.case-session.v1"))).toBeNull();
    // A ticket remains bound to both its actual browser tab and its workspace
    // origin. Send a genuine external message from that tab at another origin.
    const ticket = new URLSearchParams(new URL(handoffUrl).hash.slice(1)).get("capture")!;
    await web.goto(demoOrigin);
    const refused = await web.evaluate(({ id, ticket }) => new Promise(resolve => {
      (globalThis as unknown as { chrome: { runtime: { sendMessage(id: string, message: unknown, callback: (reply: unknown) => void): void } } }).chrome.runtime.sendMessage(id, { type: "whyscope.capture.claim", ticket }, resolve);
    }), { id, ticket });
    expect(refused).toEqual({ ok: false });
    await web.goto(handoffUrl);
    await web.getByRole("button", { name: "Load reviewed browser capture", exact: true }).click();
    await expect(web.getByRole("region", { name: "Browser capture review", exact: true })).toBeVisible();
    expect(await web.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await web.screenshot({ path: ".cache/t12-qa/workspace-capture-review-390.png", fullPage: true });
    const replay = await context.newPage();
    await replay.goto(handoffUrl);
    await replay.getByRole("button", { name: "Load reviewed browser capture", exact: true }).click();
    await expect(replay.getByRole("alert")).toContainText("capture is unavailable");
    expect(await web.evaluate(() => sessionStorage.getItem("whyscope.case-session.v1"))).toBeNull();
    await web.getByRole("checkbox", { name: "I reviewed this capture and want to start a new case.", exact: true }).check();
    await web.getByRole("button", { name: "Start browser investigation", exact: true }).click();
    await expect(web.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
    const value = await web.evaluate(() => (JSON.parse(sessionStorage.getItem("whyscope.case-session.v1")!) as { case: DiagnosticCase }).case);
    expect(value.evidence.length).toBeGreaterThan(0);
    expect(value.dataSources.some(source => source.kind === "browser")).toBe(true);
    expect(value.evidence.every(evidence => evidence.occurredAt !== null)).toBe(true);
    expect(value.relations).toEqual([]);
    expect(value.stepResults).toEqual([]);
    expect(writes).toEqual([]);
    await web.getByRole("button", { name: "Continue in Guided", exact: true }).click();
    await expect(web.getByRole("region", { name: "Current diagnostic check", exact: true })).toBeVisible();
    await web.getByRole("button", { name: "Advanced Investigation", exact: true }).click();
    expect(await web.evaluate(() => (JSON.parse(sessionStorage.getItem("whyscope.case-session.v1")!) as { case: DiagnosticCase }).case.evidence)).toEqual(value.evidence);
    await web.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
    const savedResponse = web.waitForResponse(response => new URL(response.url()).pathname === "/api/cases" && response.request().method() === "POST");
    await web.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
    expect((await savedResponse).status()).toBe(201);
    await expect(web.getByText("Saved on this device", { exact: true })).toBeVisible();
    const saved = await web.evaluate(() => (JSON.parse(sessionStorage.getItem("whyscope.case-session.v1")!) as { case: DiagnosticCase }).case);
    expect(saved.dataSources.some(source => source.kind === "browser" && source.retention === "until-deleted")).toBe(true);
    expect(saved.evidence.map(item => item.content)).toEqual(value.evidence.map(item => item.content));
    const reopened = await context.newPage();
    const loaded = reopened.waitForResponse(response => new URL(response.url()).pathname === `/api/cases/${saved.id}` && response.request().method() === "GET");
    await reopened.goto(web.url());
    expect((await loaded).status()).toBe(200);
    await expect(reopened.getByText("Saved on this device", { exact: true })).toBeVisible();
    expect(await reopened.evaluate(() => (JSON.parse(sessionStorage.getItem("whyscope.case-session.v1")!) as { case: DiagnosticCase }).case)).toEqual(saved);
    const downloading = reopened.waitForEvent("download");
    await reopened.getByRole("button", { name: "Export redacted report", exact: true }).click();
    const path = await (await downloading).path();
    expect(path).not.toBeNull();
    const report = JSON.parse(await readFile(path!, "utf8")) as { case: { id: string }; evidence: { id: string; rawContent: string }[]; scope: { repairTested: boolean }; privacy: { rawCapturesIncluded: boolean } };
    expect(report.case.id).toBe(saved.id);
    expect(report.evidence.map(item => item.id)).toEqual(saved.evidence.map(item => item.id));
    expect(report.privacy.rawCapturesIncluded).toBe(false);
    expect(report.scope.repairTested).toBe(false);
    expect(report.evidence.every(item => item.rawContent === "omitted")).toBe(true);
    const deleted = reopened.waitForResponse(response => new URL(response.url()).pathname === `/api/cases/${saved.id}` && response.request().method() === "DELETE");
    await reopened.getByRole("button", { name: "Delete saved case", exact: true }).click();
    expect((await deleted).status()).toBe(204);
    expect(await reopened.evaluate(async id => (await fetch(`/api/cases/${id}`, { credentials: "same-origin" })).status, saved.id)).toBe(404);
  });
});

test("actual revoked host access clears retained capture and prevents subsequent collection", async () => {
  await withExtension(async (context, worker, id) => {
    const { demo, panel } = await captureHttp(context, worker, id);
    await panel.getByRole("button", { name: "Revoke site access", exact: true }).click();
    await expect.poll(async () => (await state(worker))?.events.length).toBe(0);
    await expect.poll(async () => (await state(worker))?.armed).toBe(false);
    expect((await worker.evaluate(() => (globalThis as unknown as { chrome: NativeChrome }).chrome.permissions.getAll())).origins).toEqual([]);
    await demo.bringToFront();
    await demo.getByRole("button", { name: "Run HTTP 500", exact: true }).click();
    await expect(demo.getByRole("status")).toContainText("is ready");
    expect((await state(worker))?.events).toEqual([]);
    await expect(panel.getByRole("button", { name: "Review in WhyScope", exact: true })).toBeDisabled();
  });
});

test("native restricted-site settings and absent permission leave actual requests uncaptured", async () => {
  await withExtension(async (context, worker, id) => {
    const manager = await context.newPage();
    await manager.goto(`chrome://extensions/?id=${id}`);
    await manager.evaluate(origin => (globalThis as unknown as { chrome: NativeChrome }).chrome.developerPrivate.addUserSpecifiedSites({ siteSet: "USER_RESTRICTED", hosts: [origin] }), demoOrigin);
    expect((await manager.evaluate(() => (globalThis as unknown as { chrome: NativeChrome }).chrome.developerPrivate.getUserSiteSettings())).restrictedSites).toContain(demoOrigin);
    await manager.close();
    const demo = await context.newPage(); await demo.goto(demoOrigin);
    const panel = await panelFor(context, demo, id);
    await panel.getByRole("button", { name: "Allow this site and start capture", exact: true }).click();
    // Native permission UI remains pending in headless Chromium. Test the real
    // denied/missing access state, not a mocked request(false) or fake Cancel.
    await demo.bringToFront();
    await demo.getByRole("button", { name: "Run HTTP 500", exact: true }).click();
    await expect(demo.getByRole("status")).toContainText("is ready");
    expect((await worker.evaluate(() => (globalThis as unknown as { chrome: NativeChrome }).chrome.permissions.getAll())).origins).toEqual([]);
    expect((await state(worker))?.armed).toBe(false);
    expect((await state(worker))?.events).toEqual([]);
    await expect(panel.getByRole("button", { name: "Review in WhyScope", exact: true })).toBeDisabled();
  });
});

test("internal pages and navigating away from a permitted origin clear capture safely", async () => {
  await withExtension(async (context, worker, id) => {
    const { demo, panel } = await captureHttp(context, worker, id);
    const retained = (await state(worker))!.events;
    await demo.reload();
    expect((await state(worker))!.events).toEqual(retained);
    expect((await state(worker))!.target?.origin).toBe(demoOrigin);
    await demo.goto("about:blank");
    await expect.poll(async () => (await state(worker))?.target).toBeNull();
    expect((await state(worker))?.events).toEqual([]);
    await toolbar(context, demo, id);
    await expect(panel.getByRole("status")).toContainText("This page cannot be captured");
    await expect(panel.getByRole("button", { name: "Allow this site and start capture", exact: true })).toBeDisabled();
    await expect(panel.getByRole("button", { name: "Review in WhyScope", exact: true })).toBeDisabled();
  });
});


test("native request errors and private request metadata stay within the redacted selected-origin capture", async () => {
  await withExtension(async (context, worker, id) => {
    const writes: string[] = [];
    context.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/cases") && request.method() !== "GET") writes.push(request.url()); });
    const { demo, panel } = await captureHttp(context, worker, id);
    // These are authored test-only strings sent only to the controlled loopback
    // server. No real credentials, personal captures or external requests occur.
    await context.addCookies([{ name: "private-test-cookie", value: "test-cookie-value-omit", url: demoOrigin }]);
    expect(await demo.evaluate(async () => (await fetch("/private-test-request?token=test-query-value-omit#test-fragment-omit", {
      method: "POST", headers: { Authorization: "Bearer test-header-value-omit", "Content-Type": "text/plain" }, body: "test-body-value-omit",
    })).status)).toBe(405);
    await expect.poll(async () => (await state(worker))?.events.length).toBe(2);
    const retained = JSON.stringify(await state(worker));
    expect(retained).toContain("/private-test-request");
    expect(retained).not.toMatch(/test-(?:cookie|query|fragment|header|body)-value-omit|test-fragment-omit|Authorization|Cookie|headers|body|\?token/);
    expect(await demo.evaluate(async () => { try { await fetch("/api/reset"); return "unexpected-success"; } catch { return "actual-network-failure"; } })).toBe("actual-network-failure");
    await expect.poll(async () => (await state(worker))?.events.length).toBeGreaterThanOrEqual(3);
    const captured = (await state(worker))!.events as { kind: string; error: string | null; occurredAt: string }[];
    expect(captured.some(event => event.kind === "request-error" && /^net::ERR_/.test(event.error ?? ""))).toBe(true);
    expect(captured.every(event => Number.isFinite(Date.parse(event.occurredAt)))).toBe(true);
    await expect(panel.getByLabel("Redacted browser capture", { exact: true })).not.toContainText("test-header-value-omit");
    expect(writes).toEqual([]);
    // The host grant spans loopback ports, but collection must still enforce
    // the exact selected origin and selected tab in the actual worker.
    const before = (await state(worker))!.events.length;
    const otherTabCreated = context.waitForEvent("page");
    await worker.evaluate(url => (globalThis as unknown as { chrome: { tabs: { create(options: { url: string; active: boolean }): Promise<unknown> } } }).chrome.tabs.create({ url, active: false }), workspaceOrigin);
    const otherTab = await otherTabCreated;
    await otherTab.waitForURL(`${workspaceOrigin}/`);
    expect(await otherTab.evaluate(async () => (await fetch("/api/cases/not-existing-cross-origin-case")).status)).toBeGreaterThanOrEqual(400);
    await demo.evaluate(() => fetch("/private-test-request"));
    await expect.poll(async () => (await state(worker))!.events.length).toBe(before + 1);
    expect(JSON.stringify((await state(worker))!.events)).not.toContain("not-existing-cross-origin-case");
  });
});


test("revocation clears an unclaimed handoff ticket before the workspace can load it", async () => {
  await withExtension(async (context, worker, id) => {
    const { panel } = await captureHttp(context, worker, id);
    await panel.getByRole("button", { name: "Stop capture", exact: true }).click();
    await panel.getByLabel("Local WhyScope address", { exact: true }).fill(`${workspaceOrigin}/`);
    await panel.getByRole("checkbox", { name: "I reviewed this redacted capture.", exact: true }).check();
    const created = context.waitForEvent("page");
    await panel.getByRole("button", { name: "Review in WhyScope", exact: true }).click();
    const web = await created;
    await web.waitForURL(`${workspaceOrigin}/#extension=*`);
    await panel.getByRole("button", { name: "Revoke site access", exact: true }).click();
    await expect.poll(async () => (await state(worker))?.events.length).toBe(0);
    expect(await worker.evaluate(() => (globalThis as unknown as { chrome: NativeChrome }).chrome.storage.session.get("whyscope.quick-capture.handoff.v1"))).toEqual({});
    await web.getByRole("button", { name: "Load reviewed browser capture", exact: true }).click();
    await expect(web.getByRole("alert")).toContainText("capture is unavailable");
    expect(await web.evaluate(() => sessionStorage.getItem("whyscope.case-session.v1"))).toBeNull();
  });
});
