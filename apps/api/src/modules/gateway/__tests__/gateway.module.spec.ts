import { vi } from "vitest";
vi.mock("@aws-sdk/client-api-gateway", () => ({
  APIGatewayClient: vi.fn().mockImplementation(function () {
    return { send: vi.fn() };
  }),
  GetRestApisCommand: vi.fn(),
  GetResourcesCommand: vi.fn(),
}));
vi.mock("@aws-sdk/client-cloudwatch", () => ({
  CloudWatchClient: vi.fn().mockImplementation(function () {
    return { send: vi.fn() };
  }),
  GetMetricStatisticsCommand: vi.fn(),
}));
import { ConfigService } from "@nestjs/config";
import { gatewayAdaptersFactory } from "../gateway.module.ts";
import { KongAdapter } from "../adapters/kong.adapter.ts";
import { AwsApiGatewayAdapter } from "../adapters/aws-api-gateway.adapter.ts";
import { HttpCircuitBreakerService } from "../../../common/http/http-circuit-breaker.service.ts";

function buildConfig(values: Record<string, boolean>): ConfigService {
  return {
    get: vi.fn((key: string) => values[key] ?? false),
  } as unknown as ConfigService;
}

const mockCb = {
  fire: vi.fn((_, fn: () => unknown) => fn()),
} as unknown as HttpCircuitBreakerService;

describe("gatewayAdaptersFactory", () => {
  it("returns an empty array when neither Kong nor AWS is enabled", () => {
    const result = gatewayAdaptersFactory(buildConfig({}), mockCb);
    expect(result).toHaveLength(0);
  });

  it("returns a KongAdapter when only Kong is enabled", () => {
    const result = gatewayAdaptersFactory(
      buildConfig({ "gateway.kong.enabled": true }),
      mockCb,
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toBeInstanceOf(KongAdapter);
  });

  it("returns an AwsApiGatewayAdapter when only AWS is enabled", () => {
    const result = gatewayAdaptersFactory(
      buildConfig({ "gateway.aws.enabled": true }),
      mockCb,
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toBeInstanceOf(AwsApiGatewayAdapter);
  });

  it("returns both adapters when Kong and AWS are both enabled", () => {
    const result = gatewayAdaptersFactory(
      buildConfig({
        "gateway.kong.enabled": true,
        "gateway.aws.enabled": true,
      }),
      mockCb,
    );
    expect(result).toHaveLength(2);
    expect(result[0]).toBeInstanceOf(KongAdapter);
    expect(result[1]).toBeInstanceOf(AwsApiGatewayAdapter);
  });
});
