import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsUUID } from "class-validator";
import { PaginationQueryDto } from "../../../common/dto/pagination-query.dto.ts";

/**
 * Query parameters for listing environments with optional organization filter.
 */
export class ListEnvironmentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: "Filter environments by organization UUID",
    example: "550e8400-e29b-41d4-a716-446655440100",
  })
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}
