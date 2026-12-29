import { IsIn, IsOptional } from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";

/**
 * DTO for requesting cloud resource discovery.
 */
export class DiscoverResourcesDto {
  @ApiPropertyOptional({
    enum: ["aws", "gcp", "azure"],
    description: "Cloud provider to discover resources from",
  })
  @IsOptional()
  @IsIn(["aws", "gcp", "azure"])
  provider?: "aws" | "gcp" | "azure";
}
