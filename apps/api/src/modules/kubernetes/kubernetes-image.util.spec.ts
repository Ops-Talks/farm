import { extractImageTag } from "./kubernetes-image.util.ts";

describe("extractImageTag", () => {
  it("extracts tags, handles digests and registry ports", () => {
    expect(extractImageTag("ghcr.io/org/app:v1.2.3")).toBe("v1.2.3");
    expect(extractImageTag("registry:5000/org/app:v2")).toBe("v2");
    expect(extractImageTag("repo/app@sha256:abcdef")).toBe("unknown");
    expect(extractImageTag("repo/app")).toBe("unknown");
  });

  it("returns unknown for an empty tag after the colon", () => {
    expect(extractImageTag("repo/app:")).toBe("unknown");
  });
});
