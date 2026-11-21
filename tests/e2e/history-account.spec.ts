import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import { expect, test as base, type BrowserContext, type Locator, type Page } from "@playwright/test";
import type { AuthRuntimeOptions, AuthStatus } from "../../apps/api/src/auth.ts";
import { localApiPlugin } from "../../apps/web/local-api.ts";
import { buildDiagnosticReport, createDemoCase, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";
import { confirmReviewedImport } from "./import-helpers.ts";

type ConsoleAudit = {
  watchContext: (context: BrowserContext) => void;
  allowResourceFailure: (page: Page, url: string, status: number) => void;
};
const test = base.extend<{ consoleAudit: ConsoleAudit }>({
  consoleAudit: [async ({ context }, use, testInfo) => {
    const issues: string[] = [];
    const watchedContexts = new WeakSet<BrowserContext>();
    const watchedPages = new WeakSet<Page>();
    const allowedFailures = new WeakMap<Page, { url: string; status: number }[]>();
    const watchPage = (page: Page) => {
      if (watchedPages.has(page)) return;
      watchedPages.add(page);
      page.on("pageerror", error => issues.push(`Uncaught: ${error.message}`));
      page.on("console", message => {
        if (message.type() !== "warning" && message.type() !== "error") return;
        const text = message.text(), url = message.location().url;
        const resourceStatus = /^Failed to load resource: the server responded with a status of (\d{3})\b/.exec(text);
        if (message.type() === "error" && resourceStatus) {
          const status = Number(resourceStatus[1]);
          const resource = URL.canParse(url) ? new URL(url) : null;
          // The initial anonymous session probe is expected to receive 401.
          // React warnings and arbitrary failures never match this exception.
          const anonymousProbe = status === 401 && resource !== null
            && ["127.0.0.1", "localhost"].includes(resource.hostname)
            && ["/api/session", "/api/auth"].includes(resource.pathname);
          if (anonymousProbe || allowedFailures.get(page)?.some(failure => failure.url === url && failure.status === status)) return;
        }
        issues.push(`${message.type()}: ${text} (${url})`);
      });
    };
    const audit: ConsoleAudit = {
      watchContext(target) {
        if (watchedContexts.has(target)) return;
        watchedContexts.add(target);
        target.on("page", watchPage);
        target.pages().forEach(watchPage);
      },
      allowResourceFailure(page, url, status) {
        const failures = allowedFailures.get(page) ?? [];
        failures.push({ url, status });
        allowedFailures.set(page, failures);
      },
    };
    audit.watchContext(context);
    await use(audit);
    if (issues.length) await testInfo.attach("unexpected-browser-console", { body: issues.join("\n"), contentType: "text/plain" });
    expect(issues, "Account/history flows must not emit React warnings, console errors or uncaught exceptions").toEqual([]);
  }, { auto: true }],
});

const cacheKey = "whyscope.case-session.v1";
const retentionLabel = "Keep a private copy on this device until I delete it.";
type CachedCase = { case: DiagnosticCase; persistence: "tab" | "device"; dirty: boolean; pendingSave: DiagnosticCase | null };
async function cached(page: Page): Promise<CachedCase | null> {
  return page.evaluate(key => {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, cacheKey) as Promise<CachedCase | null>;
}
async function enterWorkspace(page: Page, origin?: string): Promise<void> {
  await page.goto(origin ?? "/");
  const sample = page.getByRole("button", { name: "Try a sample investigation", exact: true });
  const activeCase = page.locator("#active-case");
  await expect.poll(async () => await sample.isVisible() || await activeCase.isVisible(), {
    message: "Wait for authenticated entry to resolve to either the start screen or an active case",
  }).toBe(true);
  if (await sample.isVisible()) await sample.click();
  await expect(activeCase).toBeVisible();
}
async function saveCurrent(page: Page): Promise<DiagnosticCase> {
  const consent = page.getByRole("checkbox", { name: retentionLabel, exact: true });
  if (await consent.isVisible()) await consent.check();
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  await expect(page.getByText("Saved on this device", { exact: true })).toBeVisible();
  const snapshot = await cached(page);
  expect(snapshot?.persistence).toBe("device");
  return snapshot!.case;
}
async function authoredPrivateCase(page: Page, marker: string): Promise<void> {
  await page.getByRole("button", { name: "Add an error", exact: true }).click();
  await page.getByRole("textbox", { name: "Your error or log", exact: true }).fill(`HTTP/1.1 500 Internal Server Error\nGET /authored-account-check\n${marker}`);
  await page.getByRole("button", { name: "Investigate this error", exact: true }).click();
  await confirmReviewedImport(page);
}
async function history(page: Page): Promise<Locator> {
  const region = page.getByRole("main", { name: "Investigation history", exact: true });
  if (!await region.isVisible()) await page.getByRole("button", { name: "Investigation history", exact: true }).click();
  await expect(region.getByRole("heading", { name: "Saved investigations", exact: true })).toBeVisible();
  return region;
}
const historyRow = (region: Locator, id: string) => region.getByLabel(`Saved investigation ${id}`, { exact: true });
async function search(region: Locator): Promise<void> {
  await region.getByRole("button", { name: "Search history", exact: true }).click();
}

test("guests search, filter, reopen, export and delete explicit saved history across reloads without registration", async ({ page, context }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await enterWorkspace(page);
  const http = await saveCurrent(page);
  await page.getByRole("button", { name: "JavaScript TypeError", exact: true }).click();
  const javascript = await saveCurrent(page);
  const region = await history(page);
  await expect(historyRow(region, http.id)).toBeVisible();
  await expect(historyRow(region, javascript.id)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("history-desktop-1440.png"), fullPage: true });
  await testInfo.attach("history-desktop-1440", { path: testInfo.outputPath("history-desktop-1440.png"), contentType: "image/png" });

  await region.getByLabel("Search saved investigations", { exact: true }).fill("TypeError");
  await search(region);
  await expect(historyRow(region, javascript.id)).toBeVisible();
  await expect(historyRow(region, http.id)).toHaveCount(0);
  await region.getByLabel("Search saved investigations", { exact: true }).clear();
  await region.locator("summary").filter({ hasText: "Filter history" }).click();
  await region.getByLabel("History provenance", { exact: true }).selectOption("observed");
  await search(region);
  await expect(historyRow(region, javascript.id)).toHaveCount(0);
  await region.getByLabel("History provenance", { exact: true }).selectOption("simulated");
  await region.getByLabel("History status", { exact: true }).selectOption("open");
  await region.getByLabel("History source", { exact: true }).selectOption(http.dataSources[0]!.kind);
  await search(region);
  await expect(historyRow(region, http.id)).toBeVisible();

  const downloaded = page.waitForEvent("download");
  await historyRow(region, http.id).getByRole("button", { name: "Export report", exact: true }).click();
  const download = await downloaded;
  const path = await download.path();
  expect(path).not.toBeNull();
  const report = JSON.parse(await readFile(path!, "utf8"));
  expect(report).toEqual(buildDiagnosticReport(http));
  expect(JSON.stringify(report)).not.toContain(http.ownerId);
  expect((await cached(page))?.case.id).toBe(javascript.id);

  await historyRow(region, http.id).getByRole("button", { name: "Open investigation", exact: true }).click();
  await expect.poll(async () => (await cached(page))?.case.id).toBe(http.id);
  const reopened = await context.newPage();
  await reopened.goto(page.url());
  await expect.poll(async () => (await cached(reopened))?.case.id).toBe(http.id);
  expect((await cached(reopened))?.case).toEqual(http);
  await reopened.reload();
  const reopenedHistory = await history(reopened);
  await expect(historyRow(reopenedHistory, javascript.id)).toBeVisible();
  await historyRow(reopenedHistory, javascript.id).getByRole("button", { name: "Delete investigation", exact: true }).click();
  const deletion = reopened.getByRole("dialog", { name: "Delete saved investigation", exact: true });
  await expect(deletion).toBeVisible();
  await deletion.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(historyRow(reopenedHistory, javascript.id)).toBeVisible();
  await historyRow(reopenedHistory, javascript.id).getByRole("button", { name: "Delete investigation", exact: true }).click();
  await deletion.getByRole("button", { name: "Delete saved copy", exact: true }).click();
  await expect(historyRow(reopenedHistory, javascript.id)).toHaveCount(0);
  await reopened.reload();
  const afterDelete = await history(reopened);
  await expect(historyRow(afterDelete, javascript.id)).toHaveCount(0);
  await expect(historyRow(afterDelete, http.id)).toBeVisible();
  await reopened.close();
});

test("history navigation preserves dirty work until the user explicitly discards or saves it", async ({ page }) => {
  await enterWorkspace(page);
  const saved = await saveCurrent(page);
  await page.getByRole("button", { name: "JavaScript TypeError", exact: true }).click();
  const dirty = await cached(page);
  expect(dirty?.dirty).toBe(true);
  const region = await history(page);
  await historyRow(region, saved.id).getByRole("button", { name: "Open investigation", exact: true }).click();
  const guard = page.getByRole("dialog", { name: "Keep your current work?", exact: true });
  await expect(guard).toBeVisible();
  expect((await cached(page))?.case).toEqual(dirty?.case);
  await guard.getByRole("button", { name: "Keep working", exact: true }).click();
  expect((await cached(page))?.case).toEqual(dirty?.case);
  await historyRow(region, saved.id).getByRole("button", { name: "Open investigation", exact: true }).click();
  await guard.getByRole("button", { name: "Discard tab changes and continue", exact: true }).click();
  await expect.poll(async () => (await cached(page))?.case.id).toBe(saved.id);

  await page.getByRole("button", { name: "JavaScript TypeError", exact: true }).click();
  const secondDirty = (await cached(page))!.case;
  const currentHistory = await history(page);
  await historyRow(currentHistory, saved.id).getByRole("button", { name: "Open investigation", exact: true }).click();
  const saveAndContinue = guard.getByRole("button", { name: "Save current case and continue", exact: true });
  await expect(saveAndContinue).toBeDisabled();
  await guard.getByRole("checkbox").check();
  const savedResponse = page.waitForResponse(response => new URL(response.url()).pathname === "/api/cases" && response.request().method() === "POST");
  await saveAndContinue.click();
  const newlySaved = (await (await savedResponse).json() as { case: DiagnosticCase }).case;
  expect(newlySaved.id).not.toBe(secondDirty.id);
  await expect.poll(async () => (await cached(page))?.case.id).toBe(saved.id);
  await expect(historyRow(await history(page), newlySaved.id)).toBeVisible();
});

test("unconfirmed saves block history replacement and deletion without losing the pending candidate", async ({ page, consoleAudit }) => {
  await enterWorkspace(page);
  const saved = await saveCurrent(page);
  await page.getByRole("button", { name: "JavaScript TypeError", exact: true }).click();
  const working = (await cached(page))!.case;
  const region = await history(page);
  await expect(historyRow(region, saved.id)).toBeVisible();
  await region.getByRole("button", { name: "Return to workspace", exact: true }).click();
  consoleAudit.allowResourceFailure(page, `${new URL(page.url()).origin}/api/cases`, 500);
  await page.route("**/api/cases", async route => {
    if (route.request().method() !== "POST") { await route.continue(); return; }
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "UNAVAILABLE", message: "authored unavailable response" } }) });
  });
  await page.getByRole("checkbox", { name: retentionLabel, exact: true }).check();
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  await expect(page.getByText("Save not confirmed", { exact: true })).toBeVisible();
  const blockedHistory = await history(page);
  await expect(historyRow(blockedHistory, saved.id).getByRole("button", { name: "Open investigation", exact: true })).toBeDisabled();
  await expect(historyRow(blockedHistory, saved.id).getByRole("button", { name: "Delete investigation", exact: true })).toBeDisabled();
  const pending = await cached(page);
  expect(pending?.case).toEqual(working);
  expect(pending?.pendingSave?.id).toBeTruthy();
  await page.reload();
  await expect(page.getByText("Save not confirmed", { exact: true })).toBeVisible();
  const recovered = await cached(page);
  expect(recovered?.pendingSave).toEqual(pending?.pendingSave);
  expect(recovered?.case).toEqual(working);
});

