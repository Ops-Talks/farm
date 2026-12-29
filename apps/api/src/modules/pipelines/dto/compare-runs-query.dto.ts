import { IsUUID } from "class-validator";

export class CompareRunsQueryDto {
  @IsUUID()
  a: string;

  @IsUUID()
  b: string;
}
