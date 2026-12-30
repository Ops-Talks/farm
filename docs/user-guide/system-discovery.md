# System Discovery

System Discovery in Farm exposes metadata about built-in feature modules and external plugin manifests. It is a metadata discovery mechanism, not a runtime feature-availability check or a plugin code loader.

## What Is Registered

### Built-in feature modules

Farm registers metadata for the feature modules listed in `CORE_FEATURE_MODULES` in `apps/api/src/feature-modules.ts`. Each module defines `PLUGIN_METADATA` with:

- `name`
- `version`
- `description`
- optional `author`

`AppModule` registers these modules through `PluginManagerModule.forRootModules(CORE_FEATURE_MODULES)` at bootstrap. All built-in modules currently report version `1.0.0`; this is static module metadata, not the Farm release version. Built-in metadata does not currently define `author`.

### External plugin manifests

At startup, Farm scans `PLUGINS_DIR` (default `./plugins`) for subdirectories containing `plugin.json`:

```text
plugins/
  my-plugin/
    plugin.json
```

A manifest is registered when it contains `name`, `version`, and `description`, with optional `author`. The scan uses only those metadata fields. Other manifest fields, including `main`, `routes`, and `menuItems`, are not consumed, and plugin code is not loaded or executed.

Administrators can trigger another scan from the UI or with `POST /api/v1/plugins/reload`. Metadata is kept in memory per API process, so in a multi-replica deployment a reload affects only the replica handling the request unless every replica is reloaded or restarted.

## Where to View It

- **UI**: **Settings -> Plugins** (`/plugins`, page title "Plugin Marketplace"). Requires authentication. It displays the registered metadata with name, version, and description. Authors are not shown in this view. Administrators see **Reload Plugins**.
- **API**: `GET /api/v1/plugins` returns the registered `PluginMetadata` array. It requires a valid JWT; the `admin` role is not required. See the [Plugins API](../api-reference/plugins.md).
- **Menu and route endpoints**: `GET /api/v1/plugins/menu-items` (JWT) and `GET /api/v1/plugins/routes` (JWT + admin) return contributions registered through `PluginManagerService`. Built-in startup and directory scans currently register only metadata, so these endpoints normally return empty arrays.

## Caching and Reload

`GET /api/v1/plugins`, `GET /api/v1/plugins/menu-items`, and `GET /api/v1/plugins/routes` use `CacheInterceptor` with `CACHE_TTL` (default `30` seconds). `POST /api/v1/plugins/reload` rescans the plugin directory and registers new metadata, but it does not clear the server-side cache; the refreshed list can remain stale until the cache TTL expires. The UI reload action invalidates only the client-side query. Other plugin GET endpoints, such as registry and instance endpoints, are not cached.

## Runtime Availability Is Separate

`GET /api/v1/plugins` does not indicate whether optional integrations are configured or usable. Use `GET /api/v1/features/availability` (JWT) for runtime availability flags under `kubernetes`, `cost`, `registry`, `helm`, `istio`, and `linkerd`, each shaped as `{ "available": boolean }`.

Plugin registry and instance lifecycle APIs (`/api/v1/plugins/registry` and `/api/v1/plugins/instances`) are also separate. Installing a registry plugin creates a database instance record and tracks lifecycle and health status; it does not load plugin code or add the plugin to `GET /api/v1/plugins`.

## Developer Details

See the [Plugin System](../developer-guide/backend/plugins.md) developer guide for metadata definitions, `CORE_FEATURE_MODULES`, and external manifest scanning details.
