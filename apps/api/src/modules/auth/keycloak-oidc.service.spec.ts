import { vi } from "vitest";
import type { Mock } from "vitest";
// ---------------------------------------------------------------------------
// Mock passport-openidconnect so the module loads in ESM mode.
// We capture the verify callback to exercise it directly in tests.
// ---------------------------------------------------------------------------

let capturedVerifyCallback: ((...args: unknown[]) => unknown) | undefined;

vi.mock("passport-openidconnect", () => {
  const MockStrategy = vi.fn().mockImplementation(function (
    _options: unknown,
    verify: (...args: unknown[]) => unknown,
  ) {
    capturedVerifyCallback = verify;
    return { name: "keycloak" };
  });
  return { default: MockStrategy };
});
import { Test, TestingModule } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { ConfigService } from "@nestjs/config";
import { KeycloakOidcService } from "./keycloak-oidc.service.ts";
import { CredentialCryptoService } from "../../common/crypto/credential-crypto.service.ts";
import {
  IntegrationCredential,
  IntegrationType,
} from "../integrations/entities/integration-credential.entity.ts";
import { AuthService } from "./auth.service.ts";

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const TEST_ENCRYPTION_KEY = "11".repeat(32);

const cryptoService = new CredentialCryptoService({
  get: (key: string) => {
    if (key === "credentials.encryptionKey") return TEST_ENCRYPTION_KEY;
    if (key === "credentials.activeVersion") return 1;
    return undefined;
  },
} as unknown as ConfigService);

const mockKeycloakPayload = {
  keycloakUrl: "https://keycloak.example.com",
  realm: "myrealm",
  clientId: "farm-client",
  clientSecret: "s3cr3t",
};

const validEncryptedValue = cryptoService.encrypt(
  JSON.stringify(mockKeycloakPayload),
).encryptedValue;

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

