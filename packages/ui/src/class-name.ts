/** Joins class names, skipping empty ones: `cx("bk-card", undefined)` → `"bk-card"`. */
export const cx = (...names: (string | undefined)[]): string => names.filter(Boolean).join(" ");
