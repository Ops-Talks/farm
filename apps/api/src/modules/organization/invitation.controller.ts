import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
  ParseUUIDPipe,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Request as ExpressRequest } from "express";
import { Throttle } from "@nestjs/throttler";
import { OrgRole } from "@farm/types";
import { OrgRolesGuard } from "../../common/guards/org-roles.guard.ts";
import { OrgRoles } from "../../common/decorators/org-roles.decorator.ts";
import { InvitationPreview, InvitationService } from "./invitation.service.ts";
import { CreateInvitationDto } from "./dto/create-invitation.dto.ts";
import { InvitationToken } from "./entities/invitation-token.entity.ts";
import { Public } from "../../common/decorators/public.decorator.ts";
import { ListInvitationsQueryDto } from "./dto/list-invitations-query.dto.ts";

interface AuthenticatedRequest extends ExpressRequest {
  user?: {
    userId: string;
    username: string;
    roles: string[];
  };
}

/**
 * Token-based organization invitation endpoints (Phase 37).
 * Coexists with the legacy `OrgInvitation` flow under
 * `/organizations/:id/invitations`.
 */
@ApiTags("Invitations")
@Controller("invitations")
export class InvitationController {
  constructor(private readonly invitationService: InvitationService) {}

  @Post()
  @ApiBearerAuth()
  @UseGuards(OrgRolesGuard)
  @OrgRoles(OrgRole.ADMIN)
  @Throttle({ short: { ttl: 60000, limit: 10 } })
  @ApiOperation({ summary: "Create org invitations (batch)" })
  async create(
    @Body() dto: CreateInvitationDto,
    @Request() req: AuthenticatedRequest,
  ): Promise<InvitationToken[]> {
    return this.invitationService.createInvitations(req.user!.userId, dto);
  }

  @Get()
  @ApiBearerAuth()
  @UseGuards(OrgRolesGuard)
  @OrgRoles(OrgRole.MEMBER)
  @ApiOperation({ summary: "List invitations for an organization" })
  async list(
    @Query() query: ListInvitationsQueryDto = {},
  ): Promise<InvitationToken[]> {
    const orgId = query.organizationId || query.orgId;
    if (!orgId) {
      return [];
    }
    return this.invitationService.listInvitations(orgId, query.status);
  }

  @Public()
  @Get("by-token/:token")
  @ApiOperation({
    summary: "Public preview of an invitation (no token leak in response)",
  })
  async preview(@Param("token") token: string): Promise<InvitationPreview> {
    return this.invitationService.getPreview(token);
  }

  @Public()
  @Post("by-token/:token/accept")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Accept an invitation by token" })
  async accept(
    @Param("token") token: string,
  ): Promise<{ organizationId: string; role: OrgRole; userId: string }> {
    return this.invitationService.acceptInvitation(token);
  }

  @Patch(":id/resend")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Resend an invitation email" })
  async resend(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Request() req: AuthenticatedRequest,
  ): Promise<InvitationToken> {
    return this.invitationService.resendInvitation(id, req.user!.userId);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Revoke a pending invitation" })
  async revoke(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Request() req: AuthenticatedRequest,
  ): Promise<void> {
    await this.invitationService.revokeInvitation(id, req.user!.userId);
  }
}
