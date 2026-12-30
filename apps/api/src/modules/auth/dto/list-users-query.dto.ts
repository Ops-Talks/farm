import { Type } from "class-transformer";
import { ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from "class-validator";
import { OrgRole } from "@farm/types";

/**
 * Query parameters for the user list endpoint.
 */
export class ListUsersQueryDto {
  @ApiPropertyOptional({ description: "Filter users by organization UUID" })
  @IsOptional()
  @IsUUID()
  orgId?: string;

  @ApiPropertyOptional({
    description: "Search by username, email, or display name",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: "Filter by organization role",
    enum: OrgRole,
  })
  @IsOptional()
  @IsEnum(OrgRole)
  role?: OrgRole;

  @ApiPropertyOptional({ description: "Page number (default: 1)", minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({
    description: "Page size (default: 25, max: 100)",
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
