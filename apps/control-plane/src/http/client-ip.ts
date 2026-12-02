import { getConnInfo } from "@hono/node-server/conninfo";

import type { AppContext } from "./context";

/** The client IP: from the trusted proxy header when configured, else the socket. */
export function clientIp(c: AppContext): string {
  const header = c.get("deps").trustedProxyHeader;
  if (header !== undefined) {
    const forwarded = c.req.header(header)?.split(",")[0]?.trim();
    if (forwarded) return forwarded;
  }
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    return "unknown";
  }
}
