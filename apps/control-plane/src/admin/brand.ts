import { safeValidateBrand } from "@brandkit/core/validate";

import { validationError } from "../http/problem";

/**
 * Checks a customer's brand config with `validateBrand` (color, asset, href and token policies)
 * and returns the validated copy. The brand's `id` must be the customer ID, and it cannot
 * `extends` another brand: the control plane stores each customer's brand on its own.
 *
 * @param prefix dotted path of the brand in the request body (`brand` or empty).
 */
export function checkBrand(input: unknown, customerId: string, prefix: string) {
  const at = (path: readonly (string | number)[]) =>
    [prefix, ...path.map(String)].filter((part) => part !== "").join(".");
  const result = safeValidateBrand(input);
  if (!result.success) {
    throw validationError(
      result.issues.map((issue) => ({
        path: at(issue.path),
        code: issue.code,
        message: issue.message,
      })),
    );
  }
  const brand = result.data as Record<string, unknown>;
  if (brand["id"] !== customerId) {
    throw validationError([
      {
        path: at(["id"]),
        code: "BK_E_ID_MISMATCH",
        message: `Must equal the customer ID "${customerId}"`,
      },
    ]);
  }
  if (brand["extends"] !== undefined) {
    throw validationError([
      {
        path: at(["extends"]),
        code: "BK_P_VALIDATION",
        message: "Customer brands cannot extend another brand",
      },
    ]);
  }
  return brand;
}
