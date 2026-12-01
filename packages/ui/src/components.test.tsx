import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { fixtureRegistry } from "@brandkit/core/fixtures";
import { renderWithBrand } from "@brandkit/react/testing";
import { render, screen } from "@testing-library/react";
import { createRef } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { BrandButton, BrandCard, BrandLoginShell } from "./index";

describe("BrandButton", () => {
  it("is a non-submitting primary md button by default", () => {
    render(<BrandButton>Save</BrandButton>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveProperty("type", "button");
    expect(button.className).toBe("bk-button");
    expect(button.dataset).toMatchObject({ variant: "primary", size: "md" });
    expect(button.hasAttribute("data-full-width")).toBe(false);
  });

  it("passes variant, size, full width, class name and button props", () => {
    const onClick = vi.fn();
    render(
      <BrandButton
        variant="danger"
        size="lg"
        fullWidth
        type="submit"
        className="mine"
        onClick={onClick}
        aria-describedby="hint"
      >
        Delete
      </BrandButton>,
    );
    const button = screen.getByRole("button", { name: "Delete" });
    expect(button).toHaveProperty("type", "submit");
    expect(button.className).toBe("bk-button mine");
    expect(button.dataset).toMatchObject({ variant: "danger", size: "lg", fullWidth: "" });
    expect(button.getAttribute("aria-describedby")).toBe("hint");
    button.click();
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("forwards its ref to the button element", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<BrandButton ref={ref}>Go</BrandButton>);
    expect(ref.current).toBe(screen.getByRole("button", { name: "Go" }));
  });
});

describe("BrandCard", () => {
  it("renders a div with heading, content and footer", () => {
    const { container } = render(
      <BrandCard heading="Balance" footer={<button type="button">Open</button>}>
        <p>120.00</p>
      </BrandCard>,
    );
    const card = container.firstElementChild as HTMLElement;
    expect(card.tagName).toBe("DIV");
    expect(card.className).toBe("bk-card");
    expect(card.hasAttribute("aria-labelledby")).toBe(false);
    expect(screen.getByRole("heading", { level: 2, name: "Balance" }).className).toBe(
      "bk-card-heading",
    );
    expect(card.querySelector(".bk-card-footer button")?.textContent).toBe("Open");
  });

  it("names a section landmark by its heading", () => {
    render(
      <BrandCard as="section" heading="Cards" headingAs="h3" className="wide">
        content
      </BrandCard>,
    );
    const region = screen.getByRole("region", { name: "Cards" });
    expect(region.className).toBe("bk-card wide");
    expect(screen.getByRole("heading", { level: 3 }).id).toBe(
      region.getAttribute("aria-labelledby"),
    );
  });

  it("keeps an explicit aria-label instead of the heading", () => {
    render(
      <BrandCard as="article" heading="Cards" aria-label="Your cards">
        content
      </BrandCard>,
    );
    const article = screen.getByRole("article", { name: "Your cards" });
    expect(article.hasAttribute("aria-labelledby")).toBe(false);
  });

  it("renders without heading or footer", () => {
    const { container } = render(<BrandCard>plain</BrandCard>);
    expect(container.innerHTML).toBe('<div class="bk-card">plain</div>');
  });
});

describe("BrandLoginShell", () => {
  it("wraps BrandLogin in a full-page shell for the active brand", () => {
    const { container } = renderWithBrand(
      <BrandLoginShell className="mine" titleAs="h2">
        <form aria-label="Sign in" />
      </BrandLoginShell>,
      { registry: fixtureRegistry, brand: "nova" },
    );
    const shell = container.querySelector(".bk-login-shell");
    const login = screen.getByRole("region", { name: "Nova Pay" });
    expect(shell?.contains(login)).toBe(true);
    expect(login.className).toBe("bk-login mine");
    expect(login.dataset.bkLogin).toBeDefined();
    expect(screen.getByRole("heading", { level: 2, name: "Nova Pay" })).toBeDefined();
    expect(screen.getByRole("form", { name: "Sign in" })).toBeDefined();
  });
});

describe("server rendering", () => {
  it("renders the button and card to HTML without a provider", () => {
    expect(renderToString(<BrandButton size="sm">Hi</BrandButton>)).toBe(
      '<button type="button" class="bk-button" data-variant="primary" data-size="sm">Hi</button>',
    );
    expect(renderToString(<BrandCard>x</BrandCard>)).toBe('<div class="bk-card">x</div>');
  });
});

/** Splits a selector list on commas outside parentheses: `a, :is(b, c)` → `["a", ":is(b, c)"]`. */
function splitTopLevel(list: string): string[] {
  const parts = [""];
  let depth = 0;
  for (const char of list) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) parts.push("");
    else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim());
}

describe("styles.css", () => {
  const css = readFileSync(
    resolve(dirname(expect.getState().testPath ?? ""), "styles.css"),
    "utf8",
  ).replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [...css.matchAll(/([^{}]+)\{/g)]
    .map((match) => (match[1] ?? "").trim())
    .filter((selector) => !selector.startsWith("@"));

  it("wraps every selector in :where() so app CSS always wins", () => {
    expect(selectors.length).toBeGreaterThan(20);
    for (const list of selectors) {
      for (const selector of splitTopLevel(list)) expect(selector).toMatch(/^:where\(.+\)$/);
    }
  });

  it("reads only --bk-* variables", () => {
    const variables = [...css.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);
    expect(variables.length).toBeGreaterThan(20);
    for (const name of variables) expect(name).toMatch(/^--bk-/);
  });

  it("uses logical properties only, so RTL needs no extra rules", () => {
    const physical =
      /(^|[\s;{])(margin|padding|border)-(left|right|top|bottom)\b|(^|[\s;{])(left|right|top|bottom|width|height|min-width|min-height|max-width|max-height)\s*:|text-align:\s*(left|right)/m;
    expect(css).not.toMatch(physical);
  });
});
