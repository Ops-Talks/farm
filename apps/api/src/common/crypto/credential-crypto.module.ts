import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { CredentialCryptoService } from "./credential-crypto.service.ts";

/**
 * Provides the shared credential encryption service to feature modules.
 */
@Module({
  imports: [ConfigModule],
  providers: [CredentialCryptoService],
  exports: [CredentialCryptoService],
})
export class CredentialCryptoModule {}
