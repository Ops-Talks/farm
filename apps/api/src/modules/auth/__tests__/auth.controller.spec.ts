import { vi } from "vitest";
import type { Mock } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { getQueueToken } from "@nestjs/bullmq";
import { ConfigService } from "@nestjs/config";
import { AuthController } from "../auth.controller.ts";
import { AuthService } from "../auth.service.ts";
import { KeycloakOidcService } from "../keycloak-oidc.service.ts";
import { QUEUE_NAMES } from "../../../common/queues/queue-names.ts";
import { LoginDto } from "../dto/login.dto.ts";

const mockAuthService = {
  login: vi.fn(),
  refresh: vi.fn(),
  findAll: vi.fn(),
  findOrCreateOAuthUser: vi.fn(),
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
  changePassword: vi.fn(),
};

const mockKeycloakOidcService = {
  getStrategyForOrg: vi.fn(),
};

const mockKeycloakSyncQueue = {
  add: vi.fn(),
};

const mockConfigService = {
  get: vi.fn(),
};

describe("AuthController", () => {
  let controller: AuthController;
  let service: typeof mockAuthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        {
          provide: KeycloakOidcService,
          useValue: mockKeycloakOidcService,
        },
        { provide: ConfigService, useValue: mockConfigService },
        {
          provide: getQueueToken(QUEUE_NAMES.KEYCLOAK_SYNC),
          useValue: mockKeycloakSyncQueue,
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    service = module.get(AuthService);
    vi.clearAllMocks();
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  it("login should return token and user", async () => {
    const dto: LoginDto = { username: "u", password: "p" };
    const result = {
      user: { id: "1" },
      token: "t",
      refreshToken: "rt",
    };
    service.login.mockResolvedValue(result);
    expect(await controller.login(dto)).toEqual(result);
  });

  it("findAll should return users", async () => {
    service.findAll.mockResolvedValue([{ id: "1" }]);
    expect(await controller.findAll()).toEqual([{ id: "1" }]);
  });

  describe("getProfile", () => {
    it("should return the user profile for the authenticated user", async () => {
      const mockUser = {
        id: "u1",
        username: "alice",
        email: "alice@example.com",
      };
      service.getProfile.mockResolvedValue(mockUser);

      const mockReq = { user: { userId: "u1" } };
      const result = await controller.getProfile(mockReq as never);

      expect(result).toEqual(mockUser);
      expect(service.getProfile).toHaveBeenCalledWith("u1");
    });
  });

  describe("updateProfile", () => {
    it("should update and return the user profile", async () => {
      const mockUser = {
        id: "u1",
        username: "alice",
        email: "new@example.com",
      };
      service.updateProfile.mockResolvedValue(mockUser);

      const mockReq = { user: { userId: "u1" } };
      const dto = { email: "new@example.com", firstName: "Alice" };
      const result = await controller.updateProfile(mockReq as never, dto);

      expect(result).toEqual(mockUser);
      expect(service.updateProfile).toHaveBeenCalledWith("u1", dto);
    });
  });

  describe("changePassword", () => {
    it("should call authService.changePassword with user id and dto", async () => {
      service.changePassword.mockResolvedValue(undefined);

      const mockReq = { user: { userId: "u1" } };
      const dto = {
        currentPassword: "old",
        newPassword: "new123456",
        confirmPassword: "new123456",
      };
      await controller.changePassword(mockReq as never, dto);

      expect(service.changePassword).toHaveBeenCalledWith("u1", dto);
    });
  });

  describe("refresh", () => {
    it("should call authService.refresh with username and refreshToken", async () => {
      const result = { token: "new-token", refreshToken: "new-refresh" };
      service.refresh.mockResolvedValue(result);
      const response = await controller.refresh({
        username: "user",
        refreshToken: "old-rt",
      });
      expect(response).toEqual(result);
      expect(service.refresh).toHaveBeenCalledWith("user", "old-rt");
    });
  });

  describe("githubCallback", () => {
    it("should call findOrCreateOAuthUser and return json with token", async () => {
      const mockResult = {
        user: { id: "u1" },
        token: "tok",
        refreshToken: "rt",
      };
      service.findOrCreateOAuthUser.mockResolvedValue(mockResult);

      const mockReq = {
        user: {
          oauthProviderId: "gh-123",
          email: "e@test.com",
          displayName: "Test",
          username: "test",
        },
      };
      const mockRes = { json: vi.fn() };

      await controller.githubCallback(mockReq as never, mockRes as never);

      expect(service.findOrCreateOAuthUser).toHaveBeenCalledWith(
        "github",
        "gh-123",
        expect.objectContaining({ email: "e@test.com" }),
      );
      expect(mockRes.json).toHaveBeenCalledWith({
        user: mockResult.user,
        token: "tok",
        refreshToken: "rt",
      });
    });
  });

  describe("googleCallback", () => {
    it("should call findOrCreateOAuthUser and return json with token", async () => {
      const mockResult = {
        user: { id: "u2" },
        token: "tok2",
        refreshToken: "rt2",
      };
      service.findOrCreateOAuthUser.mockResolvedValue(mockResult);

      const mockReq = {
        user: {
          oauthProviderId: "gg-456",
          email: "g@test.com",
          displayName: "Google User",
        },
      };
      const mockRes = { json: vi.fn() };

      await controller.googleCallback(mockReq as never, mockRes as never);

      expect(service.findOrCreateOAuthUser).toHaveBeenCalledWith(
        "google",
        "gg-456",
        expect.objectContaining({ email: "g@test.com" }),
      );
      expect(mockRes.json).toHaveBeenCalledWith({
        user: mockResult.user,
        token: "tok2",
        refreshToken: "rt2",
      });
    });
  });

  describe("keycloakAuth", () => {
    it("should be a defined method on the controller", () => {
      expect(typeof controller.keycloakAuth).toBe("function");
    });
  });

  describe("keycloakCallback", () => {
    it("should be a defined method on the controller", () => {
      expect(typeof controller.keycloakCallback).toBe("function");
    });
  });

  describe("triggerKeycloakSync", () => {
    it("should enqueue a sync job and return queued=true", async () => {
      mockKeycloakSyncQueue.add.mockResolvedValue({});
      const result = await controller.triggerKeycloakSync("org-1");
      expect(result).toEqual({ queued: true });
      expect(mockKeycloakSyncQueue.add).toHaveBeenCalledWith("sync-org", {
        orgId: "org-1",
      });
    });

    it("should return queued=true even when keycloakSyncQueue is null", async () => {
      const module: TestingModule = await Test.createTestingModule({
        controllers: [AuthController],
        providers: [
          { provide: AuthService, useValue: mockAuthService },
          { provide: KeycloakOidcService, useValue: mockKeycloakOidcService },
          { provide: ConfigService, useValue: mockConfigService },
          // Queue is intentionally omitted to simulate null optional dependency.
        ],
      }).compile();

      const ctrl = module.get<AuthController>(AuthController);
      const result = await ctrl.triggerKeycloakSync("org-no-queue");
      expect(result).toEqual({ queued: true });
    });
  });
});

// ---------------------------------------------------------------------------
// FARM-S313 / FARM-S314 — LDAP login and providers endpoint
// These tests run in an isolated module that provides ConfigService.
// ---------------------------------------------------------------------------

describe("AuthController — LDAP and providers (with ConfigService)", () => {
  let controller: AuthController;
  let mockConfig: { get: Mock };
  let localMockAuthService: typeof mockAuthService & {
    generateTokensForUser: Mock;
  };

  beforeEach(async () => {
    mockConfig = { get: vi.fn().mockReturnValue("") };

    localMockAuthService = {
      login: vi.fn(),
      refresh: vi.fn(),
      findAll: vi.fn(),
      findOrCreateOAuthUser: vi.fn(),
      getProfile: vi.fn(),
      updateProfile: vi.fn(),
      changePassword: vi.fn(),
      generateTokensForUser: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: localMockAuthService },
        { provide: KeycloakOidcService, useValue: mockKeycloakOidcService },
        { provide: ConfigService, useValue: mockConfig },
        {
          provide: getQueueToken(QUEUE_NAMES.KEYCLOAK_SYNC),
          useValue: mockKeycloakSyncQueue,
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    vi.clearAllMocks();
  });

  describe("getProviders", () => {
    it('should return ["local", "keycloak"] when no OAuth env vars are set', () => {
      mockConfig.get.mockReturnValue("");
      const result = controller.getProviders();
      expect(result.providers).toEqual(["local", "keycloak"]);
    });

    it('should include "github" when GITHUB client ID is configured', () => {
      mockConfig.get.mockImplementation((key: string) => {
        if (key === "oauth.github.clientId") return "gh-client-id";
        return "";
      });
      const result = controller.getProviders();
      expect(result.providers).toContain("github");
      expect(result.providers).not.toContain("google");
      expect(result.providers).not.toContain("ldap");
    });

    it('should include "google" and "ldap" when those are configured', () => {
      mockConfig.get.mockImplementation((key: string) => {
        if (key === "oauth.google.clientId") return "goog-client-id";
        if (key === "ldap.url") return "ldap://localhost:389";
        return "";
      });
      const result = controller.getProviders();
      expect(result.providers).toContain("google");
      expect(result.providers).toContain("ldap");
      expect(result.providers).not.toContain("github");
    });
  });

  describe("ldapLogin", () => {
    it("should return generateTokensForUser result when LDAP is configured", async () => {
      const mockUser = {
        id: "u1",
        username: "jdoe",
        email: "jdoe@ldap.local",
      };
      const tokenResult = {
        user: mockUser,
        token: "ldap-jwt",
        refreshToken: "ldap-rt",
      };
      mockConfig.get.mockImplementation((key: string) => {
        if (key === "ldap.url") return "ldap://localhost:389";
        return "";
      });
      localMockAuthService.generateTokensForUser.mockResolvedValue(tokenResult);

      const req = { user: mockUser } as never;
      const result = await controller.ldapLogin(req);

      expect(localMockAuthService.generateTokensForUser).toHaveBeenCalledWith(
        mockUser,
      );
      expect(result).toEqual(tokenResult);
    });
  });
});
