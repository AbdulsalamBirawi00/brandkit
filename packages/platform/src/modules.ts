/**
 * Module and status guards (P8-14). They work on a {@link Resolution} the request already has, so
 * checking modules never costs a request (D-91).
 */
import { CustomerNotActiveError, ModuleNotEnabledError } from "./errors";
import type { Resolution } from "./types";

export function hasModule(resolution: Resolution, module: string): boolean {
  return resolution.modules.includes(module);
}

/** @throws {ModuleNotEnabledError} when the customer does not have `module`. */
export function requireModule(resolution: Resolution, module: string): void {
  if (!hasModule(resolution, module)) {
    throw new ModuleNotEnabledError(resolution.customer.id, module);
  }
}

/** @throws {CustomerNotActiveError} for suspended, deleting or other non-active customers. */
export function requireActive(resolution: Resolution): void {
  if (resolution.customer.status !== "active") {
    throw new CustomerNotActiveError(resolution.customer.id, resolution.customer.status);
  }
}
