import { definePackageBuild } from "../../tsup.shared.ts";

// No "use client" banner: `./server` is server-only, and `./client` re-exports @brandkit/react,
// whose own chunks already carry the directive.
export default definePackageBuild({ server: "src/server.ts", client: "src/client.ts" });
