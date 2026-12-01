import { expect, test } from "@playwright/test";

import { MODULES, TENANTS, urlFor } from "./tenants";

/** P5-04 and P5-06: one codebase, three tenants that differ only by config. */
for (const tenant of TENANTS) {
  test.describe(tenant.host, () => {
    test("server HTML carries the tenant's language, direction, mode and title", async ({
      request,
    }) => {
      const html = await (await request.get(urlFor(tenant.host))).text();
      expect(html).toMatch(new RegExp(`<html[^>]* lang="${tenant.lang}"`));
      expect(html).toMatch(new RegExp(`<html[^>]* dir="${tenant.dir}"`));
      expect(html).toMatch(new RegExp(`<html[^>]* data-bk-mode="${tenant.mode}"`));
      expect(html).toContain(`<title>${tenant.overviewTitle}</title>`);
      // Formatted on the server in the tenant's language and currency.
      expect(html).toMatch(tenant.balance);
    });

    test("shell follows the tenant's layout and shows only its modules", async ({ page }) => {
      await page.goto(urlFor(tenant.host));
      await expect(page.locator("[data-bk-layout]")).toHaveAttribute(
        "data-bk-sidebar",
        tenant.sidebar,
      );
      await expect(page.getByRole("img", { name: tenant.company }).first()).toBeVisible();
      const nav = page.getByRole("navigation", {
        name: tenant.dir === "rtl" ? "الرئيسية" : "Main",
      });
      for (const module of MODULES) {
        const link = nav.locator(`a[href="/${module}"]`);
        await expect(link).toHaveCount(tenant.modules.includes(module) ? 1 : 0);
      }
    });

    test("feature-gated module pages 404 for tenants without the feature", async ({ request }) => {
      for (const module of MODULES) {
        const response = await request.get(urlFor(tenant.host, `/${module}`));
        expect(response.status(), module).toBe(tenant.modules.includes(module) ? 200 : 404);
      }
    });

    test("Tailwind utilities read the tenant's tokens (bg-primary)", async ({ page, context }) => {
      await context.addCookies([{ name: "bk-mode", value: "light", url: urlFor(tenant.host) }]);
      await page.goto(urlFor(tenant.host));
      const balanceCard = page.locator("section .bg-primary").first();
      await expect(balanceCard).toHaveCSS("background-color", tenant.primary);
    });

    test("login uses the tenant's layout", async ({ page }) => {
      await page.goto(urlFor(tenant.host, "/login"));
      await expect(page.locator("[data-bk-login]")).toHaveAttribute("data-bk-login", tenant.login);
      await expect(page.getByRole("form")).toBeVisible();
    });
  });
}

test("an unknown host gets a 404, never another tenant", async ({ request }) => {
  const response = await request.get(urlFor("other"));
  expect(response.status()).toBe(404);
  expect(await response.text()).not.toContain("Acme Finance");
});

test("cards: the freeze toggle is a pressed button", async ({ page }) => {
  await page.goto(urlFor("acme", "/cards"));
  const toggle = page.getByRole("button", { name: "Freeze Operations" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
});

test("no hydration warnings on any tenant page", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || /hydrat/i.test(message.text())) problems.push(message.text());
  });
  for (const tenant of TENANTS) {
    for (const path of ["/", "/login", "/settings", ...tenant.modules.map((m) => `/${m}`)]) {
      await page.goto(urlFor(tenant.host, path));
      await page.waitForLoadState("networkidle");
    }
  }
  expect(problems).toEqual([]);
});
