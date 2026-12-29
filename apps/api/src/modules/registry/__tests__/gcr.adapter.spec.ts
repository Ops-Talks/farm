import { vi } from "vitest";
import type { Mock } from "vitest";
vi.mock("google-auth-library", () => ({
  GoogleAuth: vi.fn().mockImplementation(function () {
    return {
      getAccessToken: vi.fn().mockResolvedValue("mock-gcp-token"),
    };
  }),
}));
import { ConfigService } from "@nestjs/config";
import { HttpService } from "@nestjs/axios";
import { createHttpCircuitBreakerMock } from "../../../../test/helpers/http-circuit-breaker-mock.ts";
import { of } from "rxjs";
import { GoogleAuth } from "google-auth-library";
import { GcrAdapter } from "../adapters/gcr.adapter.ts";
import { RegistryType } from "../enums/registry-type.enum.ts";

function mockHttpService(): HttpService {
  return {
    get: vi.fn().mockReturnValue(
      of({
        data: {},
        status: 200,
        statusText: "OK",
        headers: {},
        config: {},
      }),
    ),
    post: vi.fn().mockReturnValue(
      of({
        data: {},
        status: 200,
        statusText: "OK",
        headers: {},
        config: {},
      }),
    ),
    put: vi.fn().mockReturnValue(
      of({
        data: {},
        status: 200,
        statusText: "OK",
        headers: {},
        config: {},
      }),
    ),
    delete: vi.fn().mockReturnValue(
      of({
        data: {},
        status: 200,
        statusText: "OK",
        headers: {},
        config: {},
      }),
    ),
    patch: vi.fn().mockReturnValue(
      of({
        data: {},
        status: 200,
        statusText: "OK",
        headers: {},
        config: {},
      }),
    ),
  } as unknown as HttpService;
}

