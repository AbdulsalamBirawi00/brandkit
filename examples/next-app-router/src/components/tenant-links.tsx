import { headers } from "next/headers";

import { getBrand } from "@/brand/resolver";
import { TENANT_HOSTS } from "@/brand/registry";

const LABELS = ["acme", "premium", "nova", "orbit"] as const;

/** Links to the other tenants. Each tenant is its own hostname, so switching is a navigation. */
export async function TenantLinks() {
  const [brand, requestHeaders] = await Promise.all([getBrand(), headers()]);
  const host = requestHeaders.get("host") ?? "localhost:3140";
  const port = /:\d+$/.exec(host)?.[0] ?? "";
  return (
    <nav className="segmented" aria-label="Tenant">
      {LABELS.map((label) => (
        <a
          key={label}
          href={`http://${label}.localhost${port}/`}
          aria-current={TENANT_HOSTS[label] === brand.id ? "page" : undefined}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
