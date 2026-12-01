/**
 * Value policies from plan §11 (P1-11): brand IDs, token keys and values, colors (G-04),
 * asset URLs (G-05) and link hrefs. Plain functions with no Zod, so the root entry can reuse
 * them (createThemeCss re-checks token values before writing CSS, G-06).
 */

/** Brand IDs are safe in HTML attributes, URLs and CSS selectors (G-22). */
export const BRAND_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** Token keys become CSS variable names (plan §10). */
export const TOKEN_KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9]*$/;

/** Keys that can poison prototypes when copied from untrusted JSON (G-21). */
export const RESERVED_KEYS: ReadonlySet<string> = /* @__PURE__ */ new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

export const MAX_TOKEN_VALUE_LENGTH = 128;

/** 64 kB: largest `data:` image URL accepted (G-05). */
export const MAX_DATA_URL_LENGTH = 64 * 1024;

// eslint-disable-next-line no-control-regex -- matching control characters is the point
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const WHITESPACE_OR_CONTROL = /[\s\u0000-\u001f\u007f]/;
const UNSAFE_TOKEN_CHARS = /[;{}<>\\"]/;
const UNSAFE_TOKEN_SEQUENCES = /url\(|expression\(|\/\*/i;

export function isValidBrandId(value: string): boolean {
  return BRAND_ID_PATTERN.test(value);
}

export function isValidTokenKey(key: string): boolean {
  return TOKEN_KEY_PATTERN.test(key);
}

/**
 * True when a token value could break out of a CSS declaration: longer than 128 characters, or
 * containing `; { } < > \ "`, a newline or other control character, `url(`, `expression(` or `/*`.
 */
export function isUnsafeTokenValue(value: string): boolean {
  return (
    value.length > MAX_TOKEN_VALUE_LENGTH ||
    UNSAFE_TOKEN_CHARS.test(value) ||
    CONTROL_CHARS.test(value) ||
    UNSAFE_TOKEN_SEQUENCES.test(value)
  );
}

/*
 * The Sets below are marked pure so bundlers drop them from apps that only use the root entry:
 * a `new Set(...)` at module level otherwise counts as a side effect and is always kept (D-78).
 */

/** CSS named colors (CSS Color 4), lowercase. */
const NAMED_COLORS: ReadonlySet<string> = /* @__PURE__ */ new Set(
  /* @__PURE__ */ (
    "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet " +
    "brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan " +
    "darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta " +
    "darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue " +
    "darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey " +
    "dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray " +
    "green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush " +
    "lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray " +
    "lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray " +
    "lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon " +
    "mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue " +
    "mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin " +
    "navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen " +
    "paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple " +
    "rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna " +
    "silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle " +
    "tomato turquoise violet wheat white whitesmoke yellow yellowgreen transparent currentcolor"
  ).split(" "),
);

const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const COLOR_FUNCTIONS: ReadonlySet<string> = /* @__PURE__ */ new Set([
  "rgb",
  "rgba",
  "hsl",
  "hsla",
  "hwb",
  "lab",
  "lch",
  "oklab",
  "oklch",
  "color",
  "color-mix",
]);
const FUNCTION_CALL = /^([a-z-]+)\((.*)\)$/is;
const FUNCTION_ARGS = /^[a-z0-9\s.,%/+\-#()]*$/i;
const VAR_CALL = /^var\(\s*(--[a-z0-9_-]+)\s*(?:,(.*))?\)$/is;

function hasBalancedParens(text: string): boolean {
  let depth = 0;
  for (const char of text) {
    if (char === "(") depth += 1;
    else if (char === ")") {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function isColorExpression(value: string): boolean {
  if (HEX_COLOR.test(value) || NAMED_COLORS.has(value.toLowerCase())) return true;

  const variable = VAR_CALL.exec(value);
  if (variable) {
    const fallback = variable[2]?.trim();
    return fallback === undefined || isColorExpression(fallback);
  }

  const call = FUNCTION_CALL.exec(value);
  if (!call) return false;
  const [, name = "", args = ""] = call;
  return (
    COLOR_FUNCTIONS.has(name.toLowerCase()) && FUNCTION_ARGS.test(args) && hasBalancedParens(args)
  );
}

/**
 * Color policy (G-04): hex (`#rgb #rgba #rrggbb #rrggbbaa`), `rgb() rgba() hsl() hsla() hwb()
 * lab() lch() oklab() oklch() color() color-mix()`, CSS named colors, `transparent`,
 * `currentColor`, and `var(--name)` / `var(--name, <color>)`. Unsafe token values are never valid.
 */
export function isValidColor(value: string): boolean {
  if (isUnsafeTokenValue(value)) return false;
  return isColorExpression(value.trim());
}

/** Options for the asset URL policy (G-05). */
export interface AssetPolicyOptions {
  /** Accept `http://` URLs. Off by default. */
  allowHttp?: boolean;
  /** Accept `data:image/svg+xml` URLs. Off by default (SVG can carry scripts). */
  allowSvgData?: boolean;
  /** When set, `https://` (and `http://`) assets must come from one of these hosts. */
  allowedHosts?: readonly string[];
}

const HTTP_URL = /^(https?):\/\/([^/?#@\s:]+)(?::\d{1,5})?(?:[/?#]|$)/i;
const RASTER_DATA_URL = /^data:image\/(?:png|jpeg|webp|gif|avif)(?:;base64)?,/i;
const SVG_DATA_URL = /^data:image\/svg\+xml(?:;[a-z0-9=;-]*)?,/i;

function isRelativePath(value: string): boolean {
  return (
    (value.startsWith("/") && !value.startsWith("//")) ||
    value.startsWith("./") ||
    value.startsWith("../")
  );
}

function isAllowedHttpUrl(value: string, allowHttp: boolean, allowedHosts?: readonly string[]) {
  const match = HTTP_URL.exec(value);
  if (!match) return false;
  const [, scheme = "", host = ""] = match;
  if (scheme.toLowerCase() === "http" && !allowHttp) return false;
  if (allowedHosts === undefined) return true;
  const normalized = host.toLowerCase();
  return allowedHosts.some((allowed) => allowed.toLowerCase() === normalized);
}

/**
 * Asset URL policy (G-05). Allowed: root-relative `/…`, `./…`, `../…`, `https://…`, and
 * `data:image/(png|jpeg|webp|gif|avif)` up to 64 kB. Opt-in: `http://` and
 * `data:image/svg+xml`. Everything else is rejected, including `javascript:`, `vbscript:`,
 * `file:`, `blob:`, protocol-relative `//host`, and any whitespace or control character.
 */
export function isAllowedAssetUrl(value: string, options: AssetPolicyOptions = {}): boolean {
  if (value === "" || WHITESPACE_OR_CONTROL.test(value)) return false;
  if (isRelativePath(value)) return true;
  if (value.toLowerCase().startsWith("data:")) {
    if (value.length > MAX_DATA_URL_LENGTH) return false;
    return (
      RASTER_DATA_URL.test(value) || (options.allowSvgData === true && SVG_DATA_URL.test(value))
    );
  }
  return isAllowedHttpUrl(value, options.allowHttp === true, options.allowedHosts);
}

const URL_SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const HREF_SCHEMES: ReadonlySet<string> = /* @__PURE__ */ new Set([
  "https",
  "http",
  "mailto",
  "tel",
]);

/**
 * Link href policy (plan §11): relative URLs (`/x`, `./x`, `x`, `#x`, `?x`), or `https:`,
 * `http:`, `mailto:` and `tel:`. Never `javascript:` or any other scheme, never
 * protocol-relative `//host`, and no whitespace or control characters.
 */
export function isAllowedHref(value: string): boolean {
  if (value === "" || WHITESPACE_OR_CONTROL.test(value) || value.startsWith("//")) return false;
  const scheme = URL_SCHEME.exec(value)?.[1];
  if (scheme === undefined) return !value.includes("\\");
  if (!HREF_SCHEMES.has(scheme.toLowerCase())) return false;
  if (/^https?:/i.test(value)) return HTTP_URL.test(value);
  return true;
}
