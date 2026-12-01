import { definePackageBuild } from "../../tsup.shared.ts";

// No "use client" banner: the components use no client-only hooks, so they also render in
// React Server Components. BrandLoginShell renders @brandkit/react's BrandLogin, a client component.
export default definePackageBuild({ index: "src/index.ts" });
