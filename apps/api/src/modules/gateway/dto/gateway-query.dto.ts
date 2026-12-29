import { IsOptional, IsUUID } from "class-validator";

export class GatewayRoutesQueryDto {
  @IsOptional()
  @IsUUID()
  componentId?: string;
}

export class GatewayHealthQueryDto {
  @IsOptional()
  @IsUUID()
  apiSpecId?: string;
}
