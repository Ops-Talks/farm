import { IsIn, IsInt, IsOptional, Max, Min } from "class-validator";
import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

/**
 * DTO for requesting cloud cost data.
 */
export class CloudCostDto {
  @ApiPropertyOptional({
    enum: ["aws", "gcp", "azure"],
    description: "Cloud provider to fetch cost data from",
  })
  @IsOptional()
  @IsIn(["aws", "gcp", "azure"])
  provider?: "aws" | "gcp" | "azure";

  @ApiPropertyOptional({
    description:
      "Number of days to include in the cost report (1-365, default 30)",
    default: 30,
    minimum: 1,
    maximum: 365,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;
}

/**
 * A single cost entry for an environment / component.
 */
export class CloudCostEntry {
  @ApiProperty({ description: "Environment name derived from tags" })
  environment: string;

  @ApiPropertyOptional({ description: "Component name derived from tags" })
  component?: string;

  @ApiProperty({ description: "Cost amount" })
  cost: number;

  @ApiProperty({ description: "ISO 4217 currency code, e.g. USD" })
  currency: string;
}
