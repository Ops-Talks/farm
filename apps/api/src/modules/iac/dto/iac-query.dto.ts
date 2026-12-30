import { Type } from "class-transformer";
import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from "class-validator";
import { IacEngine, IacProvider } from "../entities/iac-module.entity.ts";

export class ListIacModulesQueryDto {
  @ApiPropertyOptional({ description: "Search IaC modules by name" })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: "Filter by IaC provider",
    enum: IacProvider,
  })
  @IsOptional()
  @IsEnum(IacProvider)
  provider?: IacProvider;

  @ApiPropertyOptional({ description: "Filter by IaC engine", enum: IacEngine })
  @IsOptional()
  @IsEnum(IacEngine)
  engine?: IacEngine;
}

export class StackRunsQueryDto {
  @ApiPropertyOptional({
    description: "Page number (default: 1)",
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: "Maximum number of runs (default: 20, max: 100)",
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
