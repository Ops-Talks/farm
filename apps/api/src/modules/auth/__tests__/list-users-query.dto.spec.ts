import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { OrgRole } from "@farm/types";
import { ListUsersQueryDto } from "../dto/list-users-query.dto.ts";

function validate(value: unknown) {
  const instance = plainToInstance(ListUsersQueryDto, value);
  return { instance, errors: validateSync(instance) };
}

describe("ListUsersQueryDto", () => {
  it("accepts valid filters and transforms numeric pagination", () => {
    const { instance, errors } = validate({
      orgId: "550e8400-e29b-41d4-a716-446655440000",
      search: "alice",
      role: OrgRole.ADMIN,
      page: "2",
      pageSize: "50",
    });
    expect(errors).toHaveLength(0);
    expect(instance.page).toBe(2);
    expect(instance.pageSize).toBe(50);
  });

  it.each(["abc", "0", "-1"])("rejects invalid page value %s", (page) => {
    const { errors } = validate({ page });
    expect(errors.length).toBeGreaterThan(0);
  });

  it("rejects pageSize above 100", () => {
    const { errors } = validate({ pageSize: "101" });
    expect(errors.length).toBeGreaterThan(0);
  });

  it("rejects an invalid role", () => {
    const { errors } = validate({ role: "invalid" });
    expect(errors.length).toBeGreaterThan(0);
  });

  it("rejects a non-UUID orgId", () => {
    const { errors } = validate({ orgId: "org-1" });
    expect(errors.length).toBeGreaterThan(0);
  });
});
