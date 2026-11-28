import { definePackageBuild } from "../../tsup.shared.ts";

export default definePackageBuild({
  index: "src/index.ts",
  validate: "src/validate.ts",
  fixtures: "src/fixtures/index.ts",
});
