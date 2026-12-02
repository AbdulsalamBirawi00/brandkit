import type { ResolvedBrand } from "@brandkit/core";

/** Customer statuses (PLATFORM.md §3.1). */
export type CustomerStatus =
  "provisioning" | "active" | "suspended" | "deleting" | "deleted" | "failed";

/** `GET /v1/runtime/resolve` and `/v1/runtime/customers/{id}`. */
export interface Resolution {
  customer: {
    id: string;
    name: string;
    status: CustomerStatus;
    hosting: "shared" | "dedicated";
  };
  /** Client-safe brand config: safe to send to the browser. */
  brand: ResolvedBrand;
  /** Effective module keys: plan modules + overrides, limited to the product catalog. */
  modules: string[];
  plan: { id: string; limits: Record<string, number> };
}

/** `GET /v1/runtime/customers/{id}/connection`. `connectionString` is a secret. */
export interface RuntimeConnection {
  engine: "sqlserver" | "postgres";
  connectionString: string;
  connectionVersion: number;
}

/** `POST /v1/runtime/heartbeat`. */
export interface Heartbeat {
  release: string;
  health: "ok" | "degraded";
  details?: string;
}
