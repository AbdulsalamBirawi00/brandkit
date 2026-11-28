import { definePackageTestConfig } from "../../vitest.shared.ts";

export default definePackageTestConfig({
  coverage: 90,
  environment: "jsdom",
  setupFiles: ["./src/test-setup.ts"],
});
