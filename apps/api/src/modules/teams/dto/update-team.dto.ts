import { PartialType } from "@nestjs/swagger";
import { CreateTeamDto } from "./create-team.dto.ts";

/**
 * DTO for updating an existing team. All fields are optional.
 */
export class UpdateTeamDto extends PartialType(CreateTeamDto) {}
