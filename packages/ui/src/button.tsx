import { forwardRef } from "react";
import type { ButtonHTMLAttributes } from "react";

import { cx } from "./class-name";

/** Colors: `primary` and `secondary` fill with the brand color, `outline` and `ghost` do not. */
export type BrandButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type BrandButtonSize = "sm" | "md" | "lg";

export interface BrandButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Default `"primary"`. */
  variant?: BrandButtonVariant;
  /** Default `"md"`. */
  size?: BrandButtonSize;
  /** Stretch to the full inline size of the container. */
  fullWidth?: boolean;
}

/**
 * A `<button>` in the brand's colors, radius and font (`--bk-*` tokens). `type` defaults to
 * `"button"`, so it never submits a form by accident; pass `type="submit"` in forms.
 * Import `@brandkit/ui/styles.css` once.
 */
export const BrandButton = forwardRef<HTMLButtonElement, BrandButtonProps>(function BrandButton(
  { variant = "primary", size = "md", fullWidth = false, type = "button", className, ...rest },
  ref,
) {
  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      className={cx("bk-button", className)}
      data-variant={variant}
      data-size={size}
      data-full-width={fullWidth ? "" : undefined}
    />
  );
});
