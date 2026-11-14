import { expect, test } from "@playwright/test";
import { createDemoCase } from "../../packages/diagnostic-core/src/index.ts";

const fixture = createDemoCase("http", { caseId: "case-invalid-handoff", ownerId: "local-invalid-handoff", retention: "session" });
for (const suffix of ["&view=advanced", "&case=case-unrelated"]) {
  test(`invalid mixed extension link cannot navigate or mutate an existing case: ${suffix}`, async ({ page }) => {
    await page.addInitScript(value => sessionStorage.setItem("whyscope.case-session.v1", JSON.stringify({ version: 1, case: value, persistence: "tab", revision: null, dirty: true, pendingSave: null })), fixture);
    const caseRequests: string[] = [];
    page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/cases")) caseRequests.push(request.url()); });
    await page.goto(`/#extension=${"a".repeat(32)}&capture=12345678-1234-1234-1234-123456789abc${suffix}`);
    await expect(page.getByRole("heading", { name: "Review your browser capture", exact: true })).toBeVisible();
    await expect(page.getByRole("alert")).toContainText("This capture link is invalid");
    const current = await page.evaluate(() => (JSON.parse(sessionStorage.getItem("whyscope.case-session.v1")!) as { case: unknown }).case);
    expect(current).toEqual(fixture);
    expect(caseRequests).toEqual([]);
    await page.getByRole("button", { name: "Cancel browser import", exact: true }).click();
    expect(new URL(page.url()).hash).toBe("");
    await page.getByRole("button", { name: "Return to current case", exact: true }).click();
    await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
    expect(await page.evaluate(() => (JSON.parse(sessionStorage.getItem("whyscope.case-session.v1")!) as { case: unknown }).case)).toEqual(fixture);
  });
}

test("an unavailable extension fails closed without creating or sending a case", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", request => { if (request.method() !== "GET" && new URL(request.url()).pathname.startsWith("/api/cases")) writes.push(request.url()); });
  await page.goto(`/#extension=${"a".repeat(32)}&capture=12345678-1234-1234-1234-123456789abc`);
  await page.getByRole("button", { name: "Load reviewed browser capture", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("The capture is unavailable");
  expect(await page.evaluate(() => sessionStorage.getItem("whyscope.case-session.v1"))).toBeNull();
  expect(new URL(page.url()).hash).toBe("");
  expect(writes).toEqual([]);
  await expect(page.getByRole("button", { name: "Start browser investigation", exact: true })).toHaveCount(0);
});
