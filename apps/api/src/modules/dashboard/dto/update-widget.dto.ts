import { PartialType } from "@nestjs/swagger";
import { CreateWidgetDto } from "./create-widget.dto.ts";

/**
 * DTO for updating an existing dashboard widget.
 * All fields are optional.
 */
export class UpdateWidgetDto extends PartialType(CreateWidgetDto) {}
