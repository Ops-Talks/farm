import { CatalogModule } from "./modules/catalog/catalog.module.ts";
import { DocumentationModule } from "./modules/documentation/documentation.module.ts";
import { AuthModule } from "./modules/auth/auth.module.ts";
import { EnvironmentsModule } from "./modules/environments/environments.module.ts";
import { TeamsModule } from "./modules/teams/teams.module.ts";
import { AuditLogModule } from "./modules/audit-log/audit-log.module.ts";
import { OrganizationModule } from "./modules/organization/organization.module.ts";
import { PipelinesModule } from "./modules/pipelines/pipelines.module.ts";
import { AlertingModule } from "./modules/alerting/alerting.module.ts";
import { IntegrationsModule } from "./modules/integrations/integrations.module.ts";
import { KubernetesModule } from "./modules/kubernetes/kubernetes.module.ts";
import { AnalyticsModule } from "./modules/analytics/analytics.module.ts";
import { HelmModule } from "./modules/helm/helm.module.ts";
import { CloudModule } from "./modules/cloud/cloud.module.ts";
import { TagPolicyModule } from "./modules/tag-policy/tag-policy.module.ts";
import { IstioModule } from "./modules/istio/istio.module.ts";
import { LinkerdModule } from "./modules/linkerd/linkerd.module.ts";
import { ApiSpecsModule } from "./modules/api-specs/api-specs.module.ts";
import { GatewayModule } from "./modules/gateway/gateway.module.ts";
import { RegistryModule } from "./modules/registry/registry.module.ts";
import { SloModule } from "./modules/slo/slo.module.ts";
import { IncidentModule } from "./modules/incident/incident.module.ts";
import { DashboardModule } from "./modules/dashboard/dashboard.module.ts";
import { ServiceTemplateModule } from "./modules/service-template/service-template.module.ts";
import { EnvironmentRequestModule } from "./modules/environment-request/environment-request.module.ts";
import { FinOpsModule } from "./modules/finops/finops.module.ts";
import { FeaturesModule } from "./modules/features/features.module.ts";
import { SearchModule } from "./modules/search/search.module.ts";
import { SetupModule } from "./modules/setup/setup.module.ts";
import { OpaModule } from "./modules/opa/opa.module.ts";
import { IacModule } from "./modules/iac/iac.module.ts";
import { ElasticsearchModule } from "./modules/elasticsearch/elasticsearch.module.ts";
import { ElasticsearchIndexModule } from "./modules/elasticsearch-index/elasticsearch-index.module.ts";
import { ScorecardsModule } from "./modules/scorecards/scorecards.module.ts";

/**
 * Full list of domain feature modules used by the HTTP API.
 * Shared with the plugin manager so plugin metadata is registered once.
 */
export const CORE_FEATURE_MODULES = [
  CatalogModule,
  DocumentationModule,
  AuthModule,
  EnvironmentsModule,
  TeamsModule,
  AuditLogModule,
  OrganizationModule,
  PipelinesModule,
  AlertingModule,
  IntegrationsModule,
  KubernetesModule,
  AnalyticsModule,
  HelmModule,
  CloudModule,
  TagPolicyModule,
  IstioModule,
  LinkerdModule,
  ApiSpecsModule,
  GatewayModule,
  RegistryModule,
  SloModule,
  IncidentModule,
  DashboardModule,
  ServiceTemplateModule,
  EnvironmentRequestModule,
  FinOpsModule,
  FeaturesModule,
  SearchModule,
  SetupModule,
  OpaModule,
  IacModule,
  ElasticsearchModule,
  ElasticsearchIndexModule,
  ScorecardsModule,
];

/**
 * Domain modules required by the background worker process. Includes every
 * module that owns a BullMQ processor or cron scheduler plus their service
 * dependencies.
 */
export const WORKER_FEATURE_MODULES = [
  CatalogModule,
  DocumentationModule,
  AuthModule,
  OrganizationModule,
  PipelinesModule,
  KubernetesModule,
  TagPolicyModule,
  GatewayModule,
  RegistryModule,
  FinOpsModule,
  ScorecardsModule,
];