describe("KeycloakOidcService", () => {
  let service: KeycloakOidcService;
  let mockCredentialRepo: { findOne: Mock };
  let mockAuthService: { findOrCreateOAuthUser: Mock };
  let mockConfigService: { get: Mock };

  beforeEach(async () => {
    capturedVerifyCallback = undefined;

    mockCredentialRepo = { findOne: vi.fn() };
    mockAuthService = { findOrCreateOAuthUser: vi.fn() };
    mockConfigService = {
      get: vi.fn().mockImplementation((key: string) => {
        if (key === "app.url") return "http://localhost:3000";
        return undefined;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KeycloakOidcService,
        {
          provide: getRepositoryToken(IntegrationCredential),
          useValue: mockCredentialRepo,
        },
        { provide: AuthService, useValue: mockAuthService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: CredentialCryptoService, useValue: cryptoService },
      ],
    }).compile();

    service = module.get<KeycloakOidcService>(KeycloakOidcService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  // ---------------------------------------------------------------------------
  // getStrategyForOrg — no credential
  // ---------------------------------------------------------------------------

  describe("getStrategyForOrg — no credential stored", () => {
    it("returns null when no Keycloak credential exists for the org", async () => {
      mockCredentialRepo.findOne.mockResolvedValue(null);

      const strategy = await service.getStrategyForOrg("org-no-cred");

      expect(strategy).toBeNull();
      expect(mockCredentialRepo.findOne).toHaveBeenCalledWith({
        where: { orgId: "org-no-cred", type: IntegrationType.KEYCLOAK },
        order: { createdAt: "DESC" },
      });
    });
  });

  // ---------------------------------------------------------------------------
  // getStrategyForOrg — decrypt error
  // ---------------------------------------------------------------------------

  describe("getStrategyForOrg — decryption fails", () => {
    it("returns null when the stored credential cannot be decrypted", async () => {
      mockCredentialRepo.findOne.mockResolvedValue({
        id: "cred-1",
        orgId: "org-1",
        type: IntegrationType.KEYCLOAK,
        encryptedValue: "not-valid-base64-gcm-data",
        encryptionKeyVersion: 1,
      });

      const strategy = await service.getStrategyForOrg("org-1");

      expect(strategy).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // getStrategyForOrg — happy path (strategy returned)
  // ---------------------------------------------------------------------------

  describe("getStrategyForOrg — valid credential", () => {
    it("returns a Strategy instance when the credential is valid", async () => {
      mockCredentialRepo.findOne.mockResolvedValue({
        id: "cred-1",
        orgId: "org-1",
        type: IntegrationType.KEYCLOAK,
        encryptedValue: validEncryptedValue,
        encryptionKeyVersion: 1,
      });

      const strategy = await service.getStrategyForOrg("org-1");

      expect(strategy).not.toBeNull();
      expect(capturedVerifyCallback).toBeDefined();
    });

    it("builds callbackURL from app.url when configured", async () => {
      mockCredentialRepo.findOne.mockResolvedValue({
        id: "cred-1",
        orgId: "org-1",
        type: IntegrationType.KEYCLOAK,
        encryptedValue: validEncryptedValue,
        encryptionKeyVersion: 1,
      });

      // Verify the Strategy mock was called (which internally uses app.url).
      await service.getStrategyForOrg("org-1");
      const { default: StrategyMock } = await vi.importMock<{
        default: Mock;
      }>("passport-openidconnect");
      const callArgs = StrategyMock.mock.calls.at(-1) as [
        { callbackURL: string },
        unknown,
      ];
      expect(callArgs[0].callbackURL).toContain(
        "http://localhost:3000/api/v1/auth/keycloak/callback",
      );
    });

    it("builds callbackURL from port when app.url is not configured", async () => {
      mockConfigService.get.mockImplementation((key: string) => {
        if (key === "app.url") return ""; // falsy → fall back to port
        if (key === "port") return 4000;
        return undefined;
      });

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          KeycloakOidcService,
          {
            provide: getRepositoryToken(IntegrationCredential),
            useValue: mockCredentialRepo,
          },
          { provide: AuthService, useValue: mockAuthService },
          { provide: ConfigService, useValue: mockConfigService },
          { provide: CredentialCryptoService, useValue: cryptoService },
        ],
      }).compile();

      const svc = module.get<KeycloakOidcService>(KeycloakOidcService);

      mockCredentialRepo.findOne.mockResolvedValue({
        id: "cred-2",
        orgId: "org-2",
        type: IntegrationType.KEYCLOAK,
        encryptedValue: validEncryptedValue,
        encryptionKeyVersion: 1,
      });

      await svc.getStrategyForOrg("org-2");

      const { default: StrategyMock } = await vi.importMock<{
        default: Mock;
      }>("passport-openidconnect");
      const callArgs = StrategyMock.mock.calls.at(-1) as [
        { callbackURL: string },
        unknown,
      ];
      expect(callArgs[0].callbackURL).toContain("localhost:4000");
    });

    it("defaults to port 3000 when neither app.url nor port are configured", async () => {
      mockConfigService.get.mockImplementation(() => {
        return undefined; // app.url and port both undefined
      });

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          KeycloakOidcService,
          {
            provide: getRepositoryToken(IntegrationCredential),
            useValue: mockCredentialRepo,
          },
          { provide: AuthService, useValue: mockAuthService },
          { provide: ConfigService, useValue: mockConfigService },
          { provide: CredentialCryptoService, useValue: cryptoService },
        ],
      }).compile();

      const svc = module.get<KeycloakOidcService>(KeycloakOidcService);

      mockCredentialRepo.findOne.mockResolvedValue({
        id: "cred-3",
        orgId: "org-3",
        type: IntegrationType.KEYCLOAK,
        encryptedValue: validEncryptedValue,
        encryptionKeyVersion: 1,
      });

      await svc.getStrategyForOrg("org-3");

      const { default: StrategyMock } = await vi.importMock<{
        default: Mock;
      }>("passport-openidconnect");
      const callArgs = StrategyMock.mock.calls.at(-1) as [
        { callbackURL: string },
        unknown,
      ];
      expect(callArgs[0].callbackURL).toContain("localhost:3000");
    });
  });

  // ---------------------------------------------------------------------------
  // Verify callback — success path
  // ---------------------------------------------------------------------------

  describe("verify callback — success path", () => {
    it("calls done(null, user) when findOrCreateOAuthUser resolves", async () => {
      mockCredentialRepo.findOne.mockResolvedValue({
        id: "cred-1",
        orgId: "org-1",
        type: IntegrationType.KEYCLOAK,
        encryptedValue: validEncryptedValue,
        encryptionKeyVersion: 1,
      });

      const mockUser = { id: "user-1", email: "alice@example.com" };
      mockAuthService.findOrCreateOAuthUser.mockResolvedValue({
        user: mockUser,
        token: "jwt",
        refreshToken: "refresh",
      });

      await service.getStrategyForOrg("org-1");

      expect(capturedVerifyCallback).toBeDefined();

      const done = vi.fn();
      const profile = {
        id: "keycloak-id-1",
        emails: [{ value: "alice@example.com" }],
        displayName: "Alice",
      };

      await capturedVerifyCallback!("issuer", profile, done);

      // Allow the promise to settle.
      await new Promise<void>((r) => setImmediate(r));

      expect(mockAuthService.findOrCreateOAuthUser).toHaveBeenCalledWith(
        "keycloak",
        "keycloak-id-1",
        { email: "alice@example.com", displayName: "Alice" },
      );
      expect(done).toHaveBeenCalledWith(null, mockUser);
    });

    it("derives email from profile id when emails array is absent", async () => {
      mockCredentialRepo.findOne.mockResolvedValue({
        id: "cred-1",
        orgId: "org-1",
        type: IntegrationType.KEYCLOAK,
        encryptedValue: validEncryptedValue,
        encryptionKeyVersion: 1,
      });

      mockAuthService.findOrCreateOAuthUser.mockResolvedValue({
        user: { id: "user-2" },
        token: "jwt",
        refreshToken: "refresh",
      });

      await service.getStrategyForOrg("org-1");

      const done = vi.fn();
      const profile = {
        id: "bare-id",
        emails: undefined,
        displayName: undefined,
      };

      await capturedVerifyCallback!("issuer", profile, done);
      await new Promise<void>((r) => setImmediate(r));

      expect(mockAuthService.findOrCreateOAuthUser).toHaveBeenCalledWith(
        "keycloak",
        "bare-id",
        {
          email: "bare-id@keycloak.oauth",
          displayName: "bare-id",
        },
      );
    });
  });

  // ---------------------------------------------------------------------------
  // Verify callback — error path
  // ---------------------------------------------------------------------------

  describe("verify callback — error path", () => {
    it("calls done(error) when findOrCreateOAuthUser rejects with an Error", async () => {
      mockCredentialRepo.findOne.mockResolvedValue({
        id: "cred-1",
        orgId: "org-1",
        type: IntegrationType.KEYCLOAK,
        encryptedValue: validEncryptedValue,
        encryptionKeyVersion: 1,
      });

      const thrownError = new Error("DB connection lost");
      mockAuthService.findOrCreateOAuthUser.mockRejectedValue(thrownError);

      await service.getStrategyForOrg("org-1");

      const done = vi.fn();
      const profile = {
        id: "keycloak-id-2",
        emails: [{ value: "bob@example.com" }],
        displayName: "Bob",
      };

      await capturedVerifyCallback!("issuer", profile, done);
      await new Promise<void>((r) => setImmediate(r));

      expect(done).toHaveBeenCalledWith(thrownError);
    });

    it("wraps a non-Error rejection in a new Error before calling done", async () => {
      mockCredentialRepo.findOne.mockResolvedValue({
        id: "cred-1",
        orgId: "org-1",
        type: IntegrationType.KEYCLOAK,
        encryptedValue: validEncryptedValue,
        encryptionKeyVersion: 1,
      });

      mockAuthService.findOrCreateOAuthUser.mockRejectedValue(
        "string error value",
      );

      await service.getStrategyForOrg("org-1");

      const done = vi.fn();
      const profile = {
        id: "kc-id",
        emails: [{ value: "c@example.com" }],
        displayName: "C",
      };

      await capturedVerifyCallback!("issuer", profile, done);
      await new Promise<void>((r) => setImmediate(r));

      const doneArg = (done.mock.calls[0] as [unknown])[0];
      expect(doneArg).toBeInstanceOf(Error);
      expect((doneArg as Error).message).toBe("string error value");
    });
  });
});
