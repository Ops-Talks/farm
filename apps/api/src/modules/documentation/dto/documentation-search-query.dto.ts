import { IsOptional, IsString, IsUUID } from "class-validator";

export class DocumentationSearchQueryDto {
  @IsString()
  q: string;

  @IsOptional()
  @IsUUID()
  componentId?: string;
}

export class DocumentationTreeQueryDto {
  @IsUUID()
  componentId: string;
}
