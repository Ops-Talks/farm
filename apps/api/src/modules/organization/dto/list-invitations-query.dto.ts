import { IsIn, IsOptional, IsUUID } from "class-validator";

export class ListInvitationsQueryDto {
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @IsOptional()
  @IsUUID()
  orgId?: string;

  @IsOptional()
  @IsIn(["pending", "accepted", "revoked"])
  status?: "pending" | "accepted" | "revoked";
}
