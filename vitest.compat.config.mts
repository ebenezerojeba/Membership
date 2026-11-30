import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: { alias: { "@": path.resolve(root, "src"), "server-only": path.resolve(root, "tests/server-only-stub.ts") } },
  // long timeouts: the target is a small remote server
  test: { environment: "node", include: ["compat/**/*.test.ts"], testTimeout: 900_000, hookTimeout: 120_000, fileParallelism: false, env: { NODE_ENV: "production" } },
});
