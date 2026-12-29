import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import {
  IntegrationCredential,
  IntegrationType,
} from "./entities/integration-credential.entity.ts";
import { CreateIntegrationCredentialDto } from "./dto/create-integration-credential.dto.ts";
import { UpdateIntegrationCredentialDto } from "./dto/update-integration-credential.dto.ts";
import { CredentialCryptoService } from "../../common/crypto/credential-crypto.service.ts";

/**
 * Service for managing encrypted integration credentials.
 * Encryption is delegated to CredentialCryptoService (AES-256-GCM with
 * dedicated versioned keys); JWT_SECRET is not used for new encryptions.
 */
@Injectable()
export class IntegrationCredentialService {
  private readonly logger = new Logger(IntegrationCredentialService.name);

  constructor(
    @InjectRepository(IntegrationCredential)
    private readonly credentialRepository: Repository<IntegrationCredential>,
    private readonly credentialCryptoService: CredentialCryptoService,
  ) {}

  /**
   * Creates and persists a new integration credential scoped to the organization.
   * The plainValue is encrypted before storage.
   */
  async create(
    dto: CreateIntegrationCredentialDto,
    orgId: string,
  ): Promise<IntegrationCredential> {
    const { encryptedValue, keyVersion } = this.credentialCryptoService.encrypt(
      dto.plainValue,
    );
    const credential = this.credentialRepository.create({
      orgId,
      type: dto.type,
      name: dto.name,
      encryptedValue,
      encryptionKeyVersion: keyVersion,
      metadata: dto.metadata ?? null,
    });
    this.logger.log(
      `Creating integration credential: type=${dto.type} name=${dto.name}`,
    );
    return this.credentialRepository.save(credential);
  }

  /**
   * Returns all credentials scoped to the given organization.
   */
  async findAll(orgId: string): Promise<IntegrationCredential[]> {
    return this.credentialRepository.find({
      where: { orgId },
      order: { createdAt: "DESC" },
    });
  }

  /**
   * Returns a single credential by id within the given organization.
   * @throws NotFoundException if no matching credential is found
   */
  async findOne(id: string, orgId: string): Promise<IntegrationCredential> {
    const credential = await this.credentialRepository.findOne({
      where: { id, orgId },
    });
    if (!credential) {
      throw new NotFoundException(
        `Integration credential with id "${id}" not found`,
      );
    }
    return credential;
  }

  /**
   * Finds the first credential of a given type for an organization.
   * Used by integration services to resolve their active credential.
   */
  async findByType(
    orgId: string,
    type: IntegrationType,
  ): Promise<IntegrationCredential | null> {
    return this.credentialRepository.findOne({
      where: { orgId, type },
      order: { createdAt: "DESC" },
    });
  }

  /**
   * Updates an existing credential scoped to the organization.
   * If plainValue is provided it is re-encrypted before saving.
   * @throws NotFoundException if no matching credential is found
   */
  async update(
    id: string,
    orgId: string,
    dto: UpdateIntegrationCredentialDto,
  ): Promise<IntegrationCredential> {
    const credential = await this.findOne(id, orgId);

    if (dto.name !== undefined) credential.name = dto.name;
    if (dto.metadata !== undefined) credential.metadata = dto.metadata;
    if (dto.plainValue !== undefined) {
      const { encryptedValue, keyVersion } =
        this.credentialCryptoService.encrypt(dto.plainValue);
      credential.encryptedValue = encryptedValue;
      credential.encryptionKeyVersion = keyVersion;
    }

    this.logger.log(`Updating integration credential id=${id}`);
    return this.credentialRepository.save(credential);
  }

  /**
   * Removes a credential by id within the organization.
   * @throws NotFoundException if no matching credential is found
   */
  async remove(id: string, orgId: string): Promise<void> {
    const credential = await this.findOne(id, orgId);
    await this.credentialRepository.remove(credential);
    this.logger.log(`Removed integration credential id=${id}`);
  }

  /**
   * Decrypts a stored encrypted credential value.
   *
   * @param encryptedValue - Stored prefixed or legacy encrypted payload
   * @param keyVersion - Optional key version recorded on the credential row
   * @returns The original plain-text value
   */
  decrypt(encryptedValue: string, keyVersion?: number | null): string {
    return this.credentialCryptoService.decrypt(encryptedValue, keyVersion);
  }

  /**
   * Encrypts a plain-text credential value using the active key version.
   *
   * @param plainValue - Plain-text value to encrypt
   * @returns Prefixed encrypted payload (v<version>:<base64(iv || tag || ciphertext)>)
   */
  encrypt(plainValue: string): string {
    return this.credentialCryptoService.encrypt(plainValue).encryptedValue;
  }
}
