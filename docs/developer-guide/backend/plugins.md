# Plugin System

Farm combines static feature-module registration with metadata-only external manifest discovery. The current implementation does not dynamically load or execute plugin code at runtime.

## Built-in Feature Modules

Core feature modules are listed in `apps/api/src/feature-modules.ts` in `CORE_FEATURE_MODULES`. Each module can expose static `PLUGIN_METADATA` using the `PluginMetadata` type from `apps/api/src/modules/plugin-manager/interfaces/plugin.interface.ts`:

```typescript
import { Module } from "@nestjs/common";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

@Module({})
export class MyFeatureModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-my-feature",
    version: "1.0.0",
    description: "Adds custom feature capabilities",
  };
}
```

Add the module class to `CORE_FEATURE_MODULES`. `AppModule` calls `PluginManagerModule.forRootModules(CORE_FEATURE_MODULES)`, which imports the listed modules and registers their metadata in `PluginManagerService` at bootstrap. This is static registration during application startup, not runtime dynamic loading. If a module omits `PLUGIN_METADATA`, the fallback metadata is `unknown`, version `0.0.0`, and description `No metadata defined`.

The background worker has a separate list in `WORKER_FEATURE_MODULES` and registers its metadata independently through `WorkerModule`.

## External Plugin Manifests

`PLUGINS_DIR` defaults to `./plugins`. `PluginManagerService.scanDirectory()` runs during `AppModule.onApplicationBootstrap()` and can be triggered again through `POST /api/v1/plugins/reload` (admin only). The scanner checks immediate subdirectories for `plugin.json`:

```text
plugins/
  my-plugin/
    plugin.json
```

Example manifest:

```json
{
  "name": "my-plugin",
  "version": "1.0.0",
  "description": "Adds custom metadata",
  "author": "Example Team"
}
```

The scanner requires `name`, `version`, and `description`; `author` is optional. Invalid JSON or manifests missing required fields are logged and skipped without stopping the scan. Valid manifests register only `name`, `version`, `description`, and `author` in memory.

Current limitations:

- The scanner does not import or execute `main`/entry-point code.
- Manifest fields such as `routes` and `menuItems` are not processed by the scanner.
- Discovered metadata is not persisted to the database and is local to each API process.
- Directory scanning does not create registry entries or plugin instance records.

## Registry and Instance Lifecycle

Registry and instance APIs manage database records separately from metadata discovery:

- `plugin_registry` stores published manifest snapshots, latest version, search metadata, and install counts.
- `plugin_instances` stores per-organization installs with lifecycle status (`installing`, `active`, `disabled`, `error`), health status (`healthy`, `degraded`, `unknown`), configuration, and a manifest snapshot.

`PluginInstanceService.install()` validates the registry manifest with `PluginValidatorService`, verifies dependency instances, persists the instance, and marks it `active`. It does not register the plugin with `PluginManagerService` or load its entry point. `enable()` and `disable()` update the stored status, `uninstall()` deletes the instance record, and `getHealth()` returns the stored health status.

See the [Plugins API](../../api-reference/plugins.md) for endpoint details.

## Best Practices

- **Metadata accuracy**: Keep `PLUGIN_METADATA` names, versions, and descriptions current. Metadata version is static and is not derived from the Farm release version.
- **Module independence**: Avoid unnecessary direct dependencies between feature modules; use shared providers or events for cross-module communication.
- **Do not rely on manifest execution**: Treat external `plugin.json` files as metadata discovery only until a runtime loader is implemented.
- **Avoid secrets**: Metadata is returned by `GET /api/v1/plugins` and is visible to any authenticated user; do not put secrets or sensitive configuration in manifests.
