/**
 * Cross-tenant security tests (e2e).
 *
 * Verifies that resources created by one organization are not accessible
 * by a different organization. All scoped GET /:id endpoints must return
 * 404 when the requesting user belongs to a different organization, even
 * if the resource exists — intentional information hiding to avoid leaking
 * cross-tenant resource existence.
 */
import { INestApplication } from "@nestjs/common";
import { HttpService } from "@nestjs/axios";
import request from "supertest";
import { App } from "supertest/types";
import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { createE2EApp, registerAndLogin } from "./helpers/e2e-setup.ts";

describe("Cross-tenant security (e2e)", () => {
  let app: INestApplication<App>;

  // Org A — resource owner
  let tokenA: string;
  let orgA: string;

  // Org B — attacker
  let tokenB: string;
  let orgB: string;

  beforeAll(async () => {
    // Raise throttle limit so the suite can make many requests without 429/403.
    process.env.THROTTLE_LIMIT = "1000";

    app = await createE2EApp();

    ({ token: tokenA, organizationId: orgA } = await registerAndLogin(app, {
      username: "tenant-a",
      email: "tenant-a@example.com",
      password: "TenantAPass1",
      displayName: "Tenant A",
    }));

    ({ token: tokenB, organizationId: orgB } = await registerAndLogin(app, {
      username: "tenant-b",
      email: "tenant-b@example.com",
      password: "TenantBPass1",
      displayName: "Tenant B",
    }));
  });

  afterAll(async () => {
    await app.close();
  });

  // Helper — org A creates a resource and returns its id.
  async function createCatalogComponent(name: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post("/api/v1/catalog/components")
      .set("Authorization", `Bearer ${tokenA}`)
      .set("X-Organization-Id", orgA)
      .send({ name, kind: "service", owner: "platform" })
      .expect(201);
    return (res.body as { id: string }).id;
  }

  describe("Catalog components", () => {
    let componentId: string;

    beforeAll(async () => {
      componentId = await createCatalogComponent("cross-tenant-catalog");
    });

    it("org A can read its own component", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/catalog/components/${componentId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .expect(200);
    });

    it("org B receives 404 for org A component", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/catalog/components/${componentId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B receives 404 when patching org A component", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/catalog/components/${componentId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .send({ description: "cross-tenant patch attempt" })
        .expect(404);
    });

    it("org B receives 404 when deleting org A component", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/catalog/components/${componentId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });
  });

  describe("Pipelines", () => {
    let pipelineId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/pipelines")
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .send({ name: "cross-tenant-pipeline" })
        .expect(201);
      pipelineId = (res.body as { id: string }).id;
    });

    it("org A can read its own pipeline", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/pipelines/${pipelineId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .expect(200);
    });

    it("org B receives 404 for org A pipeline", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/pipelines/${pipelineId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B receives 404 when patching org A pipeline", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/pipelines/${pipelineId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .send({ description: "cross-tenant patch attempt" })
        .expect(404);
    });

    it("org B receives 404 when deleting org A pipeline", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/pipelines/${pipelineId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });
  });

  describe("Environments", () => {
    let envId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/environments")
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .send({ name: "cross-tenant-env", type: "staging" })
        .expect(201);
      envId = (res.body as { id: string }).id;
    });

    it("org A can read its own environment", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/environments/${envId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .expect(200);
    });

    it("org B receives 404 for org A environment", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/environments/${envId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B receives 404 when patching org A environment", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/environments/${envId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .send({ description: "cross-tenant patch attempt" })
        .expect(404);
    });

    it("org B receives 404 when deleting org A environment", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/environments/${envId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });
  });

  describe("SLOs", () => {
    let sloId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/slos")
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .send({
          name: "cross-tenant-slo",
          targetPercent: 99.9,
          metricType: "availability",
          window: "30d",
          organizationId: orgA,
        })
        .expect(201);
      sloId = (res.body as { id: string }).id;
    });

    it("org A can read its own SLO", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/slos/${sloId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .expect(200);
    });

    it("org B receives 404 for org A SLO", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/slos/${sloId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B receives 404 when patching org A SLO", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/slos/${sloId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .send({ targetPercent: 95 })
        .expect(404);
    });

    it("org B receives 404 when deleting org A SLO", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/slos/${sloId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });
  });

  describe("Incidents", () => {
    let incidentId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/incidents")
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .send({
          title: "Cross-tenant incident test",
          description: "Security test incident",
          severity: "P3",
        })
        .expect(201);
      incidentId = (res.body as { id: string }).id;
    });

    it("org A can read its own incident", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/incidents/${incidentId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .expect(200);
    });

    it("org B receives 404 for org A incident", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/incidents/${incidentId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B receives 404 when patching org A incident", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/incidents/${incidentId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .send({ description: "cross-tenant patch attempt" })
        .expect(404);
    });

    it("org B receives 404 when deleting org A incident", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/incidents/${incidentId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });
  });

  describe("Dashboards", () => {
    let dashboardId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/dashboards")
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .send({ name: "Cross-tenant Dashboard", visibility: "private" })
        .expect(201);
      dashboardId = (res.body as { id: string }).id;
    });

    it("org A can read its own dashboard", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/dashboards/${dashboardId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .expect(200);
    });

    it("org B receives 404 for org A dashboard", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/dashboards/${dashboardId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B receives 404 when patching org A dashboard", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/dashboards/${dashboardId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .send({ name: "cross-tenant patch attempt" })
        .expect(404);
    });

    it("org B receives 404 when deleting org A dashboard", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/dashboards/${dashboardId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });
  });

  describe("Documentation", () => {
    let docId: string;
    let componentId: string;

    beforeAll(async () => {
      componentId = await createCatalogComponent("cross-tenant-docs-comp");

      const res = await request(app.getHttpServer())
        .post("/api/v1/docs")
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .send({
          title: "Cross-tenant Doc",
          sourceUrl: "https://raw.example.com/cross-tenant.md",
          componentId,
          author: "security-test",
          version: "1.0.0",
        })
        .expect(201);
      docId = (res.body as { id: string }).id;
    });

    it("org A can read its own documentation", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/docs/${docId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .expect(200);
    });

    it("org B receives 404 for org A documentation", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/docs/${docId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B receives 404 when patching org A documentation", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/docs/${docId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .send({ title: "cross-tenant patch attempt" })
        .expect(404);
    });

    it("org B receives 404 when deleting org A documentation", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/docs/${docId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });
  });

  describe("Alerting rules", () => {
    let ruleId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/alerting-rules")
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .send({
          name: "cross-tenant-alert-rule",
          query: "up == 0",
          duration: "5m",
          severity: "warning",
        })
        .expect(201);
      ruleId = (res.body as { id: string }).id;
    });

    it("org A can read its own alerting rule", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/alerting-rules/${ruleId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .expect(200);
    });

    it("org B receives 404 for org A alerting rule", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/alerting-rules/${ruleId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B receives 404 when patching org A alerting rule", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/alerting-rules/${ruleId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .send({ duration: "10m" })
        .expect(404);
    });

    it("org B receives 404 when deleting org A alerting rule", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/alerting-rules/${ruleId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B does not list org A alerting rules", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/alerting-rules")
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(200);
      const body = res.body as { data?: Array<{ id: string }> };
      const ids = (body.data ?? []).map((rule) => rule.id);
      expect(ids).not.toContain(ruleId);
    });

    it("rejects organizationId in the alerting list query", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/alerting-rules?organizationId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(400);
    });

    it("rejects organizationId in the alerting create body", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/alerting-rules")
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .send({
          name: "forged-org-alert-rule",
          query: "up == 0",
          duration: "5m",
          severity: "warning",
          organizationId: orgA,
        })
        .expect(400);
    });
  });

  describe("Integration credentials", () => {
    let credentialId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/integrations/credentials")
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .send({
          type: "jenkins",
          name: "org-a-jenkins",
          plainValue:
            '{"url":"http://127.0.0.1:1","user":"u","apiToken":"secret"}',
        })
        .expect(201);
      credentialId = (res.body as { id: string }).id;
    });

    it("org A can list and read its own credential", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/integrations/credentials")
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .expect(200);
      expect(
        (list.body as Array<{ id: string }>).map((cred) => cred.id),
      ).toContain(credentialId);

      await request(app.getHttpServer())
        .get(`/api/v1/integrations/credentials/${credentialId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .expect(200);
    });

    it("org B cannot list org A credentials even with forged orgId query", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/integrations/credentials?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(200);
      expect(res.body).toEqual([]);
    });

    it("org B receives 404 for org A credential", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/integrations/credentials/${credentialId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B receives 404 when patching org A credential", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/integrations/credentials/${credentialId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .send({ name: "hijacked-credential" })
        .expect(404);
    });

    it("org B receives 404 when deleting org A credential", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/integrations/credentials/${credentialId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("rejects orgId in the credential create body", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/integrations/credentials")
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .send({
          orgId: orgA,
          type: "jenkins",
          name: "forged-org-credential",
          plainValue: "secret",
        })
        .expect(400);
    });
  });

  describe("Cloud", () => {
    beforeAll(async () => {
      await request(app.getHttpServer())
        .post("/api/v1/integrations/credentials")
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .send({
          type: "aws-iam-role",
          name: "org-a-aws",
          plainValue:
            '{"roleArn":"arn:aws:iam::123456789012:role/farm","region":"us-east-1"}',
        })
        .expect(201);
    });

    it("org A sees its connected cloud provider", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/cloud/providers")
        .set("Authorization", `Bearer ${tokenA}`)
        .set("X-Organization-Id", orgA)
        .expect(200);
      expect(res.body).toEqual({ providers: ["aws"] });
    });

    it("org B cannot see org A connected providers with forged orgId query", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/cloud/providers?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(200);
      expect(res.body).toEqual({ providers: [] });
    });

    it("rejects forged orgId on cloud resource discovery", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/cloud/resources?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(400);
    });

    it("rejects forged orgId on cloud cost", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/cloud/cost?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(400);
    });

    it("rejects forged orgId in cloud secret resolve body", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/cloud/secrets/resolve")
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .send({
          ref: "arn:aws:secretsmanager:us-east-1:123456789012:secret:foo",
          orgId: orgA,
        })
        .expect(400);
    });

    it("returns 403 when X-Organization-Id is missing", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/cloud/providers")
        .set("Authorization", `Bearer ${tokenA}`)
        .expect(403);
    });
  });

  describe("Integration controllers", () => {
    let interceptorId: number;
    const outboundRequests: string[] = [];

    beforeAll(async () => {
      const httpService = app.get(HttpService);
      interceptorId = httpService.axiosRef.interceptors.request.use(
        (config: InternalAxiosRequestConfig) => {
          config.adapter = (
            cfg: InternalAxiosRequestConfig,
          ): Promise<AxiosResponse> => {
            const url = cfg.url ?? "";
            outboundRequests.push(
              `${(cfg.method ?? "get").toUpperCase()} ${url}`,
            );
            let data: unknown = {};
            if (url === "https://circleci.com/api/v2/pipeline") {
              data = {
                items: [
                  { state: "success", created_at: "2026-01-01T00:00:00Z" },
                ],
              };
            } else if (url.startsWith("https://circleci.com/api/v2/project/")) {
              data = { state: "created", created_at: "2026-01-01T00:00:00Z" };
            } else if (url === "https://api.travis-ci.com/builds") {
              data = {
                builds: [
                  { state: "passed", started_at: null, finished_at: null },
                ],
              };
            } else if (url.startsWith("https://api.travis-ci.com/build/")) {
              data = { state: "started" };
            } else if (
              url.startsWith(
                "https://api.github.com/orgs/org-a/actions/runs",
              ) ||
              url.startsWith(
                "https://api.github.com/repos/org-a/repo-a/actions/runs",
              )
            ) {
              data = { workflow_runs: [] };
            } else if (
              url.startsWith(
                "https://dev.azure.com/org-a/project-a/_apis/build/builds",
              )
            ) {
              data = { value: [] };
            } else if (url.includes("/crumbIssuer/api/json")) {
              data = {
                crumbRequestField: "Jenkins-Crumb",
                crumb: "test-crumb",
              };
            } else if (url.startsWith("http://127.0.0.1:1/api/json")) {
              data = {
                jobs: [
                  {
                    name: "org-a-job",
                    url: "http://127.0.0.1:1/job/org-a-job",
                  },
                ],
              };
            } else if (url.includes("/api/v1/applications")) {
              data = url.endsWith("/api/v1/applications")
                ? { items: [{ metadata: { name: "org-a-app" } }] }
                : {
                    metadata: { name: "some-app" },
                    status: { health: { status: "Healthy" } },
                  };
            }
            return Promise.resolve({
              data,
              status: 200,
              statusText: "OK",
              headers: {},
              config: cfg,
            });
          };
          return config;
        },
      );

      // Every integration type has a valid org A credential. If org B could
      // force org A through a forged orgId query, the mocked adapter would
      // return a successful response (or ArgoCD data) instead of 404/[].
      const orgACredentials = [
        {
          type: "argocd",
          name: "org-a-argocd",
          plainValue:
            '{"url":"http://127.0.0.1:1","token":"org-a-argocd-token"}',
        },
        {
          type: "jenkins",
          name: "org-a-jenkins-controller",
          plainValue:
            '{"url":"http://127.0.0.1:1","user":"org-a","apiToken":"org-a-jenkins-token"}',
        },
        {
          type: "circleci",
          name: "org-a-circleci",
          plainValue: '{"apiToken":"org-a-circleci-token"}',
        },
        {
          type: "travisci",
          name: "org-a-travisci",
          plainValue: '{"apiToken":"org-a-travisci-token"}',
        },
        {
          type: "github-actions",
          name: "org-a-github-actions",
          plainValue:
            '{"token":"org-a-github-token","owner":"org-a","repo":"repo-a"}',
        },
        {
          type: "azure-devops",
          name: "org-a-azure-devops",
          plainValue:
            '{"token":"org-a-azure-token","organization":"org-a","project":"project-a"}',
        },
      ];

      for (const credential of orgACredentials) {
        await request(app.getHttpServer())
          .post("/api/v1/integrations/credentials")
          .set("Authorization", `Bearer ${tokenA}`)
          .set("X-Organization-Id", orgA)
          .send(credential)
          .expect(201);
      }
    });

    afterAll(() => {
      const httpService = app.get(HttpService);
      httpService.axiosRef.interceptors.request.eject(interceptorId);
    });

    it("org B cannot use org A Jenkins credential via forged orgId query", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/jenkins/jobs?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B cannot use org A CircleCI credential via forged orgId query", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/circleci/pipelines?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B cannot use org A Travis CI credential via forged orgId query", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/travisci/builds?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B does not see org A ArgoCD applications via forged orgId query", async () => {
      const list = await request(app.getHttpServer())
        .get(`/api/v1/argocd/applications?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(200);
      expect(list.body).toEqual([]);

      await request(app.getHttpServer())
        .get(`/api/v1/argocd/applications/some-app?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);

      await request(app.getHttpServer())
        .post(`/api/v1/argocd/applications/some-app/sync?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B cannot use org A GitHub Actions or Azure DevOps credentials", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/integrations/github-actions/runs?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);

      await request(app.getHttpServer())
        .get(`/api/v1/integrations/azure-devops/pipelines?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("org B cannot trigger builds with org A credentials", async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/jenkins/jobs/my-job/build?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);

      await request(app.getHttpServer())
        .post(
          `/api/v1/circleci/pipelines/gh%2Forg%2Frepo/trigger?orgId=${orgA}`,
        )
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);

      await request(app.getHttpServer())
        .post(`/api/v1/travisci/builds/1/restart?orgId=${orgA}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .set("X-Organization-Id", orgB)
        .expect(404);
    });

    it("never calls external provider APIs for org B forged requests", () => {
      expect(outboundRequests).toEqual([]);
    });
  });
});
