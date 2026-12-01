/**
 * P4-15: what the server sends, read with JavaScript disabled so no script can change it.
 */
import { expect, test } from "@playwright/test";

import { TENANTS, urlFor } from "./tenants";

test.use({ javaScriptEnabled: false });

for (const tenant of TENANTS) {
  test(`${tenant.host}: server HTML is already branded`, async ({ page }) => {
    const response = await page.goto(urlFor(tenant.host));
    expect(response?.status()).toBe(200);

    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-bk-brand", tenant.brand);
    await expect(html).toHaveAttribute("data-bk-mode", tenant.mode);
    await expect(html).toHaveAttribute("dir", tenant.dir);
    await expect(html).toHaveAttribute("lang", tenant.lang);
    await expect(page).toHaveTitle(tenant.title);

    // Exactly one brand stylesheet, holding only this brand's rules.
    const css = await page.locator("style[data-bk]").allTextContents();
    expect(css).toHaveLength(1);
    expect(css[0]).toContain(`:root[data-bk-brand="${tenant.brand}"]`);
    for (const other of TENANTS.filter((t) => t.brand !== tenant.brand)) {
      expect(css[0]).not.toContain(`[data-bk-brand="${other.brand}"]`);
    }

    // Tokens are applied before any script runs.
    const primary = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--bk-color-primary").trim(),
    );
    expect(primary).not.toBe("");
    // theme-color is the light primary (D-56), so it matches the page in light mode.
    const themeColor = page.locator('meta[name="theme-color"]');
    if (tenant.mode === "light") await expect(themeColor).toHaveAttribute("content", primary);
    else await expect(themeColor).toHaveAttribute("content", /^#|^oklch|^rgb|^hsl/);
  });
}

test("no other tenant's name appears in a tenant's HTML", async ({ page }) => {
  for (const tenant of TENANTS) {
    await page.goto(urlFor(tenant.host));
    const content = await page.content();
    for (const other of TENANTS.filter(
      (t) => !t.brand.startsWith(tenant.brand.split("-")[0] ?? ""),
    )) {
      expect(content, `${tenant.host} must not mention ${other.company}`).not.toContain(
        other.company,
      );
    }
  }
});

test("a dark cookie is rendered dark on the server (no flash)", async ({ page, context }) => {
  await context.addCookies([{ name: "bk-mode", value: "dark", url: urlFor("acme") }]);
  await page.goto(urlFor("acme"));
  await expect(page.locator("html")).toHaveAttribute("data-bk-mode", "dark");
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(background).toBe("rgb(11, 17, 32)");
});

test("system preference on a dark OS is rendered dark on the server (client hint)", async ({
  browser,
}) => {
  const context = await browser.newContext({ colorScheme: "dark", javaScriptEnabled: false });
  await context.addCookies([{ name: "bk-mode", value: "system", url: urlFor("acme") }]);
  const page = await context.newPage();
  // First visit: the server asks for the hint (the HTML may still be light; the mode script and
  // hydration handle that). Chromium sends the hint on every request after that.
  const first = await page.goto(urlFor("acme"));
  expect(first?.headers()["accept-ch"]).toBe("Sec-CH-Prefers-Color-Scheme");
  const second = await page.goto(urlFor("acme"));
  expect(await second?.request().headerValue("sec-ch-prefers-color-scheme")).toBe("dark");
  await expect(page.locator("html")).toHaveAttribute("data-bk-mode", "dark");
  await expect(page.getByText("Mode shown")).toBeVisible();
  await expect(page.locator("dd", { hasText: /^dark$/ })).toHaveCount(1);
  await context.close();
});

test("a brand without a dark theme stays light with a dark cookie", async ({ page, context }) => {
  await context.addCookies([{ name: "bk-mode", value: "dark", url: urlFor("nova") }]);
  await page.goto(urlFor("nova"));
  await expect(page.locator("html")).toHaveAttribute("data-bk-mode", "light");
});

test("a light cookie overrides a dark-by-default brand", async ({ page, context }) => {
  await context.addCookies([{ name: "bk-mode", value: "light", url: urlFor("premium") }]);
  await page.goto(urlFor("premium"));
  await expect(page.locator("html")).toHaveAttribute("data-bk-mode", "light");
});

test("unknown hosts get an unbranded 404", async ({ page }) => {
  const response = await page.goto(urlFor("other", "/payments"));
  expect(response?.status()).toBe(404);
  await expect(page).toHaveTitle("Unknown site");
  const content = await page.content();
  for (const tenant of TENANTS) expect(content).not.toContain(tenant.company);
  expect(content).not.toContain("data-bk-brand");
});

test("a client-sent brand header is ignored", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-brandkit-brand": "acme" });
  await page.goto(urlFor("nova"));
  await expect(page.locator("html")).toHaveAttribute("data-bk-brand", "nova");
});
