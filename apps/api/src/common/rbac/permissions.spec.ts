import { Permission, RolePermissions } from "@farm/types";
import { OrgRole } from "@farm/types";

describe("RolePermissions", () => {
  it("defines an entry for every OrgRole", () => {
    const roles = Object.values(OrgRole);
    roles.forEach((role) => {
      expect(RolePermissions[role]).toBeDefined();
      expect(Array.isArray(RolePermissions[role])).toBe(true);
    });
  });

  describe("VIEWER", () => {
    it("has all read permissions", () => {
      expect(RolePermissions[OrgRole.VIEWER]).toEqual(
        expect.arrayContaining([
          Permission.CLOUD_READ,
          Permission.ALERTING_READ,
          Permission.INTEGRATION_READ,
          Permission.INTEGRATION_CREDENTIAL_READ,
          Permission.KUBERNETES_READ,
          Permission.ANALYTICS_READ,
        ]),
      );
    });

    it("does not have write or manage permissions", () => {
      expect(RolePermissions[OrgRole.VIEWER]).not.toContain(
        Permission.CATALOG_WRITE,
      );
      expect(RolePermissions[OrgRole.VIEWER]).not.toContain(
        Permission.CLOUD_MANAGE,
      );
      expect(RolePermissions[OrgRole.VIEWER]).not.toContain(
        Permission.ALERTING_WRITE,
      );
      expect(RolePermissions[OrgRole.VIEWER]).not.toContain(
        Permission.INTEGRATION_WRITE,
      );
      expect(RolePermissions[OrgRole.VIEWER]).not.toContain(
        Permission.INTEGRATION_CREDENTIAL_MANAGE,
      );
      expect(RolePermissions[OrgRole.VIEWER]).not.toContain(
        Permission.KUBERNETES_MANAGE,
      );
    });
  });

  describe("MEMBER", () => {
    it("has all VIEWER permissions", () => {
      RolePermissions[OrgRole.VIEWER].forEach((perm) => {
        expect(RolePermissions[OrgRole.MEMBER]).toContain(perm);
      });
    });

    it("can write catalog entries", () => {
      expect(RolePermissions[OrgRole.MEMBER]).toContain(
        Permission.CATALOG_WRITE,
      );
    });

    it("can trigger pipelines", () => {
      expect(RolePermissions[OrgRole.MEMBER]).toContain(
        Permission.PIPELINE_TRIGGER,
      );
    });

    it("cannot delete catalog entries", () => {
      expect(RolePermissions[OrgRole.MEMBER]).not.toContain(
        Permission.CATALOG_DELETE,
      );
    });

    it("cannot delete pipelines", () => {
      expect(RolePermissions[OrgRole.MEMBER]).not.toContain(
        Permission.PIPELINE_DELETE,
      );
    });

    it("cannot manage teams", () => {
      expect(RolePermissions[OrgRole.MEMBER]).not.toContain(
        Permission.TEAM_MANAGE,
      );
    });

    it("cannot manage the organization", () => {
      expect(RolePermissions[OrgRole.MEMBER]).not.toContain(
        Permission.ORG_MANAGE,
      );
    });

    it("cannot manage cloud, alerting, integrations, or kubernetes", () => {
      expect(RolePermissions[OrgRole.MEMBER]).not.toContain(
        Permission.CLOUD_MANAGE,
      );
      expect(RolePermissions[OrgRole.MEMBER]).not.toContain(
        Permission.ALERTING_WRITE,
      );
      expect(RolePermissions[OrgRole.MEMBER]).not.toContain(
        Permission.INTEGRATION_WRITE,
      );
      expect(RolePermissions[OrgRole.MEMBER]).not.toContain(
        Permission.INTEGRATION_CREDENTIAL_MANAGE,
      );
      expect(RolePermissions[OrgRole.MEMBER]).not.toContain(
        Permission.KUBERNETES_MANAGE,
      );
    });
  });

  describe("ADMIN", () => {
    it("has all MEMBER permissions", () => {
      const memberPerms = RolePermissions[OrgRole.MEMBER];
      memberPerms.forEach((perm) => {
        expect(RolePermissions[OrgRole.ADMIN]).toContain(perm);
      });
    });

    it("can delete catalog entries", () => {
      expect(RolePermissions[OrgRole.ADMIN]).toContain(
        Permission.CATALOG_DELETE,
      );
    });

    it("can delete pipelines", () => {
      expect(RolePermissions[OrgRole.ADMIN]).toContain(
        Permission.PIPELINE_DELETE,
      );
    });

    it("can manage teams", () => {
      expect(RolePermissions[OrgRole.ADMIN]).toContain(Permission.TEAM_MANAGE);
    });

    it("can manage cloud, alerting, integrations, and kubernetes", () => {
      expect(RolePermissions[OrgRole.ADMIN]).toContain(Permission.CLOUD_MANAGE);
      expect(RolePermissions[OrgRole.ADMIN]).toContain(
        Permission.ALERTING_WRITE,
      );
      expect(RolePermissions[OrgRole.ADMIN]).toContain(
        Permission.INTEGRATION_WRITE,
      );
      expect(RolePermissions[OrgRole.ADMIN]).toContain(
        Permission.INTEGRATION_CREDENTIAL_MANAGE,
      );
      expect(RolePermissions[OrgRole.ADMIN]).toContain(
        Permission.KUBERNETES_MANAGE,
      );
    });

    it("cannot manage the organization", () => {
      expect(RolePermissions[OrgRole.ADMIN]).not.toContain(
        Permission.ORG_MANAGE,
      );
    });
  });

  describe("OWNER", () => {
    it("has all ADMIN permissions", () => {
      const adminPerms = RolePermissions[OrgRole.ADMIN];
      adminPerms.forEach((perm) => {
        expect(RolePermissions[OrgRole.OWNER]).toContain(perm);
      });
    });

    it("can manage the organization", () => {
      expect(RolePermissions[OrgRole.OWNER]).toContain(Permission.ORG_MANAGE);
    });

    it("grants every defined permission", () => {
      const allPerms = Object.values(Permission);
      allPerms.forEach((perm) => {
        expect(RolePermissions[OrgRole.OWNER]).toContain(perm);
      });
    });
  });
});
