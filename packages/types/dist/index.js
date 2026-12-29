export var ComponentKind;
(function (ComponentKind) {
    ComponentKind["SERVICE"] = "service";
    ComponentKind["LIBRARY"] = "library";
    ComponentKind["WEBSITE"] = "website";
    ComponentKind["API"] = "api";
    ComponentKind["COMPONENT"] = "component";
    ComponentKind["SYSTEM"] = "system";
    ComponentKind["DOMAIN"] = "domain";
    ComponentKind["RESOURCE"] = "resource";
    ComponentKind["PIPELINE"] = "pipeline";
    ComponentKind["QUEUE"] = "queue";
    ComponentKind["DATABASE"] = "database";
    ComponentKind["STORAGE"] = "storage";
    ComponentKind["CLUSTER"] = "cluster";
    ComponentKind["NETWORK"] = "network";
    ComponentKind["DATASET"] = "dataset";
    ComponentKind["DATA_PIPELINE"] = "data-pipeline";
    ComponentKind["ML_MODEL"] = "ml-model";
    ComponentKind["SECRET"] = "secret";
    ComponentKind["POLICY"] = "policy";
    ComponentKind["CERTIFICATE"] = "certificate";
})(ComponentKind || (ComponentKind = {}));
export var ComponentLifecycle;
(function (ComponentLifecycle) {
    ComponentLifecycle["PLANNED"] = "planned";
    ComponentLifecycle["EXPERIMENTAL"] = "experimental";
    ComponentLifecycle["PRODUCTION"] = "production";
    ComponentLifecycle["DEPRECATED"] = "deprecated";
    ComponentLifecycle["DECOMMISSIONED"] = "decommissioned";
})(ComponentLifecycle || (ComponentLifecycle = {}));
export var ComponentKindGroup;
(function (ComponentKindGroup) {
    ComponentKindGroup["DEV"] = "dev";
    ComponentKindGroup["INFRA"] = "infra";
    ComponentKindGroup["DATA"] = "data";
    ComponentKindGroup["SECURITY"] = "security";
})(ComponentKindGroup || (ComponentKindGroup = {}));
export var DeploymentStatus;
(function (DeploymentStatus) {
    DeploymentStatus["PENDING"] = "pending";
    DeploymentStatus["IN_PROGRESS"] = "in_progress";
    DeploymentStatus["SUCCEEDED"] = "succeeded";
    DeploymentStatus["FAILED"] = "failed";
    DeploymentStatus["ROLLED_BACK"] = "rolled_back";
})(DeploymentStatus || (DeploymentStatus = {}));
export var EnvironmentType;
(function (EnvironmentType) {
    EnvironmentType["DEVELOPMENT"] = "development";
    EnvironmentType["STAGING"] = "staging";
    EnvironmentType["PRODUCTION"] = "production";
    EnvironmentType["SANDBOX"] = "sandbox";
})(EnvironmentType || (EnvironmentType = {}));
export var TeamType;
(function (TeamType) {
    TeamType["DEV"] = "dev";
    TeamType["INFRA"] = "infra";
    TeamType["SECURITY"] = "security";
    TeamType["DATA"] = "data";
    TeamType["PLATFORM"] = "platform";
    TeamType["OTHER"] = "other";
})(TeamType || (TeamType = {}));
export var FarmEvent;
(function (FarmEvent) {
    FarmEvent["COMPONENT_CREATED"] = "component.created";
    FarmEvent["COMPONENT_UPDATED"] = "component.updated";
    FarmEvent["COMPONENT_DELETED"] = "component.deleted";
    FarmEvent["DEPLOYMENT_CREATED"] = "deployment.created";
    FarmEvent["DEPLOYMENT_UPDATED"] = "deployment.updated";
    FarmEvent["PIPELINE_RUN_UPDATED"] = "pipeline.run.updated";
    FarmEvent["PIPELINE_LOG"] = "pipeline.log";
    FarmEvent["AUDIT_LOG_CREATED"] = "audit-log.created";
    // FinOps (Phase 19)
    FarmEvent["COST_ACTUAL_BUDGET_EXCEEDED"] = "cost:actual-budget-exceeded";
})(FarmEvent || (FarmEvent = {}));
/**
 * Represents the lifecycle status of a pipeline run.
 */
