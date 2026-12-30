import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import {
  AnalyticsQueryDto,
  AnalyticsReport,
  ExportAnalyticsQueryDto,
} from "../dto/analytics-query.dto.ts";

function validate<T extends object>(cls: new () => T, value: unknown) {
  const instance = plainToInstance(cls, value);
  return { instance, errors: validateSync(instance) };
}

describe("AnalyticsQueryDto", () => {
  it("defaults days to 30 when omitted", () => {
    const { instance, errors } = validate(AnalyticsQueryDto, {});
    expect(errors).toHaveLength(0);
    expect(instance.days).toBe(30);
  });

  it("accepts valid days and UUID filters", () => {
    const { instance, errors } = validate(AnalyticsQueryDto, {
      days: "14",
      componentId: "550e8400-e29b-41d4-a716-446655440000",
      environmentId: "550e8400-e29b-41d4-a716-446655440001",
    });
    expect(errors).toHaveLength(0);
    expect(instance.days).toBe(14);
  });

  it.each(["abc", "0", "-1", "366"])(
    "rejects invalid days value %s",
    (days) => {
      const { errors } = validate(AnalyticsQueryDto, { days });
      expect(errors.length).toBeGreaterThan(0);
    },
  );

  it("rejects a non-UUID componentId", () => {
    const { errors } = validate(AnalyticsQueryDto, {
      componentId: "not-a-uuid",
    });
    expect(errors.length).toBeGreaterThan(0);
  });
});

describe("ExportAnalyticsQueryDto", () => {
  it("accepts supported report values", () => {
    const { errors } = validate(ExportAnalyticsQueryDto, {
      report: AnalyticsReport.DORA,
      days: "7",
    });
    expect(errors).toHaveLength(0);
  });

  it("rejects unsupported report values", () => {
    const { errors } = validate(ExportAnalyticsQueryDto, {
      report: "invalid",
    });
    expect(errors.length).toBeGreaterThan(0);
  });

  it("requires report", () => {
    const { errors } = validate(ExportAnalyticsQueryDto, {});
    expect(errors.length).toBeGreaterThan(0);
  });
});
