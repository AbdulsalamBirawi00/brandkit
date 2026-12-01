/**
 * P4-15: pages hydrate with no warnings, and the mode script fixes "system" before paint.
 */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { TENANTS, urlFor } from "./tenants";

/** Collects console errors/warnings and uncaught errors, ignoring Next's dev chatter. */
function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  return problems;
}

for (const tenant of TENANTS) {
  for (const path of ["/", "/login", "/cards"]) {
    test(`${tenant.host}${path}: hydrates with no warnings`, async ({ page }) => {
      const problems = watchConsole(page);
      await page.goto(urlFor(tenant.host, path));
      await page.waitForLoadState("networkidle");
      // Interactive once hydrated: the mode buttons are wired up.
      await expect(page.getByRole("group", { name: "Color mode" })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-bk-brand", tenant.brand);
      expect(problems).toEqual([]);
    });
  }
}

test("dark cookie: dark from the first paint and after hydration", async ({ page, context }) => {
  await context.addCookies([{ name: "bk-mode", value: "dark", url: urlFor("acme") }]);
  const problems = watchConsole(page);
  // Record the mode as soon as <body> exists, before React runs.
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      (window as unknown as { firstMode: string | null }).firstMode =
        document.documentElement.getAttribute("data-bk-mode");
    });
  });
  await page.goto(urlFor("acme"));
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => (window as unknown as { firstMode: string }).firstMode)).toBe(
    "dark",
  );
  await expect(page.locator("html")).toHaveAttribute("data-bk-mode", "dark");
  await expect(page.getByRole("button", { name: "dark" })).toHaveAttribute("aria-pressed", "true");
  expect(problems).toEqual([]);
});

test("system preference follows the OS with no hydration warning", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "dark" });
  await context.addCookies([{ name: "bk-mode", value: "system", url: urlFor("acme") }]);
  const page = await context.newPage();
  const problems = watchConsole(page);
  await page.goto(urlFor("acme"));
  await page.waitForLoadState("networkidle");
  await expect(page.locator("html")).toHaveAttribute("data-bk-mode", "dark");
  await expect(page.locator("dd", { hasText: /^dark$/ })).toHaveCount(1);
  // The browser picks the dark logo itself (<picture> with prefers-color-scheme).
  const logo = page.locator("header img").first();
  await expect
    .poll(() => logo.evaluate((img: HTMLImageElement) => img.currentSrc))
    .toContain("logo-dark.svg");
  await expect(page.getByRole("button", { name: "system" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(problems).toEqual([]);
  await context.close();
});

test("switching mode updates the page and the cookie, and survives a reload", async ({ page }) => {
  await page.goto(urlFor("orbit"));
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-bk-mode", "dark");
  const cookies = await page.context().cookies(urlFor("orbit"));
  expect(cookies.find((cookie) => cookie.name === "bk-mode")?.value).toBe("dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-bk-mode", "dark");
});
