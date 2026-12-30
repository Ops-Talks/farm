import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsEnum, IsOptional, IsString, IsUUID } from "class-validator";
import {
  ComponentKindGroup,
  ComponentLifecycle,
} from "../../catalog/entities/component.entity.ts";

export class DeploymentMatrixQueryDto {
  @ApiPropertyOptional({
    description: "Filter components by domain group",
    enum: ComponentKindGroup,
  })
  @IsOptional()
  @IsEnum(ComponentKindGroup)
  kindGroup?: ComponentKindGroup;

  @ApiPropertyOptional({ description: "Filter components by owner" })
  @IsOptional()
  @IsString()
  owner?: string;

  @ApiPropertyOptional({
    description: "Filter components by lifecycle stage",
    enum: ComponentLifecycle,
  })
  @IsOptional()
  @IsEnum(ComponentLifecycle)
  lifecycle?: ComponentLifecycle;
}

export class LatestDeploymentsQueryDto {
  @ApiProperty({ description: "The component UUID" })
  @IsUUID()
  componentId: string;
}
