import { Controller, Get, Query, Req } from "@nestjs/common";
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
} from "@nestjs/swagger";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";
import { SearchService, QuickSearchResult } from "./search.service.ts";
import { AdvancedSearchQueryDto } from "./dto/advanced-search-query.dto.ts";
import type { AdvancedSearchResult } from "./interfaces/advanced-search-result.interface.ts";
import { QuickSearchQueryDto } from "./dto/quick-search-query.dto.ts";

/**
 * Controller exposing quick search and advanced faceted search
 * across catalog entities.
 */
@ApiTags("Search")
@ApiBearerAuth()
@ApiResponse({
  status: 401,
  description: "Unauthorized — missing or invalid JWT.",
})
@Controller("search")
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get("quick")
  @ApiOperation({
    summary:
      "Quick search across catalog, teams, docs, environments, and pipelines",
  })
  @ApiQuery({
    name: "q",
    description: "Search term (minimum 2 characters)",
    required: true,
  })
  @ApiQuery({
    name: "limit",
    description: "Maximum results to return (default 10, max 100)",
    required: false,
  })
  @ApiResponse({
    status: 200,
    description: "Array of matching results grouped by entity type",
  })
  async quickSearch(
    @Query() query: QuickSearchQueryDto,
    @Req() req?: RequestWithOrg,
  ): Promise<QuickSearchResult[]> {
    return this.searchService.quickSearch(
      query.q ?? "",
      Math.min(Math.max(query.limit ?? 10, 1), 100),
      req?.organizationId,
    );
  }

  @Get("advanced")
  @ApiOperation({
    summary: "Advanced search with facets, boost weights, and typo tolerance",
  })
  @ApiResponse({
    status: 200,
    description: "Paginated advanced search results with facet aggregations",
  })
  async advancedSearch(
    @Query() dto: AdvancedSearchQueryDto,
    @Req() req?: RequestWithOrg,
  ): Promise<AdvancedSearchResult> {
    return this.searchService.advancedSearch(dto, req?.organizationId);
  }
}
