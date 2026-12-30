# Plugins API

The Plugins API exposes plugin metadata discovery, the plugin registry, and plugin instance lifecycle endpoints.

All endpoints require a valid JWT (`Authorization: Bearer <token>`) because `JwtAuthGuard` is registered globally. Endpoints marked **Admin** also require the `admin` role. For interactive documentation, including complete schemas and request/response examples, see the [Swagger UI](/api/docs).

## Discovery Endpoints

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `GET` | `/api/v1/plugins` | List metadata for all registered plugins | JWT |
| `GET` | `/api/v1/plugins/menu-items` | Get registered plugin menu-item contributions | JWT |
| `GET` | `/api/v1/plugins/routes` | Get registered plugin route contributions | JWT + Admin |
| `POST` | `/api/v1/plugins/reload` | Rescan `PLUGINS_DIR` and register manifest metadata; returns the discovered manifests | JWT + Admin |

`GET /api/v1/plugins` returns metadata registered at startup from `CORE_FEATURE_MODULES` plus metadata discovered by scanning `PLUGINS_DIR` for `plugin.json` files. It is not an admin-only endpoint.

## Registry Endpoints

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `GET` | `/api/v1/plugins/registry` | Search registry entries (`q`, `category`) | JWT |
| `POST` | `/api/v1/plugins/registry` | Publish a plugin manifest to the registry | JWT + Admin |
| `GET` | `/api/v1/plugins/registry/:pluginId` | Get a registry entry by plugin ID | JWT |
| `GET` | `/api/v1/plugins/registry/:pluginId/versions` | Get the version history for a registry plugin | JWT |

## Instance Lifecycle Endpoints

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `GET` | `/api/v1/plugins/instances` | List plugin instances, optionally filtered by `orgId` | JWT |
| `POST` | `/api/v1/plugins/:pluginId/install` | Install a registry plugin for an organization | JWT + Admin |
| `POST` | `/api/v1/plugins/:id/enable` | Enable a disabled plugin instance | JWT + Admin |
| `POST` | `/api/v1/plugins/:id/disable` | Disable an active plugin instance | JWT + Admin |
| `DELETE` | `/api/v1/plugins/:id` | Uninstall a plugin instance | JWT + Admin |
| `GET` | `/api/v1/plugins/:id/health` | Get the stored health status of a plugin instance | JWT |

## Behavior and Caching

- `PluginMetadata` contains `name`, `version`, `description`, and optional `author`. Built-in core metadata currently uses version `1.0.0` and does not define `author`.
- Startup and directory scans register metadata only. They do not load `main`/entry-point code, execute plugin code, or consume manifest `routes` and `menuItems` fields.
- Registry and instance records are separate from the `/api/v1/plugins` metadata list. Installing a registry plugin persists an instance record and lifecycle status; it does not load code or add the plugin to the discovery list.
- Only `GET /api/v1/plugins`, `GET /api/v1/plugins/menu-items`, and `GET /api/v1/plugins/routes` use automatic response caching (`CacheInterceptor`). Cache TTL is configured by `CACHE_TTL` (default `30` seconds). `POST /api/v1/plugins/reload` does not clear the server-side cache, so discovery responses can remain stale until the TTL expires.
