import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  ParseUUIDPipe,
  Delete,
  HttpCode,
  HttpStatus,
  UseGuards,
  Req,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiHeader,
} from "@nestjs/swagger";
import { IntegrationCredentialService } from "./integration-credential.service.ts";
import { CreateIntegrationCredentialDto } from "./dto/create-integration-credential.dto.ts";
import { UpdateIntegrationCredentialDto } from "./dto/update-integration-credential.dto.ts";
import { IntegrationCredential } from "./entities/integration-credential.entity.ts";
import { OrgRequired } from "../../common/decorators/org-required.decorator.ts";
import { RequiresPermission } from "../../common/decorators/requires-permission.decorator.ts";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { PermissionGuard } from "../../common/guards/permission.guard.ts";
import { Permission } from "../../common/rbac/permissions.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";
import { ErrorResponseDto } from "../../common/dto/error-response.dto.ts";

/**
 * Controller for managing organization-scoped integration credentials.
 * CRUD operations on encrypted CI/CD integration secrets.
 */
@ApiTags("Integration Credentials")
@ApiBearerAuth()
@ApiHeader({
  name: "X-Organization-Id",
  required: true,
  description:
    "Organization context — all resources are scoped to this organization.",
})
@OrgRequired()
@UseGuards(OrgRequiredGuard, PermissionGuard)
@Controller("integrations/credentials")
@ApiResponse({
  status: HttpStatus.UNAUTHORIZED,
  description: "Unauthorized - Authentication token is missing or invalid.",
  type: ErrorResponseDto,
})
@ApiResponse({
  status: HttpStatus.FORBIDDEN,
  description:
    "Forbidden - Insufficient permissions or missing organization context.",
  type: ErrorResponseDto,
})
export class IntegrationCredentialController {
  constructor(
    private readonly credentialService: IntegrationCredentialService,
  ) {}

  /**
   * Creates a new integration credential for the resolved organization.
   * The plain-text value is encrypted before persisting.
   */
  @Post()
  @RequiresPermission(Permission.INTEGRATION_CREDENTIAL_MANAGE)
  @ApiOperation({ summary: "Create a new integration credential" })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Credential created successfully.",
    type: IntegrationCredential,
  })
  async create(
    @Body() dto: CreateIntegrationCredentialDto,
    @Req() req: RequestWithOrg,
  ): Promise<IntegrationCredential> {
    return this.credentialService.create(dto, req.organizationId!);
  }

  /**
   * Returns all integration credentials for the resolved organization.
   */
  @Get()
  @RequiresPermission(Permission.INTEGRATION_CREDENTIAL_READ)
  @ApiOperation({ summary: "List all integration credentials" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns credentials scoped to the organization.",
    type: [IntegrationCredential],
  })
  async findAll(@Req() req: RequestWithOrg): Promise<IntegrationCredential[]> {
    return this.credentialService.findAll(req.organizationId!);
  }

  /**
   * Returns a single integration credential by id within the resolved organization.
   */
  @Get(":id")
  @RequiresPermission(Permission.INTEGRATION_CREDENTIAL_READ)
  @ApiOperation({ summary: "Get a single integration credential" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns the credential.",
    type: IntegrationCredential,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Credential not found.",
    type: ErrorResponseDto,
  })
  async findOne(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithOrg,
  ): Promise<IntegrationCredential> {
    return this.credentialService.findOne(id, req.organizationId!);
  }

  /**
   * Updates an existing integration credential within the resolved organization.
   */
  @Patch(":id")
  @RequiresPermission(Permission.INTEGRATION_CREDENTIAL_MANAGE)
  @ApiOperation({ summary: "Update an integration credential" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Credential updated successfully.",
    type: IntegrationCredential,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Credential not found.",
    type: ErrorResponseDto,
  })
  async update(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateIntegrationCredentialDto,
    @Req() req: RequestWithOrg,
  ): Promise<IntegrationCredential> {
    return this.credentialService.update(id, req.organizationId!, dto);
  }

  /**
   * Deletes an integration credential within the resolved organization.
   */
  @Delete(":id")
  @RequiresPermission(Permission.INTEGRATION_CREDENTIAL_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Delete an integration credential" })
  @ApiResponse({ status: 204, description: "Integration credential deleted" })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Credential not found.",
    type: ErrorResponseDto,
  })
  async remove(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithOrg,
  ): Promise<void> {
    return this.credentialService.remove(id, req.organizationId!);
  }
}
