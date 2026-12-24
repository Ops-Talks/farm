import { fileURLToPath } from "node:url";
import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

const apiRoot = fileURLToPath(new URL("..", import.meta.url));
const coverageDir = fileURLToPath(new URL("../coverage", import.meta.url));
const globalSetup = fileURLToPath(
  new URL("./helpers/global-setup.ts", import.meta.url),
);
const globalTeardown = fileURLToPath(
  new URL("./helpers/global-teardown.ts", import.meta.url),
);
const kubernetesMock = fileURLToPath(
  new URL("./__mocks__/kubernetes-client-node.ts", import.meta.url),
);
const bcryptMock = fileURLToPath(
  new URL("../src/__mocks__/bcrypt.ts", import.meta.url),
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
    root: apiRoot,
    include: ["**/*.e2e-spec.ts"],
    testTimeout: 30000,
    fileParallelism: false,
    globalSetup: [globalSetup],
    globalTeardown: [globalTeardown],
    reporters: [
      "default",
      ["junit", { outputFile: `${coverageDir}/junit-e2e.xml` }],
    ],
  },
});
