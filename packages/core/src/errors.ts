/**
 * BrandKit errors (A-08). Every error has a stable `code` that never changes meaning between
 * versions, so apps can branch on it and docs can explain it (P6-14).
 */

/** Every error code BrandKit can produce. */
export const BrandKitErrorCode = {
  /** A value has the wrong type, or a required field is missing. */
  InvalidType: "BK_E_INVALID_TYPE",
  /** A value is not one of the allowed options (enum, literal). */
  InvalidValue: "BK_E_INVALID_VALUE",
  /** An object has a key the schema does not know (usually a typo). */
  UnknownKey: "BK_E_UNKNOWN_KEY",
  /** `__proto__`, `constructor` or `prototype` used as a key. */
  ReservedKey: "BK_E_RESERVED_KEY",
  /** Brand ID does not match `^[a-z0-9][a-z0-9-]{0,62}$`. */
  InvalidBrandId: "BK_E_INVALID_BRAND_ID",
  /** Color value outside the color policy (G-04). */
  InvalidColor: "BK_E_INVALID_COLOR",
  /** Asset URL outside the asset policy (G-05). */
  InvalidAssetUrl: "BK_E_INVALID_ASSET_URL",
  /** Link href outside the href policy (plan §11). */
  InvalidHref: "BK_E_INVALID_HREF",
  /** Token key does not match `^[a-zA-Z][a-zA-Z0-9]*$`. */
  InvalidTokenKey: "BK_E_INVALID_TOKEN_KEY",
  /** Token value could break out of CSS (G-06). */
  UnsafeToken: "BK_E_UNSAFE_TOKEN",
  /** Any other validation failure. */
  Validation: "BK_E_VALIDATION",
  /** No brand with the requested ID exists (G-12). */
  BrandNotFound: "BK_E_BRAND_NOT_FOUND",
  /** A registry key differs from the brand's `id` (G-22). */
  IdMismatch: "BK_E_ID_MISMATCH",
  /** `extends` points at a brand that does not exist. */
  ParentNotFound: "BK_E_PARENT_NOT_FOUND",
  /** An `extends` chain loops back on itself. */
  CircularInheritance: "BK_E_CIRCULAR_INHERITANCE",
  /** An `extends` chain is deeper than 8 levels. */
  InheritanceTooDeep: "BK_E_INHERITANCE_TOO_DEEP",
  /** A BrandKit hook or component was used outside its provider. */
  MissingProvider: "BK_E_MISSING_PROVIDER",
} as const;

export type BrandKitErrorCode = (typeof BrandKitErrorCode)[keyof typeof BrandKitErrorCode];

/** Location of a problem inside a config, e.g. `["brands", "acme", "theme", "modes"]`. */
export type BrandKitPath = readonly (string | number)[];

/** One validation problem. */
export interface BrandKitIssue {
  code: BrandKitErrorCode;
  path: BrandKitPath;
  /** What was expected, e.g. `"Expected a valid color value."`. */
  message: string;
  /** The offending value, when there is one. */
  received?: unknown;
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const MAX_RECEIVED_LENGTH = 80;

/**
 * Formats a path the way it would be written in code: `brands.acme.layout.navigation[0].href`.
 * Keys that are not plain identifiers are quoted: `brands["acme-premium"].id`.
 */
export function formatPath(path: BrandKitPath): string {
  let out = "";
  for (const segment of path) {
    if (typeof segment === "number") out += `[${segment}]`;
    else if (IDENTIFIER.test(segment)) out += out === "" ? segment : `.${segment}`;
    else out += `[${JSON.stringify(segment)}]`;
  }
  return out === "" ? "(root)" : out;
}

function formatReceived(value: unknown): string {
  if (value === undefined) return "undefined";
  let text: string;
  try {
    text = JSON.stringify(value) ?? String(value);
  } catch {
    text = String(value);
  }
  return text.length > MAX_RECEIVED_LENGTH ? `${text.slice(0, MAX_RECEIVED_LENGTH - 1)}…` : text;
}

/**
 * Formats one issue in the plan §11 format:
 *
 * ```text
 * BrandKit validation error [BK_E_INVALID_COLOR]
 * brands.acme.theme.modes.light.colors.primary
 * Expected a valid color value. Received: "blue;}body{display:none"
 * ```
 */
export function formatIssue(issue: BrandKitIssue): string {
  const received = "received" in issue ? ` Received: ${formatReceived(issue.received)}` : "";
  return `BrandKit validation error [${issue.code}]\n${formatPath(issue.path)}\n${issue.message}${received}`;
}

/** Base class for every error BrandKit throws. */
export class BrandKitError extends Error {
  readonly code: BrandKitErrorCode;

  constructor(code: BrandKitErrorCode, message: string) {
    super(message);
    this.name = "BrandKitError";
    this.code = code;
  }
}

/** Thrown when a config fails validation. `issues` lists every problem found, not just the first. */
export class BrandKitValidationError extends BrandKitError {
  readonly issues: readonly BrandKitIssue[];

  constructor(issues: readonly BrandKitIssue[]) {
    const [first] = issues;
    super(
      first?.code ?? BrandKitErrorCode.Validation,
      issues.length === 0
        ? "BrandKit validation error"
        : issues.map(formatIssue).join("\n\n") +
            (issues.length > 1 ? `\n\n(${issues.length} issues)` : ""),
    );
    this.name = "BrandKitValidationError";
    this.issues = issues;
  }
}

/** Thrown when a brand ID is not in the registry (G-12). */
export class BrandNotFoundError extends BrandKitError {
  readonly brandId: string;

  constructor(brandId: string) {
    super(BrandKitErrorCode.BrandNotFound, `Brand "${brandId}" is not in the registry.`);
    this.name = "BrandNotFoundError";
    this.brandId = brandId;
  }
}

/** Thrown when an `extends` chain loops. `chain` shows the loop, e.g. `["a", "b", "a"]`. */
export class CircularInheritanceError extends BrandKitError {
  readonly chain: readonly string[];

  constructor(chain: readonly string[]) {
    super(
      BrandKitErrorCode.CircularInheritance,
      `Circular brand inheritance: ${chain.join(" → ")}.`,
    );
    this.name = "CircularInheritanceError";
    this.chain = chain;
  }
}
