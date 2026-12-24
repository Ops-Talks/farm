import { Global, Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import { OrganizationService } from "./organization.service.ts";
import { OrganizationController } from "./organization.controller.ts";
import { InvitationsController } from "./invitations.controller.ts";
import { InvitationController } from "./invitation.controller.ts";
import { InvitationService } from "./invitation.service.ts";
import { Organization } from "./entities/organization.entity.ts";
import { UserOrganization } from "./entities/user-organization.entity.ts";
import { User } from "../auth/entities/user.entity.ts";
import { OrgInvitation } from "./entities/org-invitation.entity.ts";
import { InvitationToken } from "./entities/invitation-token.entity.ts";
import { OrgRolesGuard } from "../../common/guards/org-roles.guard.ts";
import { PermissionGuard } from "../../common/guards/permission.guard.ts";
import { AuditLogModule } from "../audit-log/audit-log.module.ts";
import { QUEUE_NAMES } from "../../common/queues/queue-names.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

const isTest = process.env.NODE_ENV === "test";

/**
 * Module for managing organizations and multi-tenant data isolation.
 */
@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Organization,
      UserOrganization,
      User,
      OrgInvitation,
      InvitationToken,
    ]),
    AuditLogModule,
    ...(isTest
      ? []
      : [BullModule.registerQueue({ name: QUEUE_NAMES.NOTIFICATIONS })]),
  ],
  controllers: [
    OrganizationController,
    InvitationsController,
    InvitationController,
  ],
  providers: [
    OrganizationService,
    InvitationService,
    OrgRolesGuard,
    PermissionGuard,
  ],
  exports: [
    OrganizationService,
    InvitationService,
    OrgRolesGuard,
    PermissionGuard,
    TypeOrmModule,
  ],
})
export class OrganizationModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-organization",
    version: "1.0.0",
    description: "Organization and multi-tenant management",
  };
}