describe("GcrAdapter", () => {
  let adapter: GcrAdapter;
  let configService: ConfigService;
  let httpService: HttpService;

  const mockCredentials = JSON.stringify({
    project_id: "my-project",
    type: "service_account",
    client_email: "test@my-project.iam.gserviceaccount.com",
    private_key: "fake-key",
  });

  beforeEach(() => {
    httpService = mockHttpService();
    configService = {
      get: vi.fn((key: string) => {
        if (key === "registry.credentials") return mockCredentials;
        if (key === "registry.url") return "us-central1";
        return "";
      }),
    } as unknown as ConfigService;

    adapter = new GcrAdapter(
      createHttpCircuitBreakerMock(httpService),
      configService,
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should have type GCR", () => {
    expect(adapter.type).toBe(RegistryType.GCR);
  });

  describe("constructor branch coverage", () => {
    it("should use empty defaults when registry.credentials and registry.url return null", () => {
      // Covers: L80 (?? ""), L81 (?? "us-central1"), L84 (falsy → skip JSON parse)
      const cs = {
        get: vi.fn((key: string) => {
          if (key === "registry.credentials") return null;
          if (key === "registry.url") return null;
          return null;
        }),
      } as unknown as ConfigService;

      expect(
        () =>
          new GcrAdapter(createHttpCircuitBreakerMock(mockHttpService()), cs),
      ).not.toThrow();
    });

    it("should use empty projectId when credentials JSON has no project_id field", () => {
      // Covers: L92 (parsed.project_id ?? "")
      const cs = {
        get: vi.fn((key: string) => {
          if (key === "registry.credentials")
            return JSON.stringify({ type: "service_account" });
          if (key === "registry.url") return "us-central1";
          return "";
        }),
      } as unknown as ConfigService;

      expect(
        () =>
          new GcrAdapter(createHttpCircuitBreakerMock(mockHttpService()), cs),
      ).not.toThrow();
    });

    it("should log error and continue when credentials JSON is invalid", () => {
      // Covers: constructor try/catch — invalid JSON triggers logger.error
      const cs = {
        get: vi.fn((key: string) => {
          if (key === "registry.credentials") return "not-valid-json{{{";
          if (key === "registry.url") return "us-central1";
          return "";
        }),
      } as unknown as ConfigService;

      expect(
        () =>
          new GcrAdapter(createHttpCircuitBreakerMock(mockHttpService()), cs),
      ).not.toThrow();
    });
  });

  describe("listRepositories()", () => {
    it("should return repositories from Artifact Registry", async () => {
      (httpService.get as Mock).mockReturnValueOnce(
        of({
          data: {
            repositories: [
              {
                name: "projects/my-project/locations/us-central1/repositories/my-repo",
                format: "DOCKER",
              },
            ],
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await adapter.listRepositories();

      expect(result).toEqual([
        {
          name: "my-repo",
          uri: "projects/my-project/locations/us-central1/repositories/my-repo",
          description: undefined,
        },
      ]);
    });

    it("should return empty array when no repositories exist", async () => {
      (httpService.get as Mock).mockReturnValueOnce(
        of({
          data: { repositories: [] },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await adapter.listRepositories();

      expect(result).toEqual([]);
    });

    it("should throw on HTTP error", async () => {
      (httpService.get as Mock).mockReturnValueOnce(
        of({
          data: {},
          status: 403,
          statusText: "Forbidden",
          headers: {},
          config: {},
        }),
      );

      await expect(adapter.listRepositories()).rejects.toThrow();
    });

    it("should handle missing repositories field in API response", async () => {
      // Covers: L135 (data.repositories ?? [])
      (httpService.get as Mock).mockReturnValueOnce(
        of({
          data: {},
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await adapter.listRepositories();

      expect(result).toEqual([]);
    });

    it("should use empty string description when repository description is undefined", async () => {
      // Covers: L139 (r.description ?? undefined)
      (httpService.get as Mock).mockReturnValueOnce(
        of({
          data: {
            repositories: [
              {
                name: "projects/my-project/locations/us-central1/repositories/my-repo",
                format: "DOCKER",
                description: undefined,
              },
            ],
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await adapter.listRepositories();

      expect(result[0].description).toBeUndefined();
    });

    it("should return empty string token when getAccessToken returns null", async () => {
      // Covers: L104 (token ?? "")
      (GoogleAuth as Mock).mockImplementationOnce(function () {
        return {
          getAccessToken: vi.fn().mockResolvedValueOnce(null),
        };
      });

      (httpService.get as Mock).mockReturnValueOnce(
        of({
          data: { repositories: [] },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await adapter.listRepositories();

      expect(result).toEqual([]);
    });
  });

  describe("listTags()", () => {
    it("should return tags for a repository", async () => {
      (httpService.get as Mock).mockReturnValueOnce(
        of({
          data: {
            tags: [
              {
                name: "projects/my-project/locations/us-central1/repositories/my-repo/packages/my-app/tags/latest",
                version: "sha256:abc",
              },
            ],
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await adapter.listTags(
        "projects/my-project/locations/us-central1/repositories/my-repo",
      );

      expect(result).toHaveLength(1);
      expect(result[0].tag).toBe("latest");
      expect(result[0].digest).toBe("sha256:abc");
    });

    it("should return empty array when no tags exist", async () => {
      (httpService.get as Mock).mockReturnValueOnce(
        of({
          data: { tags: [] },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await adapter.listTags(
        "projects/my-project/locations/us-central1/repositories/my-repo",
      );

      expect(result).toEqual([]);
    });

    it("should handle missing tags field in API response", async () => {
      // Covers: L154 (data.tags ?? [])
      (httpService.get as Mock).mockReturnValueOnce(
        of({
          data: {},
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await adapter.listTags(
        "projects/my-project/locations/us-central1/repositories/my-repo",
      );

      expect(result).toEqual([]);
    });

    it("should return undefined digest when version field is absent", async () => {
      // Covers: L156 (t.version ?? undefined)
      (httpService.get as Mock).mockReturnValueOnce(
        of({
          data: {
            tags: [
              {
                name: "projects/my-project/locations/us-central1/repositories/my-repo/packages/my-app/tags/v1.0",
                version: null,
              },
            ],
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await adapter.listTags(
        "projects/my-project/locations/us-central1/repositories/my-repo",
      );

      expect(result[0].digest).toBeUndefined();
    });
  });

  describe("getManifest()", () => {
    it("should return manifest for a specific version", async () => {
      (httpService.get as Mock).mockReturnValueOnce(
        of({
          data: {
            name: "projects/my-project/locations/us-central1/repositories/my-repo/packages/my-app/versions/sha256:abc",
            createTime: "2024-01-01T00:00:00Z",
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await adapter.getManifest(
        "projects/my-project/locations/us-central1/repositories/my-repo",
        "sha256:abc",
      );

      expect(result.digest).toBe(
        "projects/my-project/locations/us-central1/repositories/my-repo/packages/my-app/versions/sha256:abc",
      );
      expect(result.tags).toContain("sha256:abc");
    });

    it("should return undefined pushedAt when createTime is absent", async () => {
      // Covers: L172 (createTime falsy → undefined)
      (httpService.get as Mock).mockReturnValueOnce(
        of({
          data: {
            name: "projects/my-project/locations/us-central1/repositories/my-repo/packages/my-app/versions/sha256:abc",
            createTime: null,
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await adapter.getManifest(
        "projects/my-project/locations/us-central1/repositories/my-repo",
        "sha256:abc",
      );

      expect(result.pushedAt).toBeUndefined();
    });

    it("should use explicit mediaType when metadata provides one", async () => {
      // Covers: L170 left side (data.metadata?.mediaType is defined)
      (httpService.get as Mock).mockReturnValueOnce(
        of({
          data: {
            name: "projects/my-project/locations/us-central1/repositories/my-repo/packages/my-app/versions/sha256:abc",
            createTime: "2024-01-01T00:00:00Z",
            metadata: {
              mediaType: "application/vnd.docker.distribution.manifest.v2+json",
            },
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await adapter.getManifest(
        "projects/my-project/locations/us-central1/repositories/my-repo",
        "sha256:abc",
      );

      expect(result.mediaType).toBe(
        "application/vnd.docker.distribution.manifest.v2+json",
      );
    });
  });

  describe("getScanResults()", () => {
    it("should always return UNSUPPORTED", async () => {
      const result = await adapter.getScanResults("my-repo", "latest");

      expect(result).toEqual({ status: "UNSUPPORTED", vulnerabilities: [] });
    });
  });
});
