import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsOptional, IsUUID } from "class-validator";

export class ListInvitationsQueryDto {
  @ApiPropertyOptional({
    description: "Filter invitations by organization UUID",
  })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiPropertyOptional({
    description: "Alias for organizationId (organization UUID)",
  })
  @IsOptional()
  @IsUUID()
  orgId?: string;

  @ApiPropertyOptional({
    description: "Filter by invitation status",
    enum: ["pending", "accepted", "revoked"],
  })
  @IsOptional()
  @IsIn(["pending", "accepted", "revoked"])
  status?: "pending" | "accepted" | "revoked";
}
