import { expect, test } from "@playwright/test";

import { urlFor } from "./tenants";

/** P5-05: the dev-only brand switcher. */
test("switches tenant on the same path and switches mode", async ({ page }) => {
  await page.goto(urlFor("acme", "/payments"));
  // The button works once React has hydrated; a cold dev server compiles the page first.
  await page.waitForLoadState("networkidle");
  const toggle = page.getByRole("button", { name: "BrandKit" });
  await toggle.click();
  const panel = page.getByRole("region", { name: "BrandKit devtools" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("link", { name: /Acme Finance/ })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await panel.getByRole("button", { name: "dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-bk-mode", "dark");

  await panel.getByRole("link", { name: /بنك أوربت/ }).click();
  await expect(page).toHaveURL(urlFor("orbit", "/payments"));
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: "BrandKit" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "BrandKit devtools" })).toHaveCount(0);
});
