/**
 * Color mode helpers (P2-04, G-03). The system mode is an external store over
 * `matchMedia("(prefers-color-scheme: dark)")`. During hydration React reads the server
 * snapshot: the mode the server rendered with (`initialResolvedMode`, default `"light"`), so the
 * first client render matches the server HTML exactly. The real system mode follows right
 * after hydration (D-76).
 */
import type { ColorModePreference, ResolvedColorMode } from "@brandkit/core";
import { useCallback, useSyncExternalStore } from "react";

const DARK_QUERY = "(prefers-color-scheme: dark)";

export const MODE_PREFERENCES: readonly ColorModePreference[] = ["light", "dark", "system"];

export function isModePreference(value: unknown): value is ColorModePreference {
  return MODE_PREFERENCES.includes(value as ColorModePreference);
}

function getMediaQuery(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  return window.matchMedia(DARK_QUERY);
}

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** The saved preference in the mode cookie, or `null` when missing, invalid or not in a browser. */
export function readModeCookie(name: string): ColorModePreference | null {
  if (typeof document === "undefined") return null;
  for (const part of document.cookie.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key !== name) continue;
    let decoded: string;
    try {
      decoded = decodeURIComponent(value.join("="));
    } catch {
      return null;
    }
    return isModePreference(decoded) ? decoded : null;
  }
  return null;
}

/** Saves the preference for a year on the whole site, readable by the no-flash script. */
export function writeModeCookie(name: string, mode: ColorModePreference): void {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=${mode}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
}

function subscribe(onChange: () => void): () => void {
  const query = getMediaQuery();
  if (query === null) return () => undefined;
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const subscribeNever = (): (() => void) => () => undefined;

/** The operating system's color scheme right now (`"light"` outside a browser). */
export const readSystemMode = (): ResolvedColorMode =>
  getMediaQuery()?.matches ? "dark" : "light";

/**
 * The operating system's color scheme. Listens for changes only while `enabled`. `serverMode`
 * is what the server rendered with; it is used on the server and during hydration.
 */
export function useSystemMode(enabled: boolean, serverMode: ResolvedColorMode): ResolvedColorMode {
  const getServerSnapshot = useCallback(() => serverMode, [serverMode]);
  return useSyncExternalStore(
    enabled ? subscribe : subscribeNever,
    readSystemMode,
    getServerSnapshot,
  );
}
