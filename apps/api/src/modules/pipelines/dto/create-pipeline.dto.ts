import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsUUID,
  Length,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { PipelineStage } from "../entities/pipeline.entity.ts";

/**
 * DTO for creating a new pipeline definition.
 */
export class CreatePipelineDto {
  @ApiProperty({
    example: "deploy-to-production",
    description: "Unique pipeline name",
  })
  @IsString()
  @IsNotEmpty()
  @Length(2, 100)
  name: string;

  @ApiPropertyOptional({
    example: "Deploys the main service to production after approval",
    description: "Human-readable pipeline description",
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({
    description: "Ordered list of pipeline stages",
    example: [
      {
        id: "550e8400-e29b-41d4-a716-446655440010",
        name: "Build",
        type: "build",
        config: { command: "npm run build" },
        order: 1,
        backend: {
          provider: "github-actions",
          ref: "main",
          workflowId: "ci.yml",
        },
      },
      {
        id: "550e8400-e29b-41d4-a716-446655440011",
        name: "Approval",
        type: "approval",
        config: { requiredApprovers: 1 },
        order: 2,
      },
      {
        id: "550e8400-e29b-41d4-a716-446655440012",
        name: "Deploy",
        type: "deploy",
        config: { environment: "production" },
        order: 3,
        backend: {
          provider: "argocd",
          appName: "my-app",
          componentId: "550e8400-e29b-41d4-a716-446655440001",
          environmentId: "550e8400-e29b-41d4-a716-446655440002",
        },
      },
    ],
    type: "array",
    items: {
      type: "object",
      properties: {
        id: { type: "string" },
        name: { type: "string" },
        type: {
          type: "string",
          enum: [
            "script",
            "approval",
            "deploy",
            "notify",
            "build",
            "infracost",
          ],
        },
        config: { type: "object", additionalProperties: true },
        order: { type: "number" },
        backend: {
          type: "object",
          nullable: true,
          properties: {
            provider: {
              type: "string",
              enum: ["github-actions", "argocd", "jenkins", "circleci"],
            },
            ref: { type: "string", nullable: true },
            workflowId: { type: "string", nullable: true },
            appName: { type: "string", nullable: true },
            jobName: { type: "string", nullable: true },
            componentId: { type: "string", nullable: true },
            environmentId: { type: "string", nullable: true },
          },
        },
      },
      required: ["id", "name", "type", "config", "order"],
    },
  })
  @IsArray()
  @IsOptional()
  stages?: PipelineStage[];

  @ApiPropertyOptional({
    example: "550e8400-e29b-41d4-a716-446655440001",
    description: "Optional component UUID this pipeline is bound to",
  })
  @IsUUID()
  @IsOptional()
  componentId?: string;
}
