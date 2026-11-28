import { definePackageBuild } from "../../tsup.shared.ts";

// Every chunk is client code: the banner lets Next.js App Router import it from server files.
export default definePackageBuild({ index: "src/index.ts" }, { banner: '"use client";' });
