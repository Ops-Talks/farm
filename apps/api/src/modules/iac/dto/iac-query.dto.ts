import { Type } from "class-transformer";
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from "class-validator";
import { IacEngine, IacProvider } from "../entities/iac-module.entity.ts";

export class ListIacModulesQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(IacProvider)
  provider?: IacProvider;

  @IsOptional()
  @IsEnum(IacEngine)
  engine?: IacEngine;
}

export class StackRunsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
