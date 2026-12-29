import { IsEnum, IsOptional, IsString, IsUUID } from "class-validator";
import { ScorecardLevel } from "../entities/scorecard-result.entity.ts";

export class ListScorecardsQueryDto {
  @IsOptional()
  @IsEnum(ScorecardLevel)
  level?: ScorecardLevel;

  @IsOptional()
  @IsString()
  kind?: string;

  @IsOptional()
  @IsUUID()
  teamId?: string;
}
