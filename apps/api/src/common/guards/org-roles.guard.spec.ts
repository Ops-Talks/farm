import { vi } from "vitest";
import type { Mock } from "vitest";
import { Reflector } from "@nestjs/core";
import { ExecutionContext, ForbiddenException } from "@nestjs/common";
import { OrgRolesGuard } from "./org-roles.guard.ts";
import { UserOrganization } from "../../modules/organization/entities/user-organization.entity.ts";
import { OrgRole } from "@farm/types";

describe("OrgRolesGuard", () => {
  let guard: OrgRolesGuard;
  let reflector: Reflector;
  let userOrgRepo: { findOne: Mock };

  const userId = "user-uuid-1";
  const organizationId = "org-uuid-1";

  function createMockContext(options: {
    user?: { userId: string; username: string; roles: string[] };
    params?: Record<string, string>;
    body?: Record<string, unknown>;
    organizationId?: string;
  }): ExecutionContext {
    return {
      getHandler: vi.fn(),
      getClass: vi.fn(),
      switchToHttp: vi.fn().mockReturnValue({
        getRequest: vi.fn().mockReturnValue({
          user: options.user,
          params: options.params ?? {},
          body: options.body ?? {},
          organizationId: options.organizationId,
        }),
      }),
    } as unknown as ExecutionContext;
  }

  function mockMembership(role: OrgRole): Partial<UserOrganization> {
    return {
      id: "membership-uuid-1",
      userId,
      organizationId,
      role,
    };
  }

  beforeEach(() => {
    reflector = new Reflector();
    userOrgRepo = { findOne: vi.fn() };
    guard = new OrgRolesGuard(
      reflector,
      userOrgRepo as unknown as import("typeorm").Repository<UserOrganization>,
    );
  });

  it("should allow access when no org roles are required", async () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue(undefined);

    const ctx = createMockContext({
      user: { userId, username: "u", roles: [] },
    });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it("should deny access when user is not authenticated", async () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue([OrgRole.MEMBER]);

    const ctx = createMockContext({
      user: undefined,
      params: { id: organizationId },
    });
    await expect(guard.canActivate(ctx)).resolves.toBe(false);
  });

  it("should throw ForbiddenException when organizationId is not present", async () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue([OrgRole.MEMBER]);

    const ctx = createMockContext({
      user: { userId, username: "u", roles: [] },
      params: {},
    });
    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
  });

  it("should throw ForbiddenException when user is not a member of the organization", async () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue([OrgRole.MEMBER]);
    userOrgRepo.findOne.mockResolvedValue(null);

    const ctx = createMockContext({
      user: { userId, username: "u", roles: [] },
      params: { id: organizationId },
    });
    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
  });

  it("should allow OWNER to access OWNER-required endpoints", async () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue([OrgRole.OWNER]);
    userOrgRepo.findOne.mockResolvedValue(mockMembership(OrgRole.OWNER));

    const ctx = createMockContext({
      user: { userId, username: "u", roles: [] },
      params: { id: organizationId },
    });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it("should allow OWNER to access ADMIN-required endpoints", async () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue([OrgRole.ADMIN]);
    userOrgRepo.findOne.mockResolvedValue(mockMembership(OrgRole.OWNER));

    const ctx = createMockContext({
      user: { userId, username: "u", roles: [] },
      params: { id: organizationId },
    });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it("should deny MEMBER access to ADMIN-required endpoints", async () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue([OrgRole.ADMIN]);
    userOrgRepo.findOne.mockResolvedValue(mockMembership(OrgRole.MEMBER));

    const ctx = createMockContext({
      user: { userId, username: "u", roles: [] },
      params: { id: organizationId },
    });
    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
  });

  it("should deny ADMIN access to OWNER-required endpoints", async () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue([OrgRole.OWNER]);
    userOrgRepo.findOne.mockResolvedValue(mockMembership(OrgRole.ADMIN));

    const ctx = createMockContext({
      user: { userId, username: "u", roles: [] },
      params: { id: organizationId },
    });
    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
  });

  it("should prefer req.organizationId over route params", async () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue([OrgRole.MEMBER]);
    userOrgRepo.findOne.mockResolvedValue(mockMembership(OrgRole.MEMBER));

    const ctx = createMockContext({
      user: { userId, username: "u", roles: [] },
      params: { id: "other-org" },
      organizationId,
    });
    const req = ctx.switchToHttp().getRequest<{ organizationId?: string }>();
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(userOrgRepo.findOne).toHaveBeenCalledWith({
      where: { userId, organizationId },
    });
    expect(req.organizationId).toBe(organizationId);
  });

  it("should set req.organizationId from params after membership lookup", async () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue([OrgRole.MEMBER]);
    userOrgRepo.findOne.mockResolvedValue(mockMembership(OrgRole.MEMBER));

    const ctx = createMockContext({
      user: { userId, username: "u", roles: [] },
      params: { id: organizationId },
    });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(
      ctx.switchToHttp().getRequest<{ organizationId?: string }>()
        .organizationId,
    ).toBe(organizationId);
  });

  it("should resolve organizationId from request body when not in params", async () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue([OrgRole.MEMBER]);
    userOrgRepo.findOne.mockResolvedValue(mockMembership(OrgRole.MEMBER));

    const ctx = createMockContext({
      user: { userId, username: "u", roles: [] },
      params: {},
      body: { organizationId },
    });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it("should not trust body.orgId as an organization alias", async () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue([OrgRole.MEMBER]);

    const ctx = createMockContext({
      user: { userId, username: "u", roles: [] },
      params: {},
      body: { orgId: organizationId },
    });
    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    expect(userOrgRepo.findOne).not.toHaveBeenCalled();
  });

  it("should use string role values for lookup (e.g. 'admin')", async () => {
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue(["admin"]);
    userOrgRepo.findOne.mockResolvedValue(mockMembership(OrgRole.ADMIN));

    const ctx = createMockContext({
      user: { userId, username: "u", roles: [] },
      params: { id: organizationId },
    });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });
});
