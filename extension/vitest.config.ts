import { defineConfig } from "vitest/config";
import { alias } from "./aliases.ts";

export default defineConfig({
  resolve: { alias },
  test: {
    include: ["tests/**/*.test.ts"],
    coverage: {
      include: ["src/**/*.ts"],
      // The service worker's entry only connects the browser's events to session.ts
      exclude: ["src/background.ts", "src/**/*.d.ts"],
      reporter: ["text"],
      // The floor CI checks with --coverage; raise a number when the tests cover more
      thresholds: { statements: 96, branches: 92, functions: 97.5, lines: 98 },
    },
  },
});
