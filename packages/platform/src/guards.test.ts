import { describe, expect, it } from "vitest";

import { platformBrandSource } from "./brand";
import { CustomerNotActiveError, ModuleNotEnabledError } from "./errors";
import { hasModule, requireActive, requireModule } from "./modules";
import type { Resolution } from "./types";

const resolution = (status: Resolution["customer"]["status"] = "active"): Resolution => ({
  customer: { id: "acme", name: "Acme", status, hosting: "shared" },
  brand: { id: "acme", company: { name: "Acme" } } as unknown as Resolution["brand"],
  modules: ["kitchen"],
  plan: { id: "pln_1", limits: {} },
});

describe("module and status guards", () => {
  it("checks modules from the resolution", () => {
    expect(hasModule(resolution(), "kitchen")).toBe(true);
    expect(hasModule(resolution(), "delivery")).toBe(false);
    expect(() => requireModule(resolution(), "kitchen")).not.toThrow();
    const error = (() => {
      try {
        requireModule(resolution(), "delivery");
      } catch (caught) {
        return caught;
      }
      return undefined;
    })();
    expect(error).toBeInstanceOf(ModuleNotEnabledError);
    expect(error).toMatchObject({
      name: "ModuleNotEnabledError",
      customerId: "acme",
      module: "delivery",
      message: 'Module "delivery" is not enabled for customer acme.',
    });
  });

  it("refuses customers that are not active", () => {
    expect(() => requireActive(resolution())).not.toThrow();
    expect(() => requireActive(resolution("suspended"))).toThrow(
      new CustomerNotActiveError("acme", "suspended"),
    );
  });
});

describe("platformBrandSource", () => {
  it("maps hostnames to customer IDs and IDs to brands", async () => {
    const calls: string[] = [];
    const source = platformBrandSource({
      resolveHost: (host) => {
        calls.push(`host ${host}`);
        return Promise.resolve(host === "pos.acme.com" ? resolution() : null);
      },
      getCustomer: (id) => {
        calls.push(`id ${id}`);
        return Promise.resolve(id === "acme" ? resolution() : null);
      },
    });
    expect(await source.resolveTenant({ hostname: "pos.acme.com" })).toBe("acme");
    expect(await source.resolveTenant({ hostname: "nobody.example.com" })).toBeNull();
    expect(await source.resolveTenant({})).toBeNull();
    expect(await source.loadBrand("acme")).toEqual({ id: "acme", company: { name: "Acme" } });
    expect(await source.loadBrand("ghost")).toBeNull();
    expect(calls).toEqual(["host pos.acme.com", "host nobody.example.com", "id acme", "id ghost"]);
  });
});
