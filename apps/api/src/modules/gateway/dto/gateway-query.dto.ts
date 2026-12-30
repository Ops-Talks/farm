import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsUUID } from "class-validator";

export class GatewayRoutesQueryDto {
  @ApiPropertyOptional({
    description: "Filter routes by catalog component UUID",
  })
  @IsOptional()
  @IsUUID()
  componentId?: string;
}

export class GatewayHealthQueryDto {
  @ApiPropertyOptional({
    description: "Filter health checks by API spec UUID",
  })
  @IsOptional()
  @IsUUID()
  apiSpecId?: string;
}
