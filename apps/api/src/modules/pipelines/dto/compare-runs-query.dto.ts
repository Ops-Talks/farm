import { ApiProperty } from "@nestjs/swagger";
import { IsUUID } from "class-validator";

export class CompareRunsQueryDto {
  @ApiProperty({ description: "UUID of the first pipeline run" })
  @IsUUID()
  a: string;

  @ApiProperty({ description: "UUID of the second pipeline run" })
  @IsUUID()
  b: string;
}
