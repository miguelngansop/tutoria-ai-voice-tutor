import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Unit tests for the server-side AI contract (schema validation, retrieval
// helpers). Node environment only — nothing here renders React.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
