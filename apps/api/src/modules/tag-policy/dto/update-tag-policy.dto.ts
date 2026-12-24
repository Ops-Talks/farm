import { PartialType } from "@nestjs/swagger";
import { CreateTagPolicyDto } from "./create-tag-policy.dto.ts";

/**
 * DTO for partially updating an existing tag governance policy.
 * All fields from CreateTagPolicyDto are optional.
 */
export class UpdateTagPolicyDto extends PartialType(CreateTagPolicyDto) {}
