import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { KubernetesModule } from "../kubernetes/kubernetes.module.ts";
import { Deployment } from "../environments/entities/deployment.entity.ts";
import { Component } from "../catalog/entities/component.entity.ts";
import { Environment } from "../environments/entities/environment.entity.ts";
import { HelmService } from "./helm.service.ts";
import { HelmController } from "./helm.controller.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

/**
 * Feature module for Helm chart integration.
 * Provides Helm release discovery from Kubernetes Secrets and
 * synchronization of releases as Farm Deployment records.
 */
@Module({
  imports: [
    KubernetesModule,
    TypeOrmModule.forFeature([Deployment, Component, Environment]),
  ],
  controllers: [HelmController],
  providers: [HelmService],
  exports: [HelmService],
})
export class HelmModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-helm",
    version: "1.0.0",
    description: "Helm chart integration and release discovery",
  };
}
