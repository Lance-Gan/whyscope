import { expect, type Page } from "@playwright/test";

/** Legacy workflow tests explicitly enter the sample; fresh-entry tests do not use this helper. */
export async function openWorkspace(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const sample = page.getByRole("button", { name: "Try a sample investigation", exact: true });
  if (await sample.isVisible()) await sample.click();
  await expect(page.locator("#active-case")).toBeVisible();
}
