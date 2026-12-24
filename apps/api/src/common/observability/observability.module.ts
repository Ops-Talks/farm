import { Module } from "@nestjs/common";
import { ObservabilityController } from "./observability.controller.ts";
import { ObservabilityService } from "./observability.service.ts";
import { TracesIngestController } from "./traces-ingest.controller.ts";
import { PyroscopeInitService } from "../../modules/observability/pyroscope-init.service.ts";

@Module({
  controllers: [ObservabilityController, TracesIngestController],
  providers: [ObservabilityService, PyroscopeInitService],
})
export class ObservabilityModule {}
