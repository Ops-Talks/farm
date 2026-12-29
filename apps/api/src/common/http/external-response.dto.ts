import {
  IsArray,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

// ---------------------------------------------------------------------------
// Prometheus
// ---------------------------------------------------------------------------

export class PrometheusRangeSeriesDto {
  @IsOptional()
  @IsObject()
  metric?: Record<string, string>;

  @IsOptional()
  @IsArray()
  values?: unknown[];
}

export class PrometheusRangeDataDto {
  @IsOptional()
  @IsString()
  resultType?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PrometheusRangeSeriesDto)
  result?: PrometheusRangeSeriesDto[];
}

export class PrometheusApiResponse {
  @IsString()
  @IsIn(["success", "error"])
  status: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => PrometheusRangeDataDto)
  data?: PrometheusRangeDataDto;

  @IsOptional()
  @IsString()
  error?: string;
}

// ---------------------------------------------------------------------------
// Elasticsearch
// ---------------------------------------------------------------------------

export class ElasticsearchClusterHealth {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  cluster_name?: string;
}

export class ElasticsearchCatIndicesEntryDto {
  @IsOptional()
  @IsString()
  index?: string;

  @IsOptional()
  @IsString()
  health?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  "docs.count"?: string;

  @IsOptional()
  @IsString()
  "store.size"?: string;
}

// ---------------------------------------------------------------------------
// OpenCost
// ---------------------------------------------------------------------------

export class OpenCostAllocationResponse {
  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// OPA
// ---------------------------------------------------------------------------

export class OpaDataResponseDto {
  @IsOptional()
  result?: unknown;
}

// ---------------------------------------------------------------------------
// ArgoCD
// ---------------------------------------------------------------------------

export class ArgoCDApplicationDto {
  @IsObject()
  metadata: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  spec?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  status?: Record<string, unknown>;
}

export class ArgoCDApplicationsResponseDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ArgoCDApplicationDto)
  items?: ArgoCDApplicationDto[] | null;
}

export class ArgoCDSyncResponseDto {
  @IsOptional()
  @IsObject()
  operation?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// GitHub Actions
// ---------------------------------------------------------------------------

export class GitHubActionsRunDto {
  @IsNumber()
  id: number;

  @IsString()
  name: string;

  @IsString()
  status: string;

  @IsOptional()
  @IsString()
  conclusion?: string | null;

  @IsString()
  head_branch: string;

  @IsString()
  created_at: string;

  @IsString()
  updated_at: string;

  @IsString()
  html_url: string;
}

export class GitHubActionsRunsResponseDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GitHubActionsRunDto)
  workflow_runs?: GitHubActionsRunDto[] | null;
}

// ---------------------------------------------------------------------------
// Jenkins
// ---------------------------------------------------------------------------

export class JenkinsLastBuildDto {
  @IsNumber()
  number: number;

  @IsString()
  result: string;

  @IsNumber()
  timestamp: number;

  @IsNumber()
  duration: number;
}

export class JenkinsJobDto {
  @IsString()
  name: string;

  @IsString()
  url: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => JenkinsLastBuildDto)
  lastBuild?: JenkinsLastBuildDto;
}

export class JenkinsJobsResponseDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JenkinsJobDto)
  jobs?: JenkinsJobDto[] | null;
}

export class JenkinsBuildDto {
  @IsNumber()
  number: number;

  @IsString()
  result: string;

  @IsNumber()
  timestamp: number;

  @IsNumber()
  duration: number;

  @IsOptional()
  @IsString()
  url?: string;
}

export class JenkinsBuildsResponseDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JenkinsBuildDto)
  builds?: JenkinsBuildDto[] | null;
}

export class JenkinsCrumbResponseDto {
  @IsString()
  crumbRequestField: string;

  @IsString()
  crumb: string;
}

// ---------------------------------------------------------------------------
// Cloud providers (GCP / Azure)
// ---------------------------------------------------------------------------

export class GcpAssetResourceDataDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsObject()
  labels?: Record<string, string>;
}

export class GcpAssetResourceDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => GcpAssetResourceDataDto)
  data?: GcpAssetResourceDataDto;
}

export class GcpAssetDto {
  @IsString()
  name: string;

  @IsString()
  assetType: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => GcpAssetResourceDto)
  resource?: GcpAssetResourceDto;
}

export class GcpAssetsResponseDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GcpAssetDto)
  assets?: GcpAssetDto[];
}

export class GcpServicesResponseDto {
  @IsOptional()
  @IsArray()
  services?: Array<{ displayName?: string }>;
}

export class GcpSecretPayloadDto {
  @IsOptional()
  @IsString()
  data?: string;
}

export class GcpSecretResponseDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => GcpSecretPayloadDto)
  payload?: GcpSecretPayloadDto;
}

export class AzureContainerAppDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsObject()
  properties?: Record<string, unknown>;
}
