/**
 * P5-13 for the flagship: axe-core (WCAG 2.1 A/AA rules) on every tenant, page and color mode,
 * plus the open devtools panel. The flagship allows no violation of any impact.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { TENANTS, urlFor } from "./tenants";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function violationsOn(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  return violations.map(
    (violation) =>
      `[${violation.impact}] ${violation.id}: ${violation.help} — ${violation.nodes
        .map((node) => node.target.join(" "))
        .join(", ")}`,
  );
}

for (const tenant of TENANTS) {
  for (const mode of ["light", "dark"] as const) {
    const paths = ["/", "/login", "/settings", ...tenant.modules.map((module) => `/${module}`)];
    for (const path of paths) {
      test(`${tenant.host}${path} (${mode}): no axe violations`, async ({ page, context }) => {
        await context.addCookies([{ name: "bk-mode", value: mode, url: urlFor(tenant.host) }]);
        await page.goto(urlFor(tenant.host, path));
        await page.waitForLoadState("networkidle");
        expect(await violationsOn(page)).toEqual([]);
      });
    }
  }
}

for (const mode of ["light", "dark"] as const) {
  test(`devtools panel (${mode}): no axe violations`, async ({ page, context }) => {
    await context.addCookies([{ name: "bk-mode", value: mode, url: urlFor("orbit") }]);
    await page.goto(urlFor("orbit"));
    await page.getByRole("button", { name: "BrandKit" }).click();
    await expect(page.getByRole("region", { name: "BrandKit devtools" })).toBeVisible();
    expect(await violationsOn(page)).toEqual([]);
  });
}
