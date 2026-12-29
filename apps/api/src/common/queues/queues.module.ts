import { Module, DynamicModule } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { BullModule } from "@nestjs/bullmq";
import { BullBoardModule } from "@bull-board/nestjs";
import { ExpressAdapter } from "@bull-board/express";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { NotificationProcessor } from "./notification.processor.ts";
import { NotificationListenerService } from "./notification-listener.service.ts";
import { QueuesService } from "./queues.service.ts";
import { QueuesController } from "./queues.controller.ts";
import { QUEUE_NAMES } from "./queue-names.ts";
import { backgroundJobProviders } from "../background-jobs/background-jobs.config.ts";

export { QUEUE_NAMES } from "./queue-names.ts";

@Module({})
export class QueuesModule {
  static register(): DynamicModule {
    const isTest = process.env.NODE_ENV === "test";

    if (isTest) {
      return {
        module: QueuesModule,
        global: true,
        controllers: [QueuesController],
        providers: [QueuesService, NotificationListenerService],
      };
    }

    return {
      module: QueuesModule,
      global: true,
      imports: [
        BullModule.forRootAsync({
          imports: [ConfigModule],
          inject: [ConfigService],
          useFactory: (configService: ConfigService) => ({
            connection: {
              host: configService.get<string>("cache.redisHost") || "localhost",
              port: configService.get<number>("cache.redisPort") ?? 6379,
            },
          }),
        }),
        BullModule.registerQueue(
          { name: QUEUE_NAMES.CATALOG_DISCOVERY },
          { name: QUEUE_NAMES.NOTIFICATIONS },
          { name: QUEUE_NAMES.PIPELINE_EXECUTION },
          { name: QUEUE_NAMES.COMPLIANCE_AUDIT },
          { name: QUEUE_NAMES.KEYCLOAK_SYNC },
          { name: QUEUE_NAMES.DOCS_BUILD },
        ),
        BullBoardModule.forRoot({
          route: "/admin/queues",
          adapter: ExpressAdapter,
        }),
        BullBoardModule.forFeature(
          { name: QUEUE_NAMES.CATALOG_DISCOVERY, adapter: BullMQAdapter },
          { name: QUEUE_NAMES.NOTIFICATIONS, adapter: BullMQAdapter },
          { name: QUEUE_NAMES.PIPELINE_EXECUTION, adapter: BullMQAdapter },
          { name: QUEUE_NAMES.COMPLIANCE_AUDIT, adapter: BullMQAdapter },
          { name: QUEUE_NAMES.KEYCLOAK_SYNC, adapter: BullMQAdapter },
          { name: QUEUE_NAMES.DOCS_BUILD, adapter: BullMQAdapter },
        ),
      ],
      controllers: [QueuesController],
      providers: [
        ...backgroundJobProviders([NotificationProcessor]),
        NotificationListenerService,
        QueuesService,
      ],
    };
  }
}
