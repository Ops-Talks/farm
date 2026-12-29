import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, IsUUID } from "class-validator";

export class DocumentationSearchQueryDto {
  @ApiProperty({ description: "Search query string" })
  @IsString()
  q: string;

  @ApiPropertyOptional({
    description: "Scope search to a specific component UUID",
  })
  @IsOptional()
  @IsUUID()
  componentId?: string;
}

export class DocumentationTreeQueryDto {
  @ApiProperty({ description: "The component UUID to build the tree for" })
  @IsUUID()
  componentId: string;
}
