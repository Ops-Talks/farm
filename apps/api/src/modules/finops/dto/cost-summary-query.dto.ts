import { Type } from "class-transformer";
import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsInt, IsOptional, Max, Min } from "class-validator";

/**
 * Query parameters for the platform-wide cost summary endpoint.
 */
export class CostSummaryQueryDto {
  @ApiPropertyOptional({
    description: "Maximum number of results (default: 10, max: 100)",
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
