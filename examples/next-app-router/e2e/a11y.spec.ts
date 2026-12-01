/**
 * P5-13: axe-core on every tenant, page and color mode. Plan §3.4 target for 0.1.0: no
 * serious or critical violations (WCAG 2.1 A/AA rules). Minor and moderate ones are printed.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { TENANTS, urlFor } from "./tenants";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

for (const tenant of TENANTS) {
  for (const mode of ["light", "dark"] as const) {
    for (const path of ["/", "/login", "/cards"]) {
      test(`${tenant.host}${path} (${mode}): no serious or critical axe violations`, async ({
        page,
        context,
      }) => {
        await context.addCookies([{ name: "bk-mode", value: mode, url: urlFor(tenant.host) }]);
        await page.goto(urlFor(tenant.host, path));
        await page.waitForLoadState("networkidle");

        const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
        const report = violations.map(
          (violation) =>
            `[${violation.impact}] ${violation.id}: ${violation.help} — ${violation.nodes
              .map((node) => node.target.join(" "))
              .join(", ")}`,
        );
        const minor = report.filter((line) => !/^\[(serious|critical)\]/.test(line));
        if (minor.length > 0) console.log(`${tenant.host}${path} (${mode}):\n${minor.join("\n")}`);
        expect(report.filter((line) => /^\[(serious|critical)\]/.test(line))).toEqual([]);
      });
    }
  }
}
