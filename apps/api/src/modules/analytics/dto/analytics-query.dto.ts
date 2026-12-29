import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from "class-validator";

export enum AnalyticsReport {
  CATALOG = "catalog",
  DORA = "dora",
  USAGE = "usage",
}

/**
 * Query parameters shared by analytics endpoints.
 */
export class AnalyticsQueryDto {
  @ApiPropertyOptional({
    description: "Number of days to look back (default: 30)",
    example: 30,
    minimum: 1,
    maximum: 365,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number = 30;

  @ApiPropertyOptional({ description: "Filter metrics by component UUID" })
  @IsOptional()
  @IsUUID()
  componentId?: string;

  @ApiPropertyOptional({ description: "Filter metrics by environment UUID" })
  @IsOptional()
  @IsUUID()
  environmentId?: string;
}

/**
 * Query parameters for the CSV analytics export endpoint.
 */
export class ExportAnalyticsQueryDto extends AnalyticsQueryDto {
  @ApiProperty({
    description: "The type of report to export",
    enum: AnalyticsReport,
  })
  @IsEnum(AnalyticsReport)
  report!: AnalyticsReport;
}
