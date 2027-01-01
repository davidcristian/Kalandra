import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      include: ["src/**/*.ts"],
      // Most tests of this file run shell scripts, so they run only on Linux, where CI measures it
      exclude:
        process.platform === "linux"
          ? []
          : ["src/wayland/wayland-clipboard.ts"],
      reporter: ["text-summary"],
      // The floor CI checks with --coverage; raise a number when the tests cover more
      thresholds: {
        statements: 96.0,
        branches: 94.5,
        functions: 96.2,
        lines: 96.5,
      },
    },
  },
});
