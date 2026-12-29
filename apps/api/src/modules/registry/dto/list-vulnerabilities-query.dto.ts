import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsEnum, IsOptional } from "class-validator";
import { VulnerabilitySeverity } from "../enums/vulnerability-severity.enum.ts";

export class ListVulnerabilitiesQueryDto {
  @ApiPropertyOptional({
    description: "Filter vulnerabilities by severity",
    enum: VulnerabilitySeverity,
  })
  @IsOptional()
  @IsEnum(VulnerabilitySeverity)
  severity?: VulnerabilitySeverity;
}
