import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpCode,
  HttpStatus,
  Query,
  UseGuards,
  Req,
  ParseUUIDPipe,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiHeader,
  ApiBearerAuth,
} from "@nestjs/swagger";
import { DocumentationService } from "./documentation.service.ts";
import { DocumentationBuildService } from "./documentation-build.service.ts";
import { CreateDocumentationDto } from "./dto/create-documentation.dto.ts";
import { UpdateDocumentationDto } from "./dto/update-documentation.dto.ts";
import { Documentation } from "./entities/documentation.entity.ts";
import { DocumentationBuild } from "./entities/documentation-build.entity.ts";
import {
  DocumentationTreeNode,
  SearchResult,
} from "./interfaces/documentation.interfaces.ts";
import { ErrorResponseDto } from "../../common/dto/error-response.dto.ts";
import { ListDocumentationQueryDto } from "./dto/list-documentation-query.dto.ts";
import {
  DocumentationSearchQueryDto,
  DocumentationTreeQueryDto,
} from "./dto/documentation-search-query.dto.ts";
import { PaginatedResponseDto } from "../../common/dto/index.ts";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { RolesGuard } from "../../common/guards/roles.guard.ts";
import { Roles } from "../../common/decorators/roles.decorator.ts";
import { OrgRequired } from "../../common/decorators/org-required.decorator.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";

/**
 * Controller for managing technical documentation.
 */
@ApiTags("Documentation")
@ApiBearerAuth()
@ApiHeader({
  name: "X-Organization-Id",
  required: true,
  description:
    "Organization context — all resources are scoped to this organization.",
})
@OrgRequired()
@UseGuards(OrgRequiredGuard, RolesGuard)
@Controller("docs")
@ApiResponse({
  status: HttpStatus.BAD_REQUEST,
  description: "Bad Request - Validation failed.",
  type: ErrorResponseDto,
})
@ApiResponse({
  status: HttpStatus.UNAUTHORIZED,
  description: "Unauthorized - Authentication token is missing or invalid.",
  type: ErrorResponseDto,
})
@ApiResponse({
  status: HttpStatus.FORBIDDEN,
  description:
    "Forbidden - User does not have sufficient permissions or X-Organization-Id header is missing.",
  type: ErrorResponseDto,
})
@ApiResponse({
  status: HttpStatus.INTERNAL_SERVER_ERROR,
  description: "Internal Server Error.",
  type: ErrorResponseDto,
})
export class DocumentationController {
  constructor(
    private readonly documentationService: DocumentationService,
    private readonly documentationBuildService: DocumentationBuildService,
  ) {}

  /**
   * Creates a new documentation entry.
   * @param createDocumentationDto - The data for the new documentation entry
   * @returns The created documentation entry
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles("admin")
  @ApiOperation({ summary: "Create a new documentation entry" })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Documentation successfully created.",
    type: Documentation,
  })
  async create(
    @Body() createDocumentationDto: CreateDocumentationDto,
    @Req() req: RequestWithOrg,
  ): Promise<Documentation> {
    return await this.documentationService.create(
      createDocumentationDto,
      req.organizationId,
    );
  }

  /**
   * Retrieves all documentation entries, optionally filtered by component.
   * @param query - Query params including optional componentId filter
   * @param req - The incoming request carrying the resolved organization ID
   * @returns A paginated list of documentation entries
   */
  @Get()
  @ApiOperation({ summary: "List all documentation entries" })
  @ApiQuery({
    name: "componentId",
    required: false,
    description: "Filter docs by component UUID",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Return documentation list.",
    type: PaginatedResponseDto,
  })
  async findAll(
    @Query() query: ListDocumentationQueryDto,
    @Req() req: RequestWithOrg,
  ): Promise<PaginatedResponseDto<Documentation>> {
    const organizationId = req.organizationId;
    const [data, total] = await this.documentationService.findAll(
      query.skip,
      query.take,
      query.componentId,
      organizationId,
    );
    return new PaginatedResponseDto(
      data,
      total,
      query.skip ?? 0,
      query.take ?? 20,
    );
  }

  /**
   * Searches documentation entries by title.
   * @param q - The search query string
   * @param componentId - Optional component ID to scope the search
   * @returns Array of search results with relevance scores
   */
  @Get("search")
  @ApiOperation({ summary: "Search documentation by title" })
  @ApiQuery({ name: "q", description: "Search query string" })
  @ApiQuery({
    name: "componentId",
    required: false,
    description: "Scope search to a specific component",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Search results with relevance scores.",
    type: [SearchResult],
  })
  async search(
    @Query() query: DocumentationSearchQueryDto,
  ): Promise<SearchResult[]> {
    return await this.documentationService.search(query.q, query.componentId);
  }

