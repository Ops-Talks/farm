import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { App } from "supertest/types";
import { createE2EApp, registerAndLogin } from "./helpers/e2e-setup.ts";

describe("Validation hardening (e2e)", () => {
  let app: INestApplication<App>;
  let token: string;
  let organizationId: string;

  beforeAll(async () => {
    app = await createE2EApp();
    const auth = await registerAndLogin(app);
    token = auth.token;
    organizationId = auth.organizationId;
  });

  afterAll(async () => {
    await app.close();
  });

  describe("Analytics query validation", () => {
    it.each(["days=abc", "days=-1", "days=9999", "componentId=not-a-uuid"])(
      "returns 400 for /analytics/dora?%s",
      async (query) => {
        await request(app.getHttpServer())
          .get(`/api/v1/analytics/dora?${query}`)
          .set("Authorization", `Bearer ${token}`)
          .expect(400);
      },
    );

    it("returns 400 for an invalid report enum", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/analytics/export?report=invalid")
        .set("Authorization", `Bearer ${token}`)
        .expect(400);
    });

    it("returns 200 with default days for a valid request", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/analytics/dora")
        .set("Authorization", `Bearer ${token}`)
        .expect(200);
      expect((res.body as { periodDays: number }).periodDays).toBe(30);
    });

    it("returns 200 with CSV for a valid export", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/analytics/export?report=catalog")
        .set("Authorization", `Bearer ${token}`)
        .expect(200);
      expect(res.headers["content-type"]).toContain("text/csv");
    });
  });

  describe("User management query validation", () => {
    it.each(["page=abc", "pageSize=0", "role=invalid"])(
      "returns 400 for /users?%s",
      async (query) => {
        await request(app.getHttpServer())
          .get(`/api/v1/users?${query}`)
          .set("Authorization", `Bearer ${token}`)
          .expect(400);
      },
    );

    it("returns 400 for a non-UUID user id", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/users/not-a-uuid")
        .set("Authorization", `Bearer ${token}`)
        .expect(400);
    });

    it("returns 200 with valid defaults", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/users")
        .set("Authorization", `Bearer ${token}`)
        .expect(200);
    });
  });

  describe("Controller sweep", () => {
    it("returns 400 for a non-UUID catalog component id", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/catalog/components/not-a-uuid")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(400);
    });

    it("returns 400 for an invalid search limit", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/search/quick?q=test&limit=abc")
        .set("Authorization", `Bearer ${token}`)
        .expect(400);
    });

    it("returns 400 for a non-UUID tag-policy orgId query", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/tag-policies?orgId=not-a-uuid")
        .set("Authorization", `Bearer ${token}`)
        .expect(400);
    });

    it("returns 400 for a non-UUID tag-policy compliance-summary orgId", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/tag-policies/compliance-summary?orgId=not-a-uuid")
        .set("Authorization", `Bearer ${token}`)
        .expect(400);
    });

    it("returns 400 for a non-UUID cloud provider orgId param", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/cloud/providers/not-a-uuid")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(400);
    });

    it("returns 400 for a non-UUID integration credential id", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/integrations/credentials/not-a-uuid")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(400);
    });

    it("returns 400 for an invalid Jenkins orgId query", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/jenkins/jobs?orgId=not-a-uuid")
        .set("Authorization", `Bearer ${token}`)
        .expect(400);
    });

    it("returns 400 for an invalid Jenkins build-history limit", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/jenkins/jobs/my-job/builds?limit=abc")
        .set("Authorization", `Bearer ${token}`)
        .expect(400);
    });
  });
});
