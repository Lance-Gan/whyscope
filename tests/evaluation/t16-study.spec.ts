import { expect, test, type Page } from "@playwright/test";

// These are instrument checks in disposable browser contexts, NEVER participant
// observations. Placeholder answers and accelerated clocks must not be scored.
const ANSWER = "AUTOMATED INSTRUMENTATION CHECK — NOT HUMAN EVIDENCE";
const readStudy = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("whyscope.t16.study.p01.v1") ?? "null"));
async function prepareStudy(page: Page, advanced = false) {
  await page.goto("/");
  await page.getByRole("button", { name: "Use my own error", exact: true }).click();
  await page.getByText("Local Node telemetry", { exact: true }).click();
  await page.getByRole("button", { name: "Run local telemetry capture", exact: true }).click();
  await page.getByRole("checkbox", { name: "I reviewed these local records and want to start a new case.", exact: true }).check();
  await page.getByRole("button", { name: "Investigate reviewed telemetry", exact: true }).click();
  if (advanced) await page.getByRole("button", { name: "Open Advanced", exact: true }).click();
  await page.locator(".t16-study-panel > summary").click();
  await page.getByLabel("Your familiarity with diagnostics", { exact: true }).selectOption("some");
  await page.getByLabel("Input method for both conditions", { exact: true }).selectOption("pointer-and-keyboard");
  await page.getByRole("button", { name: "Explore 2D · untimed", exact: true }).click();
  await expect(page.getByRole("group", { name: "Evidence graph", exact: true })).toHaveAttribute("data-graph-nodes", "6");
  await page.getByRole("button", { name: "Explore layered · untimed", exact: true }).click();
  await expect(page.getByRole("group", { name: "Layered evidence graph", exact: true })).toHaveAttribute("data-graph-nodes", "6");
  await page.getByRole("checkbox", { name: /I gave both layouts equal untimed/ }).click();
  await expect(page.getByRole("button", { name: "Prepare task · untimed", exact: true })).toBeVisible();
}
async function startTask(page: Page) {
  await page.getByRole("button", { name: "Prepare task · untimed", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start timed task", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Start timed task", exact: true }).click();
  await expect(page.getByLabel("Your answer and evidence references (English or 中文)", { exact: true })).toBeVisible();
}

test("INSTRUMENT ONLY: eight timed submissions preserve fixed material, actual actions and explicit condition feedback", async ({ page }) => {
  await prepareStudy(page);
  const before = await page.evaluate(() => sessionStorage.getItem("whyscope.case-session.v1"));
  for (let index = 0; index < 8; index++) {
    await startTask(page);
    const expectedCondition = index < 4 ? "graph" : "layered";
    expect((await readStudy(page)).active.condition).toBe(expectedCondition);
    await page.getByRole("button", { name: "Select event: whyscope-demo-worker · log", exact: true }).click();
    if (index % 4 === 3) {
      await page.getByRole("button", { name: expectedCondition === "graph" ? "2.5D layers" : "Graph and timeline", exact: true }).click();
      await page.getByRole("button", { name: expectedCondition === "graph" ? "Graph and timeline" : "2.5D layers", exact: true }).click();
      await page.getByRole("button", { name: "Evidence list", exact: true }).click();
    }
    await page.getByLabel("Your answer and evidence references (English or 中文)", { exact: true }).fill(ANSWER);
    await page.getByRole("button", { name: "Submit answer and stop timer", exact: true }).click();
    const record = (await readStudy(page)).trials[index];
    expect(record.status).toBe("submitted");
    expect(record.durationMs).toBeGreaterThan(0);
    expect(record.durationMs).toBeLessThan(120_000);
    expect(record.interruptions).toEqual([]);
    expect(record.history.some((event: { event: string }) => event.event.startsWith("timeline-activation:"))).toBe(true);
    if (index % 4 === 3) {
      await page.getByLabel("How clear was the connection between evidence, service grouping and the next action?", { exact: true }).selectOption("3");
      await page.getByLabel("Optional explanation", { exact: true }).fill(ANSWER);
      expect((await readStudy(page)).clarity[expectedCondition]).toBeNull();
      await page.getByRole("button", { name: "Submit condition feedback", exact: true }).click();
    }
  }
  await page.getByLabel("Which layout helped you, if either?", { exact: true }).selectOption("no-preference");
  await page.getByRole("button", { name: "Copy study results", exact: true }).click();
  const exported = JSON.parse(await page.getByLabel("Local study JSON · no raw captures", { exact: true }).inputValue());
  expect(exported.collectionOnly).toBe(true);
  expect(exported.humanSampleSize).toBeUndefined();
  expect(exported.material.caseSha256).toMatch(/^[a-f0-9]{64}$/);
  expect(exported.material.evidence).toHaveLength(5);
  expect(exported.material.relations).toHaveLength(4);
  expect(exported.trials).toHaveLength(8);
  expect(JSON.stringify(exported)).not.toContain('"content":');
  expect(await page.evaluate(() => sessionStorage.getItem("whyscope.case-session.v1"))).toBe(before);
});

test("INSTRUMENT ONLY: accelerated timeout stays incomplete and reload cannot invent elapsed time", async ({ page }) => {
  await prepareStudy(page);
  await page.clock.install();
  await startTask(page);
  await page.clock.fastForward(121_000);
  const expired = (await readStudy(page)).trials[0];
  expect(expired.status).toBe("timeout");
  expect(expired.durationMs).toBeGreaterThanOrEqual(120_000);
  expect(expired.answer).toBe("");
  await startTask(page);
  await page.getByLabel("Your answer and evidence references (English or 中文)", { exact: true }).fill(ANSWER);
  await page.reload();
  await expect(page.locator(".t16-study-panel")).toBeAttached();
  const recovered = (await readStudy(page)).trials[1];
  expect(recovered.status).toBe("interrupted");
  expect(recovered.interruptions.length).toBeGreaterThan(0);
  expect((await readStudy(page)).active).toBeNull();
  expect(recovered.answer).toBe(ANSWER);
});

test("INSTRUMENT ONLY: leaving retained Evidence interrupts the timed task", async ({ page }) => {
  await prepareStudy(page, true);
  await startTask(page);
  await page.getByRole("tab", { name: "Checks", exact: true }).click();
  await expect.poll(async () => (await readStudy(page)).active).toBeNull();
  const trial = (await readStudy(page)).trials[0];
  expect(trial.status).toBe("interrupted");
  expect(trial.interruptions).toContain("evidence-workspace-hidden");
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  await expect(page.locator(".t16-study-panel")).toBeVisible();
  expect((await readStudy(page)).active).toBeNull();
});

test("INSTRUMENT ONLY: same-ID material mutation blocks subsequent trials", async ({ page }) => {
  await prepareStudy(page);
  await startTask(page);
  await page.getByRole("button", { name: "Stop task · incomplete", exact: true }).click();
  const material = (await readStudy(page)).material;
  await page.evaluate(() => {
    const record = JSON.parse(sessionStorage.getItem("whyscope.case-session.v1")!);
    record.case.updatedAt = new Date(Date.parse(record.case.updatedAt) + 1).toISOString();
    sessionStorage.setItem("whyscope.case-session.v1", JSON.stringify(record));
  });
  await page.reload();
  await page.locator(".t16-study-panel > summary").click();
  await page.getByRole("button", { name: "Prepare task · untimed", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("fixed study snapshot could not be confirmed");
  await expect(page.getByRole("button", { name: "Start timed task", exact: true })).toBeDisabled();
  expect((await readStudy(page)).material).toEqual(material);
});
