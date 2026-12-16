import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    fileParallelism: false,
    testTimeout: 15000,
    coverage: {
      provider: "v8",
      thresholds: {
        statements: 90,
        branches: 85,
      },
    },
    projects: [
      {
        test: {
          name: "api",
          root: "./apps/api",
          environment: "node",
          testTimeout: 15000,
          include: ["tests/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "web",
          root: "./apps/web",
          environment: "jsdom",
          testTimeout: 15000,
          include: ["tests/**/*.test.tsx", "tests/**/*.test.ts"],
          setupFiles: ["./tests/setup.ts"],
        },
      },
    ],
  },
});