  /**
   * Returns a navigation tree for documentation entries of a component.
   * @param componentId - The UUID of the component
   * @returns Hierarchical tree of documentation entries
   */
  @Get("tree")
  @ApiOperation({ summary: "Get documentation navigation tree" })
  @ApiQuery({
    name: "componentId",
    description: "The component UUID to build the tree for",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Documentation navigation tree.",
    type: [DocumentationTreeNode],
  })
  async getTree(
    @Query() query: DocumentationTreeQueryDto,
  ): Promise<DocumentationTreeNode[]> {
    return await this.documentationService.buildTree(query.componentId);
  }

  /**
   * Returns the full build history for a component, ordered most-recent first.
   * @param componentId - The UUID of the component
   * @returns Array of documentation build records
   */
  @Get("builds/:componentId")
  @ApiOperation({ summary: "Get build history for a component" })
  @ApiParam({ name: "componentId", description: "Component UUID" })
  @ApiResponse({ status: 200, type: [DocumentationBuild] })
  async getBuilds(
    @Param("componentId", new ParseUUIDPipe()) componentId: string,
  ): Promise<DocumentationBuild[]> {
    return this.documentationBuildService.findByComponent(componentId);
  }

  /**
   * Returns all ready documentation builds for a component sorted by date descending.
   * The first element represents the latest build and is used as the default selection.
   * @param componentId - The UUID of the component
   * @returns Array of ready build records, most recent first
   */
  @Get(":componentId/versions")
  @ApiOperation({
    summary:
      "List ready documentation builds for a component sorted by date desc",
  })
  @ApiParam({ name: "componentId", description: "Component UUID" })
  @ApiResponse({ status: 200, type: [DocumentationBuild] })
  async getVersions(
    @Param("componentId", new ParseUUIDPipe()) componentId: string,
  ): Promise<DocumentationBuild[]> {
    return this.documentationBuildService.findVersions(componentId);
  }

  /**
   * Retrieves a single documentation entry by ID.
   * @param id - The UUID of the documentation entry
   * @returns The documentation entry with the specified ID
   */
  @Get(":id")
  @ApiOperation({ summary: "Get documentation metadata by ID" })
  @ApiParam({ name: "id", description: "The UUID of the documentation" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Documentation metadata found.",
    type: Documentation,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  async findOne(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithOrg,
  ): Promise<Documentation> {
    return await this.documentationService.findOne(id, req.organizationId);
  }

  /**
   * Fetches and returns the raw Markdown content for a documentation entry.
   * @param id - The UUID of the documentation entry
   * @returns The raw Markdown content
   */
  @Get(":id/content")
  @ApiOperation({ summary: "Get raw Markdown content by ID" })
  @ApiParam({ name: "id", description: "The UUID of the documentation" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Markdown content successfully fetched.",
    content: { "text/markdown": { schema: { type: "string" } } },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  async getContent(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithOrg,
  ): Promise<string> {
    return await this.documentationService.getContent(id, req.organizationId);
  }

  /**
   * Fetches Markdown content, renders it to HTML, and sanitizes the output.
   * @param id - The UUID of the documentation entry
   * @returns Sanitized HTML content
   */
  @Get(":id/rendered")
  @ApiOperation({ summary: "Get rendered HTML content by ID" })
  @ApiParam({ name: "id", description: "The UUID of the documentation" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Rendered and sanitized HTML content.",
    content: { "text/html": { schema: { type: "string" } } },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  async getRendered(
    @Param("id", new ParseUUIDPipe()) id: string,
  ): Promise<string> {
    return await this.documentationService.renderContent(id);
  }

  /**
   * Updates an existing documentation entry.
   * @param id - The UUID of the documentation entry to update
   * @param updateDocumentationDto - Fields to update
   * @returns The updated documentation entry
   */
  @Patch(":id")
  @Roles("admin")
  @ApiOperation({ summary: "Update documentation metadata" })
  @ApiParam({ name: "id", description: "The UUID of the documentation" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Documentation successfully updated.",
    type: Documentation,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  async update(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() updateDocumentationDto: UpdateDocumentationDto,
    @Req() req: RequestWithOrg,
  ): Promise<Documentation> {
    return await this.documentationService.update(
      id,
      updateDocumentationDto,
      req.organizationId,
    );
  }

  /**
   * Removes a documentation entry.
   * @param id - The UUID of the documentation entry to remove
   */
  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles("admin")
  @ApiOperation({ summary: "Delete documentation" })
  @ApiParam({ name: "id", description: "The UUID of the documentation" })
  @ApiResponse({ status: 204, description: "Document deleted" })
  @ApiResponse({ status: HttpStatus.NO_CONTENT, description: "Deleted." })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  async remove(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithOrg,
  ): Promise<void> {
    await this.documentationService.remove(id, req.organizationId);
  }
}
