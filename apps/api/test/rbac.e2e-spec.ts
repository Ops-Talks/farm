import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { App } from "supertest/types";
import { getRepositoryToken } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { createE2EApp, registerAndLogin } from "./helpers/e2e-setup.ts";
import { UserOrganization } from "../src/modules/organization/entities/user-organization.entity.ts";
import { User } from "../src/modules/auth/entities/user.entity.ts";
import { OrgRole } from "@farm/types";

/**
 * E2E test suite for RBAC (Role-Based Access Control) enforcement.
 *
 * Verifies that PermissionGuard correctly gates mutating endpoints based on
 * the caller's organization role, and that the GET :id/members/me endpoint
 * returns the authenticated user's own membership details.
 */
describe("RBAC enforcement (e2e)", () => {
  let app: INestApplication<App>;

  // Owner credentials — the default registerAndLogin user
  let ownerToken: string;
  let organizationId: string;
  let ownerId: string;

  // Additional users with lower organization roles
  let viewerToken: string;
  let viewerUserId: string;
  let memberToken: string;
  let adminToken: string;

  beforeAll(async () => {
    process.env.THROTTLE_LIMIT = "1000";

    app = await createE2EApp();

    // Register the owner
    ({ token: ownerToken, organizationId } = await registerAndLogin(app, {
      username: "rbac-owner",
      email: "rbac-owner@e2e.test",
    }));

    // Retrieve the owner user id for reference
    const result = await request(app.getHttpServer())
      .get("/api/v1/auth/profile")
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200);
    ownerId = (result.body as { id: string }).id;

    // Create a viewer user directly via repository
    const userRepo = app.get<Repository<User>>(getRepositoryToken(User));
    await userRepo.save(
      userRepo.create({
        username: "rbac-viewer",
        email: "rbac-viewer@e2e.test",
        password: "TestPassword1",
        displayName: "Viewer User",
        roles: ["user"],
      }),
    );

    const viewerLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ username: "rbac-viewer", password: "TestPassword1" })
      .expect(200);
    viewerToken = (viewerLogin.body as { token: string }).token;

    // Retrieve viewer user id
    const viewerMe = await request(app.getHttpServer())
      .get("/api/v1/auth/profile")
      .set("Authorization", `Bearer ${viewerToken}`)
      .expect(200);
    viewerUserId = (viewerMe.body as { id: string }).id;

    // Add the viewer as a VIEWER in the org
    const userOrgRepo = app.get<Repository<UserOrganization>>(
      getRepositoryToken(UserOrganization),
    );
    const membership = userOrgRepo.create({
      userId: viewerUserId,
      organizationId,
      role: OrgRole.VIEWER,
    });
    await userOrgRepo.save(membership);

    async function createRoleUser(
      username: string,
      role: OrgRole,
    ): Promise<string> {
      await userRepo.save(
        userRepo.create({
          username,
          email: `${username}@e2e.test`,
          password: "TestPassword1",
          displayName: `${role} User`,
          roles: ["user"],
        }),
      );

      const login = await request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .send({ username, password: "TestPassword1" })
        .expect(200);
      const token = (login.body as { token: string }).token;

      const me = await request(app.getHttpServer())
        .get("/api/v1/auth/profile")
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      await userOrgRepo.save(
        userOrgRepo.create({
          userId: (me.body as { id: string }).id,
          organizationId,
          role,
        }),
      );

      return token;
    }

    memberToken = await createRoleUser("rbac-member", OrgRole.MEMBER);
    adminToken = await createRoleUser("rbac-admin", OrgRole.ADMIN);
  });

  afterAll(async () => {
    await app.close();
  });

  // ---------------------------------------------------------------------------
  // GET :id/members/me
  // ---------------------------------------------------------------------------

  describe("GET /organizations/:id/members/me", () => {
    it("returns the owner's own membership", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/organizations/${organizationId}/members/me`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);

      expect(res.body).toMatchObject({
        role: OrgRole.OWNER,
        userId: ownerId,
      });
    });

    it("returns the viewer's own membership", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/organizations/${organizationId}/members/me`)
        .set("Authorization", `Bearer ${viewerToken}`)
        .expect(200);

      expect(res.body).toMatchObject({
        role: OrgRole.VIEWER,
        userId: viewerUserId,
      });
    });

    it("returns 401 without authentication", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/organizations/${organizationId}/members/me`)
        .expect(401);
    });
  });

  // ---------------------------------------------------------------------------
  // Catalog — CATALOG_WRITE and CATALOG_DELETE
  // ---------------------------------------------------------------------------

  describe("Catalog permission gates", () => {
    it("viewer cannot create a catalog component (CATALOG_WRITE)", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/catalog/components")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .send({
          name: "viewer-component",
          kind: "service",
          owner: "viewer-team",
        })
        .expect(403);
    });

    it("owner can create a catalog component (CATALOG_WRITE)", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/catalog/components")
        .set("Authorization", `Bearer ${ownerToken}`)
        .set("X-Organization-Id", organizationId)
        .send({
          name: "owner-catalog-rbac-test",
          kind: "service",
          owner: "owner-team",
        })
        .expect(201);
    });
  });

  // ---------------------------------------------------------------------------
  // Pipelines — PIPELINE_TRIGGER and PIPELINE_DELETE
  // ---------------------------------------------------------------------------

  describe("Pipeline permission gates", () => {
    let pipelineId: string;

    beforeAll(async () => {
      // Owner creates a pipeline for trigger/delete tests
      const res = await request(app.getHttpServer())
        .post("/api/v1/pipelines")
        .set("Authorization", `Bearer ${ownerToken}`)
        .set("X-Organization-Id", organizationId)
        .send({ name: "rbac-test-pipeline", stages: [] })
        .expect(201);
      pipelineId = (res.body as { id: string }).id;
    });

    it("viewer cannot trigger a pipeline (PIPELINE_TRIGGER)", async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/pipelines/${pipelineId}/trigger`)
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .send({})
        .expect(403);
    });

    it("viewer cannot delete a pipeline (PIPELINE_DELETE)", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/pipelines/${pipelineId}`)
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(403);
    });

    it("owner can trigger a pipeline (PIPELINE_TRIGGER)", async () => {
      // Trigger is expected to return 201 (or 404 if no runner is configured)
      const res = await request(app.getHttpServer())
        .post(`/api/v1/pipelines/${pipelineId}/trigger`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .set("X-Organization-Id", organizationId)
        .send({});
      // Accept both 201 (success) and 404 (pipeline runner unavailable in test)
      expect([201, 404]).toContain(res.status);
    });
  });

  // ---------------------------------------------------------------------------
  // Organization management — ORG_MANAGE
  // ---------------------------------------------------------------------------

  describe("Organization management permission gates", () => {
    it("viewer cannot update the organization (ORG_MANAGE)", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/organizations/${organizationId}`)
        .set("Authorization", `Bearer ${viewerToken}`)
        .send({ name: "hacked-name" })
        .expect(403);
    });

    it("owner can update the organization (ORG_MANAGE)", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/organizations/${organizationId}`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ name: "Updated Org Name" })
        .expect(200);
    });
  });

  // ---------------------------------------------------------------------------
  // Teams — TEAM_MANAGE
  // ---------------------------------------------------------------------------

  describe("Teams permission gates", () => {
    it("viewer cannot create a team (TEAM_MANAGE)", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/teams")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .send({
          name: "viewer-team",
          displayName: "Viewer Team",
          type: "platform",
        })
        .expect(403);
    });

    it("owner can create a team (TEAM_MANAGE)", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/teams")
        .set("Authorization", `Bearer ${ownerToken}`)
        .set("X-Organization-Id", organizationId)
        .send({
          name: "owner-rbac-team",
          displayName: "Owner RBAC Team",
          type: "platform",
        })
        .expect(201);
    });
  });

  // ---------------------------------------------------------------------------
  // Cloud — CLOUD_READ and CLOUD_MANAGE
  // ---------------------------------------------------------------------------

  describe("Cloud permission gates", () => {
    const secretRef =
      "arn:aws:secretsmanager:us-east-1:123456789012:secret:rbac-test";

    it("viewer can read cloud providers, resources, and cost (CLOUD_READ)", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/cloud/providers")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(200);

      await request(app.getHttpServer())
        .get("/api/v1/cloud/resources")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(200);

      await request(app.getHttpServer())
        .get("/api/v1/cloud/cost?days=30")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(200);
    });

    it("member can read cloud cost (CLOUD_READ)", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/cloud/cost?days=30")
        .set("Authorization", `Bearer ${memberToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(200);
    });

    it("viewer cannot resolve cloud secrets (CLOUD_MANAGE)", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/cloud/secrets/resolve")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .send({ ref: secretRef })
        .expect(403);
    });

    it("member cannot resolve cloud secrets (CLOUD_MANAGE)", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/cloud/secrets/resolve")
        .set("Authorization", `Bearer ${memberToken}`)
        .set("X-Organization-Id", organizationId)
        .send({ ref: secretRef })
        .expect(403);
    });

    it("admin passes the permission gate and reaches validation on secret resolve", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/cloud/secrets/resolve")
        .set("Authorization", `Bearer ${adminToken}`)
        .set("X-Organization-Id", organizationId)
        .send({})
        .expect(400);
    });

    it("owner passes the permission gate and reaches validation on secret resolve", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/cloud/secrets/resolve")
        .set("Authorization", `Bearer ${ownerToken}`)
        .set("X-Organization-Id", organizationId)
        .send({})
        .expect(400);
    });

    it("returns 403 when X-Organization-Id is missing", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/cloud/providers")
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(403);
    });
  });

  // ---------------------------------------------------------------------------
  // Alerting — ALERTING_READ and ALERTING_WRITE
  // ---------------------------------------------------------------------------

  describe("Alerting permission gates", () => {
    let ruleId: string;
    const validRule = {
      name: "rbac-alert-rule",
      query: "up == 0",
      duration: "5m",
      severity: "warning",
    };

    it("viewer and member can list alerting rules (ALERTING_READ)", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/alerting-rules")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(200);

      await request(app.getHttpServer())
        .get("/api/v1/alerting-rules")
        .set("Authorization", `Bearer ${memberToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(200);
    });

    it("viewer cannot create alerting rules (ALERTING_WRITE)", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/alerting-rules")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .send({ ...validRule, name: "viewer-alert-rule" })
        .expect(403);
    });

    it("member cannot create alerting rules (ALERTING_WRITE)", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/alerting-rules")
        .set("Authorization", `Bearer ${memberToken}`)
        .set("X-Organization-Id", organizationId)
        .send({ ...validRule, name: "member-alert-rule" })
        .expect(403);
    });

    it("admin can create, update, and delete alerting rules", async () => {
      const createRes = await request(app.getHttpServer())
        .post("/api/v1/alerting-rules")
        .set("Authorization", `Bearer ${adminToken}`)
        .set("X-Organization-Id", organizationId)
        .send(validRule)
        .expect(201);
      ruleId = (createRes.body as { id: string }).id;

      await request(app.getHttpServer())
        .patch(`/api/v1/alerting-rules/${ruleId}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .set("X-Organization-Id", organizationId)
        .send({ duration: "10m" })
        .expect(200);

      await request(app.getHttpServer())
        .delete(`/api/v1/alerting-rules/${ruleId}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(204);
    });

    it("owner can create and delete alerting rules", async () => {
      const createRes = await request(app.getHttpServer())
        .post("/api/v1/alerting-rules")
        .set("Authorization", `Bearer ${ownerToken}`)
        .set("X-Organization-Id", organizationId)
        .send({ ...validRule, name: "owner-alert-rule" })
        .expect(201);
      const ownerRuleId = (createRes.body as { id: string }).id;

      await request(app.getHttpServer())
        .delete(`/api/v1/alerting-rules/${ownerRuleId}`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(204);
    });

    it("returns 403 when X-Organization-Id is missing", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/alerting-rules")
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(403);
    });
  });

  // ---------------------------------------------------------------------------
  // Integration credentials — READ and MANAGE
  // ---------------------------------------------------------------------------

  describe("Integration credential permission gates", () => {
    const credential = {
      type: "jenkins",
      name: "rbac-jenkins",
      plainValue: '{"url":"http://127.0.0.1:1","user":"u","apiToken":"t"}',
    };

    it("viewer and member can list credentials (INTEGRATION_CREDENTIAL_READ)", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/integrations/credentials")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(200);

      await request(app.getHttpServer())
        .get("/api/v1/integrations/credentials")
        .set("Authorization", `Bearer ${memberToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(200);
    });

    it("viewer cannot create credentials (INTEGRATION_CREDENTIAL_MANAGE)", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/integrations/credentials")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .send({ ...credential, name: "viewer-jenkins" })
        .expect(403);
    });

    it("member cannot create credentials (INTEGRATION_CREDENTIAL_MANAGE)", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/integrations/credentials")
        .set("Authorization", `Bearer ${memberToken}`)
        .set("X-Organization-Id", organizationId)
        .send({ ...credential, name: "member-jenkins" })
        .expect(403);
    });

    it("admin can create, update, and delete credentials", async () => {
      const createRes = await request(app.getHttpServer())
        .post("/api/v1/integrations/credentials")
        .set("Authorization", `Bearer ${adminToken}`)
        .set("X-Organization-Id", organizationId)
        .send(credential)
        .expect(201);
      const credentialId = (createRes.body as { id: string }).id;

      await request(app.getHttpServer())
        .patch(`/api/v1/integrations/credentials/${credentialId}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .set("X-Organization-Id", organizationId)
        .send({ name: "rbac-jenkins-updated" })
        .expect(200);

      await request(app.getHttpServer())
        .delete(`/api/v1/integrations/credentials/${credentialId}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(204);
    });

    it("owner can create and delete credentials", async () => {
      const createRes = await request(app.getHttpServer())
        .post("/api/v1/integrations/credentials")
        .set("Authorization", `Bearer ${ownerToken}`)
        .set("X-Organization-Id", organizationId)
        .send({ ...credential, name: "owner-jenkins" })
        .expect(201);
      const credentialId = (createRes.body as { id: string }).id;

      await request(app.getHttpServer())
        .delete(`/api/v1/integrations/credentials/${credentialId}`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(204);
    });

    it("returns 403 when X-Organization-Id is missing", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/integrations/credentials")
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(403);
    });
  });

  // ---------------------------------------------------------------------------
  // Integration controllers — INTEGRATION_READ and INTEGRATION_WRITE
  // ---------------------------------------------------------------------------

  describe("Integration controller permission gates", () => {
    it("viewer can read integration endpoints (INTEGRATION_READ)", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/argocd/applications")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(200);
    });

    it("viewer cannot trigger integrations (INTEGRATION_WRITE)", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/argocd/applications/my-app/sync")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(403);

      await request(app.getHttpServer())
        .post("/api/v1/jenkins/jobs/my-job/build")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(403);

      await request(app.getHttpServer())
        .post("/api/v1/circleci/pipelines/gh%2Forg%2Frepo/trigger")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(403);

      await request(app.getHttpServer())
        .post("/api/v1/travisci/builds/1/restart")
        .set("Authorization", `Bearer ${viewerToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(403);
    });

    it("member cannot trigger integrations (INTEGRATION_WRITE)", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/argocd/applications/my-app/sync")
        .set("Authorization", `Bearer ${memberToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(403);
    });

    it("admin passes the permission gate on integration triggers", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/argocd/applications/my-app/sync")
        .set("Authorization", `Bearer ${adminToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(404);

      await request(app.getHttpServer())
        .post("/api/v1/jenkins/jobs/my-job/build")
        .set("Authorization", `Bearer ${adminToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(404);

      await request(app.getHttpServer())
        .post("/api/v1/circleci/pipelines/gh%2Forg%2Frepo/trigger")
        .set("Authorization", `Bearer ${adminToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(404);

      await request(app.getHttpServer())
        .post("/api/v1/travisci/builds/1/restart")
        .set("Authorization", `Bearer ${adminToken}`)
        .set("X-Organization-Id", organizationId)
        .expect(404);
    });

    it("member can read integration endpoints without credential (permission allowed)", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/jenkins/jobs")
        .set("Authorization", `Bearer ${memberToken}`)
        .set("X-Organization-Id", organizationId);
      expect(res.status).toBe(404);
    });

    it("returns 403 when X-Organization-Id is missing", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/argocd/applications")
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(403);
    });
  });
});
