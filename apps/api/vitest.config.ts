import { fileURLToPath } from "node:url";
import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

const srcRoot = fileURLToPath(new URL("./src", import.meta.url));
const coverageDir = fileURLToPath(new URL("./coverage", import.meta.url));
const kubernetesMock = fileURLToPath(
  new URL("./test/__mocks__/kubernetes-client-node.ts", import.meta.url),
);
const bcryptMock = fileURLToPath(
  new URL("./src/__mocks__/bcrypt.ts", import.meta.url),
);

export default defineConfig({
  plugins: [swc.vite()],
  resolve: {
    alias: [
      { find: /^@kubernetes\/client-node$/, replacement: kubernetesMock },
      { find: /^bcrypt$/, replacement: bcryptMock },
    ],
  },
  test: {
    globals: true,
    environment: "node",
    root: srcRoot,
    include: ["**/*.spec.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      reportsDirectory: coverageDir,
      include: ["**/*.(t|j)s"],
      exclude: [
        "**/*.spec.ts",
        "app.module.ts",
        "main.ts",
        "worker.ts",
        "migrations/**",
        "**/*.module.ts",
        "**/*.entity.ts",
        "**/*.dto.ts",
        "**/*.enum.ts",
        "**/*.constant.ts",
        "**/*.interface.ts",
        "**/*.config.ts",
        "**/index.ts",
      ],
      thresholds: {
        branches: 80,
        functions: 80,
        lines: 80,
        statements: 80,
      },
    },
    reporters: [
      "default",
      ["junit", { outputFile: `${coverageDir}/junit.xml` }],
    ],
  },
});
