import { fileURLToPath } from "node:url";
import { vi } from "vitest";
import { isEntrypoint, runIfEntrypoint } from "./run-if-entrypoint.ts";

describe("run-if-entrypoint", () => {
  it("returns true when argv1 matches the module URL", () => {
    const moduleUrl = import.meta.url;
    expect(isEntrypoint(moduleUrl, fileURLToPath(moduleUrl))).toBe(true);
  });

  it("returns false when argv1 points to another file", () => {
    expect(isEntrypoint(import.meta.url, "/tmp/other-entry.js")).toBe(false);
  });

  it("returns false when argv1 is undefined", () => {
    expect(isEntrypoint(import.meta.url, undefined)).toBe(false);
  });

  it("runs the callback when invoked as the entrypoint", () => {
    const run = vi.fn();
    runIfEntrypoint(import.meta.url, run, fileURLToPath(import.meta.url));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("does not run the callback when imported", () => {
    const run = vi.fn();
    runIfEntrypoint(import.meta.url, run, "/tmp/other-entry.js");
    expect(run).not.toHaveBeenCalled();
  });
});