test("unconfigured Google stays disabled and guest history performs no external identity requests", async ({ page, baseURL }) => {
  const external: string[] = [];
  const allowed = new URL(baseURL!).origin;
  page.on("request", request => { if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== allowed) external.push(request.url()); });
  await page.route("https://**/*", route => route.abort("blockedbyclient"));
  await enterWorkspace(page);
  await page.getByRole("button", { name: "Account", exact: true }).click();
  const account = page.getByRole("dialog", { name: "Account and local history", exact: true });
  await expect(account).toBeVisible();
  await expect(account.getByRole("button", { name: "Continue with Google", exact: true })).toBeDisabled();
  await expect(account).toContainText(/not configured|unavailable/i);
  expect(external).toEqual([]);
  await page.keyboard.press("Escape");
  await saveCurrent(page);
  await expect((await history(page)).getByRole("heading", { name: "Saved investigations", exact: true })).toBeVisible();
  expect(external).toEqual([]);
});

test("guest history loads the next bounded page without duplicate rows and resets pagination on search", async ({ page, context, baseURL }) => {
  await enterWorkspace(page);
  const origin = new URL(baseURL!).origin;
  const identity = async () => (await (await context.request.get(`${origin}/api/auth`)).json() as AuthStatus).principal;
  await expect.poll(async () => (await identity())?.kind).toBe("guest");
  const owner = (await identity())!.ownerId;
  for (let index = 0; index < 21; index++) {
    const value = createDemoCase(index === 20 ? "javascript" : "http", { caseId: `authored-history-page-${index}`, ownerId: owner, retention: "until-deleted" });
    const response = await context.request.post(`${origin}/api/cases`, { headers: { Origin: origin, "X-WhyScope-Expected-Owner": owner }, data: value });
    expect(response.status()).toBe(201);
  }
  const region = await history(page);
  const rows = region.getByRole("article", { name: /^Saved investigation / });
  await expect(rows).toHaveCount(20);
  await region.getByRole("button", { name: "Load more investigations", exact: true }).click();
  await expect(rows).toHaveCount(21);
  const names = await rows.evaluateAll(elements => elements.map(element => element.getAttribute("aria-label")));
  expect(new Set(names).size).toBe(21);
  await expect(region.getByRole("button", { name: "Load more investigations", exact: true })).toHaveCount(0);
  await region.getByLabel("Search saved investigations", { exact: true }).fill("TypeError");
  await search(region);
  await expect(rows).toHaveCount(1);
  await expect(historyRow(region, "authored-history-page-20")).toBeVisible();
});

