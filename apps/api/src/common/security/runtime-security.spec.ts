import { Controller, Get, INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { vi } from "vitest";
import {
  configureCors,
  configureSwagger,
  createSwaggerAuthMiddleware,
  parseAllowedOrigins,
  timingSafeStringEqual,
} from "./runtime-security.ts";

@Controller("ping")
class PingController {
  @Get()
  ping(): { ok: boolean } {
    return { ok: true };
  }
}

describe("parseAllowedOrigins", () => {
  it("returns an empty list for blank values", () => {
    expect(parseAllowedOrigins(undefined)).toEqual([]);
    expect(parseAllowedOrigins("")).toEqual([]);
    expect(parseAllowedOrigins("   ")).toEqual([]);
    expect(parseAllowedOrigins(" , ")).toEqual([]);
  });

  it("trims and filters comma-separated origins", () => {
    expect(
      parseAllowedOrigins(" https://a.example , http://localhost:3000 ,"),
    ).toEqual(["https://a.example", "http://localhost:3000"]);
  });

  it("rejects wildcard wildcard entries", () => {
    expect(() => parseAllowedOrigins("*")).toThrow(/wildcard/i);
    expect(() => parseAllowedOrigins("https://a.example,*")).toThrow(
      /wildcard/i,
    );
  });
});

describe("configureCors", () => {
  it("does not enable CORS when no origins are configured", () => {
    const app = { enableCors: vi.fn() } as unknown as INestApplication;
    configureCors(app, "");
    expect(app.enableCors).not.toHaveBeenCalled();
    configureCors(app, "  ");
    expect(app.enableCors).not.toHaveBeenCalled();
  });

  it("enables CORS with an explicit origin list and never origin: true", () => {
    const app = { enableCors: vi.fn() } as unknown as INestApplication;
    configureCors(app, "https://a.example, https://b.example");
    expect(app.enableCors).toHaveBeenCalledWith({
      origin: ["https://a.example", "https://b.example"],
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      credentials: true,
    });
  });

  it("throws for wildcard origins", () => {
    const app = { enableCors: vi.fn() } as unknown as INestApplication;
    expect(() => configureCors(app, "*")).toThrow(/wildcard/i);
    expect(app.enableCors).not.toHaveBeenCalled();
  });
});

describe("timingSafeStringEqual", () => {
  it("compares equal and unequal strings of matching length", () => {
    expect(timingSafeStringEqual("secret", "secret")).toBe(true);
    expect(timingSafeStringEqual("secret", "secreX")).toBe(false);
  });

  it("returns false for different lengths", () => {
    expect(timingSafeStringEqual("short", "longer-secret")).toBe(false);
  });
});

describe("createSwaggerAuthMiddleware", () => {
  function run(
    middleware: ReturnType<typeof createSwaggerAuthMiddleware>,
    auth?: string,
  ) {
    const headers: Record<string, string> = {};
    const req = {
      headers: auth ? { authorization: auth } : {},
    } as Parameters<typeof middleware>[0];
    const res = {
      setHeader: vi.fn((name: string, value: string) => {
        headers[name] = value;
        return res;
      }),
      status: vi.fn(() => res),
      send: vi.fn(() => res),
    } as unknown as Parameters<typeof middleware>[1];
    const next = vi.fn();
    middleware(req, res, next);
    return { headers, res, next };
  }

  it("rejects requests when configured credentials are empty", () => {
    const middleware = createSwaggerAuthMiddleware("", "");
    const { res, next } = run(
      middleware,
      `Basic ${Buffer.from(":").toString("base64")}`,
    );
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it("accepts matching Basic credentials", () => {
    const middleware = createSwaggerAuthMiddleware("ops", "strong-password");
    const { next } = run(
      middleware,
      `Basic ${Buffer.from("ops:strong-password").toString("base64")}`,
    );
    expect(next).toHaveBeenCalled();
  });

  it("rejects malformed, wrong, and non-Basic credentials", () => {
    const middleware = createSwaggerAuthMiddleware("ops", "strong-password");
    for (const auth of [
      undefined,
      "Bearer token",
      `Basic ${Buffer.from("ops:wrong-password").toString("base64")}`,
      `Basic ${Buffer.from("wrong:strong-password").toString("base64")}`,
      "Basic not-base64",
    ]) {
      const { res, next } = run(middleware, auth);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);
    }
  });
});

describe("runtime security integration", () => {
  async function createApp(options: {
    allowedOrigins?: string;
    swaggerEnabled?: boolean;
    swaggerUser?: string;
    swaggerPassword?: string;
  }): Promise<INestApplication> {
    const moduleRef = await Test.createTestingModule({
      controllers: [PingController],
    }).compile();
    const app = moduleRef.createNestApplication();
    const configService = new ConfigService({
      cors: { allowedOrigins: options.allowedOrigins ?? "" },
      swagger: {
        enabled: options.swaggerEnabled ?? false,
        user: options.swaggerUser ?? "",
        password: options.swaggerPassword ?? "",
      },
    });
    configureCors(app, configService.get<string>("cors.allowedOrigins"));
    configureSwagger(app, configService);
    await app.init();
    return app;
  }

  it("does not emit Access-Control-Allow-Origin for arbitrary origins by default", async () => {
    const app = await createApp({});
    try {
      const res = await request(app.getHttpServer())
        .get("/ping")
        .set("Origin", "https://evil.example")
        .expect(200);
      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it("only emits Access-Control-Allow-Origin for explicitly allowed origins", async () => {
    const app = await createApp({
      allowedOrigins: "https://allowed.example",
    });
    try {
      const allowed = await request(app.getHttpServer())
        .get("/ping")
        .set("Origin", "https://allowed.example")
        .expect(200);
      expect(allowed.headers["access-control-allow-origin"]).toBe(
        "https://allowed.example",
      );
      expect(allowed.headers["access-control-allow-credentials"]).toBe("true");

      const denied = await request(app.getHttpServer())
        .get("/ping")
        .set("Origin", "https://evil.example")
        .expect(200);
      expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it("keeps Swagger routes absent when disabled", async () => {
    const app = await createApp({ swaggerEnabled: false });
    try {
      await request(app.getHttpServer()).get("/api/docs").expect(404);
      await request(app.getHttpServer()).get("/api/docs-json").expect(404);
      await request(app.getHttpServer()).get("/api/docs-yaml").expect(404);
    } finally {
      await app.close();
    }
  });

  it("rejects unauthenticated Swagger requests when enabled without credentials", async () => {
    const app = await createApp({ swaggerEnabled: true });
    try {
      await request(app.getHttpServer()).get("/api/docs").expect(401);
      await request(app.getHttpServer()).get("/api/docs-json").expect(401);
      await request(app.getHttpServer()).get("/api/docs-yaml").expect(401);
    } finally {
      await app.close();
    }
  });

  it("requires Basic Auth with configured credentials when Swagger is enabled", async () => {
    const app = await createApp({
      swaggerEnabled: true,
      swaggerUser: "ops",
      swaggerPassword: "strong-swagger-password",
    });
    try {
      await request(app.getHttpServer()).get("/api/docs").expect(401);
      await request(app.getHttpServer()).get("/api/docs-yaml").expect(401);
      await request(app.getHttpServer())
        .get("/api/docs")
        .set(
          "Authorization",
          `Basic ${Buffer.from("ops:wrong").toString("base64")}`,
        )
        .expect(401);
      await request(app.getHttpServer())
        .get("/api/docs-json")
        .set(
          "Authorization",
          `Basic ${Buffer.from("ops:strong-swagger-password").toString("base64")}`,
        )
        .expect(200);
      await request(app.getHttpServer())
        .get("/api/docs-yaml")
        .set(
          "Authorization",
          `Basic ${Buffer.from("ops:strong-swagger-password").toString("base64")}`,
        )
        .expect(200);
    } finally {
      await app.close();
    }
  });
});
