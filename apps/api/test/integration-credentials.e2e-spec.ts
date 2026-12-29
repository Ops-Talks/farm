import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { App } from "supertest/types";
import { Repository } from "typeorm";
import { getRepositoryToken } from "@nestjs/typeorm";
import { ConfigService } from "@nestjs/config";
import { createE2EApp, registerAndLogin } from "./helpers/e2e-setup.ts";
import {
  IntegrationCredential,
  IntegrationType,
} from "../src/modules/integrations/entities/integration-credential.entity.ts";
import { CredentialCryptoService } from "../src/common/crypto/credential-crypto.service.ts";

interface CredentialResponse {
  id: string;
  orgId: string | null;
  type: IntegrationType;
  name: string;
  encryptedValue: string;
  encryptionKeyVersion: number;
}

describe("Integration credentials encryption (e2e)", () => {
  let app: INestApplication<App>;
  let token: string;
  let organizationId: string;

  beforeAll(async () => {
    app = await createE2EApp();
    const auth = await registerAndLogin(app, {
      username: "cred_e2e_user",
      email: "cred_e2e@test.com",
    });
    token = auth.token;
    organizationId = auth.organizationId;
  });

  afterAll(async () => {
    await app.close();
  });

  it("encrypts a credential with the dedicated key and records its version", async () => {
    const plainValue = JSON.stringify({
      token: "api-token-secret",
      url: "https://argocd.example.com",
    });

    const createRes = await request(app.getHttpServer())
      .post("/api/v1/integrations/credentials")
      .set("Authorization", `Bearer ${token}`)
      .set("X-Organization-Id", organizationId)
      .send({
        type: IntegrationType.ARGOCD,
        name: "e2e-argocd",
        plainValue,
      })
      .expect(201);

    const created = createRes.body as CredentialResponse;
    expect(created.encryptedValue).toMatch(/^v1:/);
    expect(created.encryptedValue).not.toContain(plainValue);
    expect(created.encryptionKeyVersion).toBe(1);

    const repo = app.get<Repository<IntegrationCredential>>(
      getRepositoryToken(IntegrationCredential),
    );
    const stored = await repo.findOne({ where: { id: created.id } });
    expect(stored).not.toBeNull();
    expect(stored!.encryptionKeyVersion).toBe(1);
    expect(stored!.encryptedValue).toBe(created.encryptedValue);

    const cryptoService = app.get(CredentialCryptoService);
    expect(
      cryptoService.decrypt(
        stored!.encryptedValue,
        stored!.encryptionKeyVersion,
      ),
    ).toBe(plainValue);
  });

  it("does not depend on the current JWT_SECRET for decryption", async () => {
    const plainValue = JSON.stringify({ token: "jwt-independent-secret" });
    const createRes = await request(app.getHttpServer())
      .post("/api/v1/integrations/credentials")
      .set("Authorization", `Bearer ${token}`)
      .set("X-Organization-Id", organizationId)
      .send({
        type: IntegrationType.GITHUB_ACTIONS,
        name: "e2e-github-actions",
        plainValue,
      })
      .expect(201);

    const created = createRes.body as CredentialResponse;
    const encryptionKey = process.env.CREDENTIAL_ENCRYPTION_KEY;
    expect(encryptionKey).toBeDefined();

    const cryptoWithDifferentJwtSecret = new CredentialCryptoService({
      get: (key: string) => {
        if (key === "credentials.encryptionKey") return encryptionKey;
        if (key === "credentials.activeVersion") return 1;
        if (key === "auth.jwtSecret") {
          return "a-completely-different-jwt-secret-after-rotation";
        }
        return undefined;
      },
    } as unknown as ConfigService);

    expect(
      cryptoWithDifferentJwtSecret.decrypt(
        created.encryptedValue,
        created.encryptionKeyVersion,
      ),
    ).toBe(plainValue);
  });
});
