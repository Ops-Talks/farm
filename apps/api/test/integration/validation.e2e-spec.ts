import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { App } from "supertest/types";
import { createE2EApp, registerAndLogin } from "../helpers/e2e-setup.ts";

describe("ValidationPipe - query param type safety", () => {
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

  describe("GET /api/v1/catalog/components", () => {
    it("should return 400 when skip is not a number", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/catalog/components?skip=abc")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(400);
    });

    it("should return 400 when take is not a number", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/catalog/components?take=xyz")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(400);
    });

    it("should return 400 when take exceeds max allowed value", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/catalog/components?take=999")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(400);
    });

    it("should accept valid skip=0 and take=20", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/catalog/components?skip=0&take=20")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(200);
    });
  });

  describe("GET /api/v1/cloud/cost", () => {
    it("should return 400 when days is not a number", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/cloud/cost?days=abc")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(400);
    });

    it("should return 400 when days is below the minimum", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/cloud/cost?days=0")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(400);
    });

    it("should return 400 when days exceeds the maximum", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/cloud/cost?days=366")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(400);
    });

    it("should return 400 when days is not an integer", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/cloud/cost?days=1.5")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(400);
    });

    it("should accept a valid days value and reject client-supplied orgId", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/cloud/cost?days=30")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(200);

      await request(app.getHttpServer())
        .get("/api/v1/cloud/cost?days=30&orgId=other-org")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(400);
    });
  });

  describe("Cloud client-supplied orgId rejection", () => {
    it("rejects orgId on GET /api/v1/cloud/resources", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/cloud/resources?orgId=other-org")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(400);
    });

    it("rejects orgId in POST /api/v1/cloud/secrets/resolve body", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/cloud/secrets/resolve")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .send({
          ref: "arn:aws:secretsmanager:us-east-1:123456789012:secret:foo",
          orgId: "other-org",
        })
        .expect(400);
    });

    it("rejects organizationId in GET /api/v1/alerting-rules query", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/alerting-rules?organizationId=other-org")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .expect(400);
    });

    it("rejects orgId in POST /api/v1/integrations/credentials body", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/integrations/credentials")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Organization-Id", organizationId)
        .send({
          orgId: "other-org",
          type: "jenkins",
          name: "validation-jenkins",
          plainValue: "secret",
        })
        .expect(400);
    });
  });
});
