import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsEnum, IsOptional, IsString, IsUUID } from "class-validator";
import { ScorecardLevel } from "../entities/scorecard-result.entity.ts";

export class ListScorecardsQueryDto {
  @ApiPropertyOptional({
    description: "Filter results by maturity level",
    enum: ScorecardLevel,
  })
  @IsOptional()
  @IsEnum(ScorecardLevel)
  level?: ScorecardLevel;

  @ApiPropertyOptional({ description: "Filter results by component kind" })
  @IsOptional()
  @IsString()
  kind?: string;

  @ApiPropertyOptional({ description: "Filter results by owning team UUID" })
  @IsOptional()
  @IsUUID()
  teamId?: string;
}
