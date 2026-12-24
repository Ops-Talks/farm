import { vi } from "vitest";
import { Reflector } from "@nestjs/core";
import { ExecutionContext } from "@nestjs/common";
import { RolesGuard } from "./roles.guard.ts";

describe("RolesGuard", () => {
  let guard: RolesGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  function createMockContext(user?: Record<string, unknown>): ExecutionContext {
    return {
      getHandler: vi.fn(),
      getClass: vi.fn(),
      switchToHttp: vi.fn().mockReturnValue({
        getRequest: vi.fn().mockReturnValue({ user }),
      }),
    } as unknown as ExecutionContext;
  }

  it("should allow access when no roles are required", () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue(undefined);

    const context = createMockContext();
    expect(guard.canActivate(context)).toBe(true);
  });

  it("should deny access when user is not present", () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue(["admin"]);

    const context = createMockContext(undefined);
    expect(guard.canActivate(context)).toBe(false);
  });

  it("should deny access when user has no roles", () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue(["admin"]);

    const context = createMockContext({ userId: "1", username: "test" });
    expect(guard.canActivate(context)).toBe(false);
  });

  it("should allow access when user has the required role", () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue(["admin"]);

    const context = createMockContext({
      userId: "1",
      username: "test",
      roles: ["admin", "user"],
    });
    expect(guard.canActivate(context)).toBe(true);
  });

  it("should deny access when user does not have the required role", () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue(["admin"]);

    const context = createMockContext({
      userId: "1",
      username: "test",
      roles: ["user"],
    });
    expect(guard.canActivate(context)).toBe(false);
  });

  it("should allow access when user has one of multiple required roles", () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue([
      "admin",
      "moderator",
    ]);

    const context = createMockContext({
      userId: "1",
      username: "test",
      roles: ["moderator"],
    });
    expect(guard.canActivate(context)).toBe(true);
  });
});
