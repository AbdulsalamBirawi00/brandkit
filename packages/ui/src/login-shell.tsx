import { BrandLogin } from "@brandkit/react";
import type { BrandLoginProps } from "@brandkit/react";

import { cx } from "./class-name";

export type BrandLoginShellProps = BrandLoginProps;

/**
 * A full-page, styled login screen: `BrandLogin` from `@brandkit/react` (logo, title, subtitle,
 * links, `centered` / `split` / `minimal` layout from the brand) inside a page that fills the
 * viewport. Pass the host app's sign-in form as children.
 */
export function BrandLoginShell({ className, ...rest }: BrandLoginShellProps) {
  return (
    <div className="bk-login-shell">
      <BrandLogin {...rest} className={cx("bk-login", className)} />
    </div>
  );
}
