import { expect, type Page } from "@playwright/test";

/** Legacy workflows explicitly select the controlled HTTP capture, independent of the homepage sample. */
export async function openWorkspace(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const sample = page.getByRole("button", { name: "Try a sample investigation", exact: true });
  const fresh = await sample.isVisible();
  if (fresh) await sample.click();
  await expect(page.locator("#active-case")).toBeVisible();
  if (fresh) {
    const examples = page.getByRole("button", { name: "Choose an example", exact: true });
    if (await examples.isVisible()) await examples.click();
    await page.getByRole("button", { name: "API HTTP 500", exact: true }).click();
    // Fixture selection deliberately scrolls to its heading on mobile. These
    // entry-layout checks start at the top; restored cases remain untouched.
    await page.evaluate(() => window.scrollTo(0, 0));
  }
}
