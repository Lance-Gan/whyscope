import { expect, type Page } from "@playwright/test";

/** Explicit user review is required before an imported capture replaces the case. */
export async function confirmReviewedImport(page: Page) {
  const review = page.getByRole("dialog", { name: "Review imported capture", exact: true });
  await expect(review).toBeVisible();
  await review.getByRole("checkbox", { name: "I reviewed the redacted capture.", exact: true }).check();
  await review.getByRole("button", { name: "Use reviewed capture", exact: true }).click();
  await expect(review).toBeHidden();
}
