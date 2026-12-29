import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { PassportModule } from "@nestjs/passport";
import { JwtModule } from "@nestjs/jwt";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { BullModule } from "@nestjs/bullmq";
import { ScheduleModule } from "@nestjs/schedule";
import { AuthController } from "./auth.controller.ts";
import { AuthService } from "./auth.service.ts";
import { UserManagementService } from "./user-management.service.ts";
import { UserManagementController } from "./user-management.controller.ts";
import { KeycloakOidcService } from "./keycloak-oidc.service.ts";
import { KeycloakSyncService } from "./keycloak-sync.service.ts";
import { KeycloakSyncProcessor } from "./keycloak-sync.processor.ts";
import { User } from "./entities/user.entity.ts";
import { PasswordReset } from "./entities/password-reset.entity.ts";
import { Organization } from "../organization/entities/organization.entity.ts";
import { UserOrganization } from "../organization/entities/user-organization.entity.ts";
import { LocalStrategy } from "./strategies/local.strategy.ts";
import { JwtStrategy } from "./strategies/jwt.strategy.ts";
import { GithubStrategy } from "./strategies/github.strategy.ts";
import { GoogleStrategy } from "./strategies/google.strategy.ts";
import { LdapAuthStrategy } from "./strategies/ldap.strategy.ts";
import { LdapAuthGuard } from "./guards/ldap-auth.guard.ts";
import { KeycloakDynamicGuard } from "./guards/keycloak-auth.guard.ts";
import { KeycloakCallbackGuard } from "./guards/keycloak-callback.guard.ts";
import { IntegrationCredential } from "../integrations/entities/integration-credential.entity.ts";
import { Team } from "../teams/entities/team.entity.ts";
import { AuditLogModule } from "../audit-log/audit-log.module.ts";
import { QUEUE_NAMES } from "../../common/queues/queue-names.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";
import { backgroundJobProviders } from "../../common/background-jobs/background-jobs.config.ts";
import { CredentialCryptoModule } from "../../common/crypto/credential-crypto.module.ts";

const isTest = process.env.NODE_ENV === "test";

/**
 * Module for authentication and user management.
 */
@Module({
  imports: [
    ConfigModule,
    CredentialCryptoModule,
    TypeOrmModule.forFeature([
      User,
      PasswordReset,
      Organization,
      UserOrganization,
      IntegrationCredential,
      Team,
    ]),
    PassportModule,
    ScheduleModule.forRoot(),
    AuditLogModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret:
          configService.get<string>("auth.jwtSecret") ??
          "super-secret-key-change-me-in-production",
        signOptions: {
          expiresIn: (configService.get<string>("auth.jwtExpiresIn") ??
            "3600s") as `${number}${"s" | "m" | "h" | "d"}`,
        },
      }),
    }),
    ...(isTest
      ? []
      : [
          BullModule.registerQueue({ name: QUEUE_NAMES.KEYCLOAK_SYNC }),
          BullModule.registerQueue({ name: QUEUE_NAMES.NOTIFICATIONS }),
        ]),
  ],
  controllers: [AuthController, UserManagementController],
  providers: [
    AuthService,
    UserManagementService,
    LocalStrategy,
    JwtStrategy,
    GithubStrategy,
    GoogleStrategy,
    LdapAuthStrategy,
    LdapAuthGuard,
    KeycloakDynamicGuard,
    KeycloakCallbackGuard,
    KeycloakOidcService,
    KeycloakSyncService,
    ...backgroundJobProviders([KeycloakSyncProcessor]),
  ],
  exports: [AuthService, UserManagementService, JwtModule],
})
export class AuthModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-auth",
    version: "1.0.0",
    description: "Authentication and authorization",
  };
}
