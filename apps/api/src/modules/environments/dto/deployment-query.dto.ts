import { IsEnum, IsOptional, IsString, IsUUID } from "class-validator";
import {
  ComponentKindGroup,
  ComponentLifecycle,
} from "../../catalog/entities/component.entity.ts";

export class DeploymentMatrixQueryDto {
  @IsOptional()
  @IsEnum(ComponentKindGroup)
  kindGroup?: ComponentKindGroup;

  @IsOptional()
  @IsString()
  owner?: string;

  @IsOptional()
  @IsEnum(ComponentLifecycle)
  lifecycle?: ComponentLifecycle;
}

export class LatestDeploymentsQueryDto {
  @IsUUID()
  componentId: string;
}
