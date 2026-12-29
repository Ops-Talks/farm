import { IsEnum, IsOptional } from "class-validator";
import { VulnerabilitySeverity } from "../enums/vulnerability-severity.enum.ts";

export class ListVulnerabilitiesQueryDto {
  @IsOptional()
  @IsEnum(VulnerabilitySeverity)
  severity?: VulnerabilitySeverity;
}
