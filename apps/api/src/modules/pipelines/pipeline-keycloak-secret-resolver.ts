import { Logger, Optional } from "@nestjs/common";
import { firstValueFrom } from "rxjs";
import { InjectRepository } from "@nestjs/typeorm";
import { HttpCircuitBreakerService } from "../../common/http/http-circuit-breaker.service.ts";
import { Repository } from "typeorm";
import {
  IntegrationCredential,
  IntegrationType,
} from "../integrations/entities/integration-credential.entity.ts";
import { CredentialCryptoService } from "../../common/crypto/credential-crypto.service.ts";

/**
 * Cached token entry used by the Keycloak secret resolver.
 */
interface CachedToken {
  token: string;
  /** Unix timestamp (ms) after which the token must be refreshed. */
  expiresAt: number;
}

/**
 * Token response from a Keycloak token endpoint.
 */
interface TokenResponse {
  access_token: string;
  expires_in: number;
}

/**
 * Decrypted Keycloak credential stored in IntegrationCredential.
 */
interface KeycloakCredentialPayload {
  keycloakUrl: string;
  realm: string;
  clientId: string;
  clientSecret: string;
}

/**
 * Resolves keycloak:// stage config URIs to short-lived Keycloak access tokens
 * and decrypts stored integration credentials.
 */
export class PipelineKeycloakSecretResolver {
  private readonly logger = new Logger("PipelineProcessor");
  private readonly keycloakTokenCache = new Map<string, CachedToken>();

  constructor(
    private readonly httpCircuitBreaker: HttpCircuitBreakerService,
    @Optional()
    @InjectRepository(IntegrationCredential)
    private readonly credentialRepository?: Repository<IntegrationCredential>,
    @Optional()
    private readonly credentialCryptoService?: CredentialCryptoService,
  ) {}

  /**
   * Resolves a single `keycloak://{realm}/{clientId}` URI to an access token.
   *
   * The token is cached in memory until 30 seconds before its expiry to avoid
   * unnecessary round-trips to the Keycloak token endpoint.
   *
   * @param uri - A string of the form `keycloak://{realm}/{clientId}`
   * @param orgId - Organization UUID used to look up the credential
   * @returns The access_token string
   */
  async resolveKeycloakSecret(uri: string, orgId: string): Promise<string> {
    // Parse: keycloak://{realm}/{clientId}
    const withoutScheme = uri.replace(/^keycloak:\/\//, "");
    const slashIdx = withoutScheme.indexOf("/");
    const realm =
      slashIdx !== -1 ? withoutScheme.slice(0, slashIdx) : withoutScheme;
    const clientId = slashIdx !== -1 ? withoutScheme.slice(slashIdx + 1) : "";

    const cacheKey = `${orgId}:${realm}:${clientId}`;
    const cached = this.keycloakTokenCache.get(cacheKey);

    if (cached && Date.now() < cached.expiresAt) {
      return cached.token;
    }

    if (!this.credentialRepository) {
      throw new Error(
        "IntegrationCredential repository not available in PipelineProcessor",
      );
    }

    // Load the org's Keycloak credential.
    const credential = await this.credentialRepository.findOne({
      where: { orgId, type: IntegrationType.KEYCLOAK },
      order: { createdAt: "DESC" },
    });

    if (!credential) {
      throw new Error(
        `No Keycloak credential found for org ${orgId} — cannot resolve ${uri}`,
      );
    }

    if (!this.credentialCryptoService) {
      throw new Error(
        "CredentialCryptoService not available in PipelineProcessor",
      );
    }

    const payload = JSON.parse(
      this.credentialCryptoService.decrypt(
        credential.encryptedValue,
        credential.encryptionKeyVersion,
      ),
    ) as KeycloakCredentialPayload;

    const tokenUrl = `${payload.keycloakUrl}/realms/${realm}/protocol/openid-connect/token`;

    const body = new URLSearchParams({
      grant_type: "client_credentials",
      client_id: clientId || payload.clientId,
      client_secret: payload.clientSecret,
    });

    const response = await firstValueFrom(
      this.httpCircuitBreaker.post<TokenResponse>(
        "pipeline",
        tokenUrl,
        body.toString(),
        {
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          validateStatus: () => true,
        },
      ),
    );

    if (response.status >= 400) {
      throw new Error(
        `Keycloak token request failed for ${uri}: ` +
          `${response.status} ${response.statusText}`,
      );
    }

    const data = response.data;
    const expiresInMs = (data.expires_in - 30) * 1000;

    this.keycloakTokenCache.set(cacheKey, {
      token: data.access_token,
      expiresAt: Date.now() + expiresInMs,
    });

    return data.access_token;
  }
}
