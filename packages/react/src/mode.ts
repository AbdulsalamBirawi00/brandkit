/**
 * Color mode helpers (P2-04, G-03). The system mode is an external store over
 * `matchMedia("(prefers-color-scheme: dark)")`. During hydration React reads the server
 * snapshot, which on the client is the `data-bk-mode` attribute the no-flash script already
 * set, so the first client render matches the server HTML.
 */
import type { ColorModePreference, ResolvedColorMode } from "@brandkit/core";
import { useSyncExternalStore } from "react";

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

/** The mode already on `<html data-bk-mode>`, if any. */
export function readDomMode(): ResolvedColorMode | null {
  if (typeof document === "undefined") return null;
  const value = document.documentElement.getAttribute("data-bk-mode");
  return value === "light" || value === "dark" ? value : null;
}

function subscribe(onChange: () => void): () => void {
  const query = getMediaQuery();
  if (query === null) return () => undefined;
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const subscribeNever = (): (() => void) => () => undefined;

const getSnapshot = (): ResolvedColorMode => (getMediaQuery()?.matches ? "dark" : "light");

const getServerSnapshot = (): ResolvedColorMode => readDomMode() ?? "light";

/** The operating system's color scheme. Listens for changes only while `enabled`. */
export function useSystemMode(enabled: boolean): ResolvedColorMode {
  return useSyncExternalStore(enabled ? subscribe : subscribeNever, getSnapshot, getServerSnapshot);
}
