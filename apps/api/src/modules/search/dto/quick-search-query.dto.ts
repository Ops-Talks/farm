import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsInt, IsOptional, IsString, Max, Min } from "class-validator";

export class QuickSearchQueryDto {
  @ApiProperty({ description: "Search term" })
  @IsString()
  q: string;

  @ApiPropertyOptional({
    description: "Maximum results to return (default: 10, max: 100)",
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;
}