export var PipelineRunStatus;
(function (PipelineRunStatus) {
    PipelineRunStatus["QUEUED"] = "queued";
    PipelineRunStatus["RUNNING"] = "running";
    PipelineRunStatus["SUCCEEDED"] = "succeeded";
    PipelineRunStatus["FAILED"] = "failed";
    PipelineRunStatus["CANCELLED"] = "cancelled";
    PipelineRunStatus["WAITING_APPROVAL"] = "waiting_approval";
})(PipelineRunStatus || (PipelineRunStatus = {}));
/**
 * Represents the role a user holds within an organization.
 * OWNER has full control, ADMIN can manage resources, MEMBER can contribute,
 * VIEWER has read-only access (no write permissions required).
 */
export var OrgRole;
(function (OrgRole) {
    OrgRole["OWNER"] = "owner";
    OrgRole["ADMIN"] = "admin";
    OrgRole["MEMBER"] = "member";
    OrgRole["VIEWER"] = "viewer";
})(OrgRole || (OrgRole = {}));
/**
 * Fine-grained permissions that can be required on individual API endpoints.
 * Each permission string uses a resource:action convention.
 */
export var Permission;
(function (Permission) {
    Permission["CATALOG_WRITE"] = "catalog:write";
    Permission["CATALOG_DELETE"] = "catalog:delete";
    Permission["PIPELINE_TRIGGER"] = "pipeline:trigger";
    Permission["PIPELINE_DELETE"] = "pipeline:delete";
    Permission["ENVIRONMENT_WRITE"] = "environment:write";
    Permission["TEAM_MANAGE"] = "team:manage";
    Permission["ORG_MANAGE"] = "org:manage";
    Permission["IAC_WRITE"] = "iac:write";
    Permission["CLOUD_READ"] = "cloud:read";
    Permission["CLOUD_MANAGE"] = "cloud:manage";
    Permission["ALERTING_READ"] = "alerting:read";
    Permission["ALERTING_WRITE"] = "alerting:write";
    Permission["INTEGRATION_READ"] = "integration:read";
    Permission["INTEGRATION_WRITE"] = "integration:write";
    Permission["INTEGRATION_CREDENTIAL_READ"] = "integration-credential:read";
    Permission["INTEGRATION_CREDENTIAL_MANAGE"] = "integration-credential:manage";
    Permission["KUBERNETES_READ"] = "kubernetes:read";
    Permission["KUBERNETES_MANAGE"] = "kubernetes:manage";
    Permission["ANALYTICS_READ"] = "analytics:read";
})(Permission || (Permission = {}));
const READ_PERMISSIONS = [
    Permission.CLOUD_READ,
    Permission.ALERTING_READ,
    Permission.INTEGRATION_READ,
    Permission.INTEGRATION_CREDENTIAL_READ,
    Permission.KUBERNETES_READ,
    Permission.ANALYTICS_READ,
];
const MEMBER_PERMISSIONS = [
    ...READ_PERMISSIONS,
    Permission.CATALOG_WRITE,
    Permission.PIPELINE_TRIGGER,
    Permission.ENVIRONMENT_WRITE,
    Permission.IAC_WRITE,
];
const ADMIN_PERMISSIONS = [
    ...MEMBER_PERMISSIONS,
    Permission.CATALOG_DELETE,
    Permission.PIPELINE_DELETE,
    Permission.TEAM_MANAGE,
    Permission.CLOUD_MANAGE,
    Permission.ALERTING_WRITE,
    Permission.INTEGRATION_WRITE,
    Permission.INTEGRATION_CREDENTIAL_MANAGE,
    Permission.KUBERNETES_MANAGE,
];
/**
 * Statically maps each OrgRole to the set of permissions it grants.
 * Higher roles accumulate all permissions of lower roles.
 *
 * - viewer:  read-only permissions across organization-scoped modules
 * - member:  can create/update catalog entries, trigger pipelines,
 *            update environments, and modify IaC resources
 * - admin:   member permissions plus delete/team/cloud/alerting/integration management
 * - owner:   every defined permission, including org-level management
 */
export const RolePermissions = {
    [OrgRole.VIEWER]: [...READ_PERMISSIONS],
    [OrgRole.MEMBER]: MEMBER_PERMISSIONS,
    [OrgRole.ADMIN]: ADMIN_PERMISSIONS,
    [OrgRole.OWNER]: Object.values(Permission),
};
//# sourceMappingURL=index.js.map