test("390 px history and account controls remain readable and keyboard accessible", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await enterWorkspace(page);
  const saved = await saveCurrent(page);
  const openHistory = page.getByRole("button", { name: "Investigation history", exact: true });
  await openHistory.focus();
  await page.keyboard.press("Enter");
  const region = await history(page);
  const row = historyRow(region, saved.id);
  await expect(row).toBeVisible();
  const query = region.getByLabel("Search saved investigations", { exact: true });
  await query.focus();
  await page.keyboard.type(await row.getByRole("heading", { level: 2 }).innerText());
  await page.keyboard.press("Tab");
  await expect(region.getByRole("button", { name: "Search history", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(region.getByRole("button", { name: "Search history", exact: true })).toBeEnabled();
  await expect(row).toBeVisible();
  const filters = region.locator("summary").filter({ hasText: "Filter history" });
  await filters.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(region.getByLabel("History status", { exact: true })).toBeFocused();
  await expect(region.getByLabel("History provenance", { exact: true })).toBeVisible();
  await expect(region.getByLabel("History source", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const targets = await row.getByRole("button").evaluateAll(buttons => buttons.map(button => {
    const bounds = button.getBoundingClientRect();
    return { text: button.textContent, width: bounds.width, height: bounds.height, left: bounds.left, right: bounds.right };
  }));
  expect(targets).toHaveLength(3);
  for (const target of targets) {
    expect(target.height, `${target.text} touch target height`).toBeGreaterThanOrEqual(44);
    expect(target.width, `${target.text} touch target width`).toBeGreaterThanOrEqual(44);
    expect(target.left).toBeGreaterThanOrEqual(0);
    expect(target.right).toBeLessThanOrEqual(390);
  }
  await page.screenshot({ path: testInfo.outputPath("history-mobile-390.png"), fullPage: true });
  await testInfo.attach("history-mobile-390", { path: testInfo.outputPath("history-mobile-390.png"), contentType: "image/png" });

  const openAccount = page.getByRole("button", { name: "Account", exact: true });
  await openAccount.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Account and local history", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Continue with Google", exact: true })).toBeDisabled();
  const bounds = await dialog.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(844);
  expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await expect(dialog.getByRole("button", { name: "Close Account and local history", exact: true })).toBeFocused();
  // Native modal focus must remain inside the dialog, including reverse tab.
  for (const key of ["Tab", "Tab", "Shift+Tab"]) {
    await page.keyboard.press(key);
    expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
  }
  await page.screenshot({ path: testInfo.outputPath("account-mobile-390.png") });
  await testInfo.attach("account-mobile-390", { path: testInfo.outputPath("account-mobile-390.png"), contentType: "image/png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(openAccount).toBeFocused();
  expect((await cached(page))?.case).toEqual(saved);
  await expect(row).toBeVisible();
});

test.describe("account isolation through a constructor-injected verifier", () => {
  let vite: ViteDevServer;
  let directory: string;
  let origin: string;
  const auth: AuthRuntimeOptions = {
    googleClientId: "authored-account-browser-test.apps.googleusercontent.com",
    verifyCredential: async (credential, nonce) => {
      const input: unknown = JSON.parse(credential);
      if (!input || typeof input !== "object" || !("subject" in input) || !("nonce" in input)
        || !["authored-account-a", "authored-account-b"].includes(String(input.subject)) || input.nonce !== nonce) throw new Error("Authored verifier rejected credential");
      return { subject: String(input.subject), displayName: input.subject === "authored-account-a" ? "Authored account A" : "Authored account B" };
    },
  };
  test.beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "whyscope-account-browser-"));
    vite = await createServer({ configFile: false, root: fileURLToPath(new URL("../../apps/web/", import.meta.url)),
      plugins: [localApiPlugin({ auth, dataDirectory: directory })],
      server: { host: "127.0.0.1", port: 0, strictPort: true, cors: false },
      preview: { host: "127.0.0.1", strictPort: true, cors: false }, logLevel: "error" });
    await vite.listen();
    const address = vite.httpServer!.address();
    if (!address || typeof address === "string") throw new Error("The authored account test needs its actual loopback listener");
    origin = `http://127.0.0.1:${address.port}`;
  });
  test.afterAll(async () => {
    await vite?.close();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  async function status(context: BrowserContext): Promise<AuthStatus> {
    const response = await context.request.get(`${origin}/api/auth`);
    expect(response.status()).toBe(200);
    return response.json() as Promise<AuthStatus>;
  }
  async function signIn(context: BrowserContext, subject: "authored-account-a" | "authored-account-b"): Promise<AuthStatus> {
    await expect.poll(async () => (await status(context)).principal?.ownerId ?? null).not.toBeNull();
    const before = await status(context);
    expect(before.principal).not.toBeNull();
    const headers = { Origin: origin, "X-WhyScope-Expected-Owner": before.principal!.ownerId };
    const challengeResponse = await context.request.post(`${origin}/api/auth/google/challenge`, { headers, data: {} });
    expect(challengeResponse.status()).toBe(200);
    const challenge = await challengeResponse.json() as { nonce: string };
    const response = await context.request.post(`${origin}/api/auth/google`, {
      headers, data: { credential: JSON.stringify({ subject, nonce: challenge.nonce }), nonce: challenge.nonce },
    });
    expect(response.status()).toBe(200);
    return response.json() as Promise<AuthStatus>;
  }

  test("account identity cannot read another account's saved case or history", async ({ page, context, browser, consoleAudit }) => {
    await enterWorkspace(page, origin);
    const accountA = await signIn(context, "authored-account-a");
    await page.reload();
    await enterWorkspace(page, origin);
    await authoredPrivateCase(page, "AUTHORED ACCOUNT A ISOLATION MARKER");
    const saved = await saveCurrent(page);
    expect(saved.ownerId).toBe(accountA.principal!.ownerId);
    await expect(historyRow(await history(page), saved.id)).toBeVisible();

    const other = await browser.newContext();
    consoleAudit.watchContext(other);
    try {
      const otherPage = await other.newPage();
      await enterWorkspace(otherPage, origin);
      const accountB = await signIn(other, "authored-account-b");
      await otherPage.reload();
      const ownHistory = await history(otherPage);
      await expect(historyRow(ownHistory, saved.id)).toHaveCount(0);
      const denied = await other.request.get(`${origin}/api/cases/${saved.id}`, { headers: { "X-WhyScope-Expected-Owner": accountB.principal!.ownerId } });
      expect(denied.status()).toBe(404);
      expect(await denied.text()).not.toContain(saved.evidence[0]!.content);
      const report = await other.request.get(`${origin}/api/cases/${saved.id}/report`, { headers: { "X-WhyScope-Expected-Owner": accountB.principal!.ownerId } });
      expect(report.status()).toBe(404);
      const rejectedOpen = otherPage.waitForResponse(response => new URL(response.url()).pathname === `/api/cases/${saved.id}` && response.request().method() === "GET");
      consoleAudit.allowResourceFailure(otherPage, `${origin}/api/cases/${saved.id}`, 404);
      await otherPage.goto(`${origin}/#case=${saved.id}`);
      expect((await rejectedOpen).status()).toBe(404);
      await expect.poll(async () => (await cached(otherPage))?.case.id ?? null).not.toBe(saved.id);
      await expect(historyRow(await history(otherPage), saved.id)).toHaveCount(0);
    } finally { await other.close(); }
  });

  for (const operation of ["export", "delete"] as const) {
    test(`history ${operation} receiving a real 401 removes the previous account's content`, async ({ page, context, consoleAudit }) => {
      await enterWorkspace(page, origin);
      const account = await signIn(context, "authored-account-a");
      await page.reload();
      await enterWorkspace(page, origin);
      const marker = `AUTHORED ACCOUNT A ${operation.toUpperCase()} EXPIRED SESSION MARKER`;
      await authoredPrivateCase(page, marker);
      const saved = await saveCurrent(page);
      const row = historyRow(await history(page), saved.id);
      await expect(row).toBeVisible();
      const downloads: string[] = [];
      page.on("download", download => downloads.push(download.suggestedFilename()));
      if (operation === "delete") {
        await row.getByRole("button", { name: "Delete investigation", exact: true }).click();
        await expect(page.getByRole("dialog", { name: "Delete saved investigation", exact: true })).toBeVisible();
      }

      const url = `${origin}/api/cases/${saved.id}${operation === "export" ? "/report" : ""}`;
      const method = operation === "export" ? "GET" : "DELETE";
      consoleAudit.allowResourceFailure(page, url, 401);
      let release!: () => void;
      let observed!: (status: number) => void;
      const held = new Promise<void>(resolve => { release = resolve; });
      const serverResponse = new Promise<number>(resolve => { observed = resolve; });
      await page.route(url, async route => {
        if (route.request().method() !== method) { await route.continue(); return; }
        const response = await route.fetch();
        observed(response.status());
        await held;
        await route.fulfill({ response });
      });
      try {
        // Remove real HttpOnly session cookies after the account history loads.
        // The API itself returns 401; only its delivery timing is controlled.
        await context.clearCookies();
        expect((await status(context)).principal).toBeNull();
        const rejected = page.waitForResponse(response => response.url() === url && response.request().method() === method);
        if (operation === "export") await row.getByRole("button", { name: "Export report", exact: true }).click();
        else await page.getByRole("dialog", { name: "Delete saved investigation", exact: true }).getByRole("button", { name: "Delete saved copy", exact: true }).click();
        expect(await serverResponse).toBe(401);
        expect((await cached(page))?.case.ownerId).toBe(account.principal!.ownerId);
        release();
        const response = await rejected;
        expect(response.status()).toBe(401);
        expect(await response.json()).toMatchObject({ error: { code: "SESSION_REQUIRED" } });

        await expect.poll(async () => (await cached(page))?.case.ownerId ?? null).not.toBe(account.principal!.ownerId);
        await expect(row).toHaveCount(0);
        await expect(page.getByRole("dialog", { name: "Delete saved investigation", exact: true })).toHaveCount(0);
        await expect(page.locator("body")).not.toContainText(marker);
        expect(await page.locator("textarea").evaluateAll(elements => elements.map(element => (element as HTMLTextAreaElement).value).join("\n"))).not.toContain(marker);
        expect(page.url()).not.toContain(saved.id);
        expect(downloads).toEqual([]);
        await page.reload();
        await expect(page.getByRole("button", { name: "Try a sample investigation", exact: true })).toBeVisible();
        await expect(page.locator("body")).not.toContainText(marker);
        expect((await cached(page))?.case.ownerId).not.toBe(account.principal!.ownerId);
        expect(downloads).toEqual([]);

        // A rejected operation must not delete the retained record. Explicitly
        // authenticate again before checking it through the real owner boundary.
        const restored = await signIn(context, "authored-account-a");
        const retained = await context.request.get(`${origin}/api/cases/${saved.id}`, {
          headers: { "X-WhyScope-Expected-Owner": restored.principal!.ownerId },
        });
        expect(retained.status()).toBe(200);
        expect((await retained.json() as { case: DiagnosticCase }).case).toEqual(saved);
      } finally { release(); await page.unroute(url); }
    });
  }

  test("opening saved history after the account session expires clears the old URL, history and draft", async ({ page, context }) => {
    await enterWorkspace(page, origin);
    const account = await signIn(context, "authored-account-a");
    await page.reload();
    await enterWorkspace(page, origin);
    const marker = "AUTHORED ACCOUNT A EXPIRED HISTORY OPEN MARKER";
    await authoredPrivateCase(page, marker);
    const saved = await saveCurrent(page);
    const row = historyRow(await history(page), saved.id);
    await expect(row).toBeVisible();
    expect(page.url()).toContain(saved.id);
    await context.clearCookies();
    expect((await status(context)).principal).toBeNull();
    const expired = page.waitForResponse(response => response.url() === `${origin}/api/session`
      && response.request().method() === "GET" && response.status() === 401);
    await row.getByRole("button", { name: "Open investigation", exact: true }).click();
    expect((await expired).status()).toBe(401);
    await expect(page).toHaveURL(`${origin}/`);
    await expect.poll(async () => (await cached(page))?.case.ownerId ?? null).not.toBe(account.principal!.ownerId);
    await expect(row).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(marker);
    expect(await page.locator("textarea").evaluateAll(elements => elements.map(element => (element as HTMLTextAreaElement).value).join("\n"))).not.toContain(marker);
    await page.getByRole("button", { name: "Account", exact: true }).click();
    const identity = page.getByRole("dialog", { name: "Account and local history", exact: true });
    await expect(identity.getByRole("button", { name: "Sign out of WhyScope", exact: true })).toHaveCount(0);
    await expect(identity).not.toContainText("Authored account A");
    await page.keyboard.press("Escape");

    const restored = await signIn(context, "authored-account-a");
    const retained = await context.request.get(`${origin}/api/cases/${saved.id}`, {
      headers: { "X-WhyScope-Expected-Owner": restored.principal!.ownerId },
    });
    expect(retained.status()).toBe(200);
    expect((await retained.json() as { case: DiagnosticCase }).case).toEqual(saved);
  });

  test("cross-tab account changes remove the previous account's working cache and history", async ({ page, context }) => {
    await enterWorkspace(page, origin);
    const accountA = await signIn(context, "authored-account-a");
    await page.reload();
    await enterWorkspace(page, origin);
    const marker = "AUTHORED ACCOUNT A CROSS TAB MARKER";
    await authoredPrivateCase(page, marker);
    const saved = await saveCurrent(page);
    const second = await context.newPage();
    try {
      await second.goto(page.url());
      await expect.poll(async () => (await cached(second))?.case.id).toBe(saved.id);
      await history(second);
      const accountB = await signIn(context, "authored-account-b");
      expect(accountB.principal!.ownerId).not.toBe(accountA.principal!.ownerId);
      // A normal browser-focus event must recheck the shared HttpOnly session;
      // no test-only application hook or production fake-login flag is used.
      await second.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect.poll(async () => (await cached(second))?.case.ownerId ?? null).not.toBe(accountA.principal!.ownerId);
      await expect(historyRow(await history(second), saved.id)).toHaveCount(0);
      await second.reload();
      await expect.poll(async () => (await cached(second))?.case.ownerId ?? null).not.toBe(accountA.principal!.ownerId);
      await expect(second.locator("body")).not.toContainText(marker);
    } finally { await second.close(); }
  });

  test("guest migration requires explicit selection and consent, creates account copies and retains guest originals", async ({ page, context }) => {
    await enterWorkspace(page, origin);
    const guest = await saveCurrent(page);
    const account = await signIn(context, "authored-account-a");
    await page.reload();
    await expect(historyRow(await history(page), guest.id)).toHaveCount(0);
    await page.getByRole("button", { name: "Account", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Account and local history", exact: true });
    await dialog.getByRole("button", { name: "Review guest investigations", exact: true }).click();
    const choice = dialog.getByRole("checkbox", { name: `Copy guest investigation ${guest.id}`, exact: true });
    await expect(choice).not.toBeChecked();
    const submit = dialog.getByRole("button", { name: "Copy selected guest investigations", exact: true });
    await expect(submit).toBeDisabled();
    // Merely reviewing metadata, or closing the dialog, must not copy history.
    await page.keyboard.press("Escape");
    const before = await context.request.post(`${origin}/api/history/search`, {
      headers: { Origin: origin, "X-WhyScope-Expected-Owner": account.principal!.ownerId },
      data: { query: "", status: null, epistemicState: null, sourceKind: null, cursor: null, limit: 50 },
    });
    expect((await before.json() as { items: { id: string }[] }).items.some(item => item.id === guest.id)).toBe(false);
    await page.getByRole("button", { name: "Account", exact: true }).click();
    await dialog.getByRole("button", { name: "Review guest investigations", exact: true }).click();
    await choice.check();
    await expect(submit).toBeDisabled();
    await dialog.getByRole("checkbox", { name: "Keep my guest originals and copy the selected investigations to this account.", exact: true }).check();
    const migrated = page.waitForResponse(response => new URL(response.url()).pathname === "/api/history/migrate" && response.request().method() === "POST");
    await submit.click();
    const response = await migrated;
    expect(response.status()).toBe(200);
    const result = await response.json() as { copied: { sourceId: string; id: string }[]; failed: unknown[] };
    expect(result.failed).toEqual([]);
    expect(result.copied).toHaveLength(1);
    expect(result.copied[0]!.sourceId).toBe(guest.id);
    expect(result.copied[0]!.id).not.toBe(guest.id);
    const copied = await context.request.get(`${origin}/api/cases/${result.copied[0]!.id}`, { headers: { "X-WhyScope-Expected-Owner": account.principal!.ownerId } });
    expect(copied.status()).toBe(200);
    const copy = (await copied.json() as { case: DiagnosticCase }).case;
    expect(copy.ownerId).toBe(account.principal!.ownerId);
    expect(copy.evidence.map(item => ({ id: item.id, content: item.content, provenance: item.epistemicState }))).toEqual(guest.evidence.map(item => ({ id: item.id, content: item.content, provenance: item.epistemicState })));
    // Logout here is the real scoped API boundary; the separate test below
    // exercises the user-facing logout and its cross-tab invalidation.
    const loggedOut = await context.request.post(`${origin}/api/auth/logout`, { headers: { Origin: origin, "X-WhyScope-Expected-Owner": account.principal!.ownerId }, data: {} });
    expect(loggedOut.status()).toBe(204);
    const guestStatus = await status(context);
    expect(guestStatus.principal?.kind).toBe("guest");
    const original = await context.request.get(`${origin}/api/cases/${guest.id}`, { headers: { "X-WhyScope-Expected-Owner": guestStatus.principal!.ownerId } });
    expect(original.status()).toBe(200);
    expect((await original.json() as { case: DiagnosticCase }).case).toEqual(guest);
  });

  test("UI logout clears another tab and a late account response cannot restore the signed-out case", async ({ page, context }) => {
    await enterWorkspace(page, origin);
    const account = await signIn(context, "authored-account-a");
    await page.reload();
    await enterWorkspace(page, origin);
    const marker = "AUTHORED ACCOUNT A LATE RESPONSE MARKER";
    await authoredPrivateCase(page, marker);
    const saved = await saveCurrent(page);
    const second = await context.newPage();
    let release!: () => void;
    let observed!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const intercepted = new Promise<void>(resolve => { observed = resolve; });
    await second.route(`${origin}/api/cases/${saved.id}`, async route => {
      const response = await route.fetch();
      observed();
      await held;
      await route.fulfill({ response });
    });
    try {
      await second.goto(page.url());
      await intercepted;
      await page.getByRole("button", { name: "Account", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Account and local history", exact: true });
      await dialog.getByRole("button", { name: "Sign out of WhyScope", exact: true }).click();
      await expect.poll(async () => (await status(context)).principal?.kind).toBe("guest");
      release();
      await second.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect.poll(async () => (await cached(second))?.case.ownerId ?? null).not.toBe(account.principal!.ownerId);
      await expect(second).toHaveURL(`${origin}/`);
      const remaining = await history(second);
      await expect(historyRow(remaining, saved.id)).toHaveCount(0);
      await expect(second.locator("body")).not.toContainText(marker);
      await expect.poll(async () => (await cached(page))?.case.ownerId ?? null).not.toBe(account.principal!.ownerId);
      const staleReads: string[] = [];
      second.on("request", request => {
        if (request.method() === "GET" && request.url() === `${origin}/api/cases/${saved.id}`) staleReads.push(request.url());
      });
      await second.reload();
      await expect(second.getByRole("button", { name: "Try a sample investigation", exact: true })).toBeVisible();
      await expect(second.locator("body")).not.toContainText(marker);
      expect(staleReads).toEqual([]);
    } finally { release(); await second.close(); }
  });

  test("a newer guest revalidation still clears the account URL after an older identity change is superseded", async ({ page, context }) => {
    await enterWorkspace(page, origin);
    const account = await signIn(context, "authored-account-a");
    await page.reload();
    await enterWorkspace(page, origin);
    const marker = "AUTHORED ACCOUNT A OVERLAPPING IDENTITY MARKER";
    await authoredPrivateCase(page, marker);
    const saved = await saveCurrent(page);
    const second = await context.newPage();
    let release!: () => void;
    let observed!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const olderGuestRead = new Promise<void>(resolve => { observed = resolve; });
    let firstGuestProofPassed = false;
    let holdOlderReads = true;
    try {
      await second.goto(page.url());
      await expect(second.locator("#active-case")).toBeVisible();
      await expect.poll(async () => (await cached(second))?.case.id).toBe(saved.id);
      await second.getByRole("button", { name: "Add an error", exact: true }).click();
      await expect(second.getByRole("textbox", { name: "Your error or log", exact: true })).toHaveValue(new RegExp(marker));
      await second.route(`${origin}/api/auth`, async route => {
        const response = await route.fetch();
        const identity = await response.json() as AuthStatus;
        if (identity.principal?.kind === "guest") {
          if (!firstGuestProofPassed) firstGuestProofPassed = true;
          else if (holdOlderReads) {
            // authenticate has already observed the new guest and invalidated
            // its account state; hold App's subsequent identity confirmation.
            observed();
            await held;
          }
        }
        await route.fulfill({ response });
      });

      await page.getByRole("button", { name: "Account", exact: true }).click();
      await page.getByRole("dialog", { name: "Account and local history", exact: true }).getByRole("button", { name: "Sign out of WhyScope", exact: true }).click();
      await olderGuestRead;
      expect((await status(context)).principal?.kind).toBe("guest");
      await expect(second.getByRole("button", { name: "Investigation history", exact: true })).toBeDisabled();
      // The newer refresh starts after the session's principal is already
      // guest, so comparing just this call's before/after owner misses logout.
      holdOlderReads = false;
      await second.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect(second.getByRole("button", { name: "Investigation history", exact: true })).toBeEnabled();
      await expect(second).toHaveURL(`${origin}/`);
      await expect.poll(async () => (await cached(second))?.case.ownerId ?? null).not.toBe(account.principal!.ownerId);
      await expect(second.locator("body")).not.toContainText(marker);
      expect(await second.locator("textarea").evaluateAll(elements => elements.map(element => (element as HTMLTextAreaElement).value).join("\n"))).not.toContain(marker);
      release();
      await expect(historyRow(await history(second), saved.id)).toHaveCount(0);
      await expect(second).toHaveURL(`${origin}/`);
      const staleReads: string[] = [];
      second.on("request", request => {
        if (request.method() === "GET" && request.url() === `${origin}/api/cases/${saved.id}`) staleReads.push(request.url());
      });
      await second.reload();
      await expect(second.getByRole("button", { name: "Try a sample investigation", exact: true })).toBeVisible();
      await expect(second.locator("body")).not.toContainText(marker);
      expect(staleReads).toEqual([]);
    } finally { release(); await second.close(); }
  });
});
