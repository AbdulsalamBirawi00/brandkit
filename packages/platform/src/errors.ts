import { isPlatformErrorCode, type PlatformErrorCode } from "@brandkit/platform-contract";

/**
 * A failed call to the control plane. `status` is the HTTP status, or `0` when the control plane
 * could not be reached (network error or timeout). Messages never contain secrets.
 */
export class PlatformError extends Error {
  override readonly name = "PlatformError";
  readonly status: number;
  /** The problem document's `code`, when the control plane sent one. */
  readonly code: PlatformErrorCode | undefined;
  /** Seconds from `Retry-After` on `429`. */
  readonly retryAfter: number | undefined;

  constructor(
    message: string,
    options: { status: number; code?: unknown; retryAfter?: number | undefined; cause?: unknown },
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.status = options.status;
    this.code = isPlatformErrorCode(options.code) ? options.code : undefined;
    this.retryAfter = options.retryAfter;
  }
}

/** A customer that is not `active` (suspended, deleting, …) was asked to do active-only work. */
export class CustomerNotActiveError extends Error {
  override readonly name = "CustomerNotActiveError";
  constructor(
    readonly customerId: string,
    readonly status: string,
  ) {
    super(`Customer ${customerId} is ${status}, not active.`);
  }
}

/** A module the customer's plan and overrides do not include. */
export class ModuleNotEnabledError extends Error {
  override readonly name = "ModuleNotEnabledError";
  constructor(
    readonly customerId: string,
    readonly module: string,
  ) {
    super(`Module "${module}" is not enabled for customer ${customerId}.`);
  }
}
