export enum ComponentKind {
  SERVICE = "service",
  LIBRARY = "library",
  WEBSITE = "website",
  API = "api",
  COMPONENT = "component",
  SYSTEM = "system",
  DOMAIN = "domain",
  RESOURCE = "resource",
  PIPELINE = "pipeline",
  QUEUE = "queue",
  DATABASE = "database",
  STORAGE = "storage",
  CLUSTER = "cluster",
  NETWORK = "network",
  DATASET = "dataset",
  DATA_PIPELINE = "data-pipeline",
  ML_MODEL = "ml-model",
  SECRET = "secret",
  POLICY = "policy",
  CERTIFICATE = "certificate",
}

export enum ComponentLifecycle {
  PLANNED = "planned",
  EXPERIMENTAL = "experimental",
  PRODUCTION = "production",
  DEPRECATED = "deprecated",
  DECOMMISSIONED = "decommissioned",
}

export enum ComponentKindGroup {
  DEV = "dev",
  INFRA = "infra",
  DATA = "data",
  SECURITY = "security",
}

export enum DeploymentStatus {
  PENDING = "pending",
  IN_PROGRESS = "in_progress",
  SUCCEEDED = "succeeded",
  FAILED = "failed",
  ROLLED_BACK = "rolled_back",
}

export enum EnvironmentType {
  DEVELOPMENT = "development",
  STAGING = "staging",
  PRODUCTION = "production",
  SANDBOX = "sandbox",
}

export enum TeamType {
  DEV = "dev",
  INFRA = "infra",
  SECURITY = "security",
  DATA = "data",
  PLATFORM = "platform",
  OTHER = "other",
}

export enum FarmEvent {
  COMPONENT_CREATED = "component.created",
  COMPONENT_UPDATED = "component.updated",
  COMPONENT_DELETED = "component.deleted",
  DEPLOYMENT_CREATED = "deployment.created",
  DEPLOYMENT_UPDATED = "deployment.updated",
  PIPELINE_RUN_UPDATED = "pipeline.run.updated",
  PIPELINE_LOG = "pipeline.log",
  AUDIT_LOG_CREATED = "audit-log.created",
  // FinOps (Phase 19)
  COST_ACTUAL_BUDGET_EXCEEDED = "cost:actual-budget-exceeded",
}

/**
 * Represents the lifecycle status of a pipeline run.
 */
export enum PipelineRunStatus {
  QUEUED = "queued",
  RUNNING = "running",
  SUCCEEDED = "succeeded",
  FAILED = "failed",
  CANCELLED = "cancelled",
  WAITING_APPROVAL = "waiting_approval",
}

/**
 * Represents the role a user holds within an organization.
 * OWNER has full control, ADMIN can manage resources, MEMBER can contribute,
 * VIEWER has read-only access (no write permissions required).
 */
export enum OrgRole {
  OWNER = "owner",
  ADMIN = "admin",
  MEMBER = "member",
  VIEWER = "viewer",
}

/**
 * Fine-grained permissions that can be required on individual API endpoints.
 * Each permission string uses a resource:action convention.
 */
export enum Permission {
  CATALOG_WRITE = "catalog:write",
  CATALOG_DELETE = "catalog:delete",
  PIPELINE_TRIGGER = "pipeline:trigger",
  PIPELINE_DELETE = "pipeline:delete",
  ENVIRONMENT_WRITE = "environment:write",
  TEAM_MANAGE = "team:manage",
  ORG_MANAGE = "org:manage",
  IAC_WRITE = "iac:write",
  CLOUD_READ = "cloud:read",
  CLOUD_MANAGE = "cloud:manage",
  ALERTING_READ = "alerting:read",
  ALERTING_WRITE = "alerting:write",
  INTEGRATION_READ = "integration:read",
  INTEGRATION_WRITE = "integration:write",
  INTEGRATION_CREDENTIAL_READ = "integration-credential:read",
  INTEGRATION_CREDENTIAL_MANAGE = "integration-credential:manage",
  KUBERNETES_READ = "kubernetes:read",
  KUBERNETES_MANAGE = "kubernetes:manage",
  ANALYTICS_READ = "analytics:read",
}

const READ_PERMISSIONS: Permission[] = [
  Permission.CLOUD_READ,
  Permission.ALERTING_READ,
  Permission.INTEGRATION_READ,
  Permission.INTEGRATION_CREDENTIAL_READ,
  Permission.KUBERNETES_READ,
  Permission.ANALYTICS_READ,
];

const MEMBER_PERMISSIONS: Permission[] = [
  ...READ_PERMISSIONS,
  Permission.CATALOG_WRITE,
  Permission.PIPELINE_TRIGGER,
  Permission.ENVIRONMENT_WRITE,
  Permission.IAC_WRITE,
];

const ADMIN_PERMISSIONS: Permission[] = [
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
export const RolePermissions: Record<OrgRole, Permission[]> = {
  [OrgRole.VIEWER]: [...READ_PERMISSIONS],
  [OrgRole.MEMBER]: MEMBER_PERMISSIONS,
  [OrgRole.ADMIN]: ADMIN_PERMISSIONS,
  [OrgRole.OWNER]: Object.values(Permission),
};

// ---------------------------------------------------------------------------
// Phase 37 — User Signup, Org Invitations, User Management
// ---------------------------------------------------------------------------

/**
 * Token-based organization invitation (Phase 37).
 * The `token` field is only included in admin-facing responses immediately
 * after creation; never exposed via the public preview endpoint.
 */
export interface InvitationToken {
  id: string;
  token: string;
  type: "org-invite";
  email: string;
  orgId: string;
  invitedBy: string;
  role: OrgRole;
  message?: string | null;
  status: "pending" | "accepted" | "revoked";
  createdAt: string;
  expiresAt: string;
  acceptedAt?: string | null;
  acceptedBy?: string | null;
}

/**
 * Public preview shown on the invitation accept page (no token leak).
 */
export interface InvitationPreview {
  orgName: string;
  role: OrgRole;
  invitedByName: string;
  expiresAt: string;
  message?: string | null;
}

/**
 * Org membership summary embedded in `ManagedUser`.
 */
interface ManagedUserOrgMembership {
  orgId: string;
  orgSlug: string;
  orgName: string;
  role: OrgRole;
}

/**
 * User view returned by the user management dashboard endpoints.
 */
export interface ManagedUser {
  id: string;
  username: string;
  email: string;
  displayName: string;
  roles: string[];
  suspended: boolean;
  lastLogin: string | null;
  createdAt: string;
  orgMemberships: ManagedUserOrgMembership[];
}

/**
 * Paginated response wrapper for the user management list endpoint.
 */
export interface UserListResponse {
  users: ManagedUser[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * Audit event entry exposed via `GET /api/users/:id/audit-trail`.
 */
interface AuditEvent {
  id: string;
  action: string;
  performer: { id: string; username: string };
  subjectId: string;
  changes?: Record<string, unknown>;
  createdAt: string;
}
