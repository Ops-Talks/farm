# Getting Started

This guide helps you start using Farm after you have installed it.

## Choose an installation path

Farm supports Kubernetes/Helm for production and staging, Docker Compose for local evaluation and demos, and local source for development. Follow the [Installation guide](installation.md) to choose a path and complete the prerequisites, secrets, and installation commands.

- **Kubernetes:** install the published OCI Helm chart with `helm install`, then optionally port-forward the API and Web services for local verification.
- **Docker Compose:** run `make up-docker` for PostgreSQL, Redis, API, and Web, or `make up-all` to include observability and MkDocs.
- **Local source:** configure `.env` for host processes, start PostgreSQL and Redis in Docker, apply migrations, then run `npm run api:dev` and `npm run web:dev -- --port 3001` from the repository root.

## Verifying the installation

For the Docker Compose and local source paths, verify Farm at these local endpoints:

- **Health Status**: `http://localhost:3000/api/health`
- **Interactive Documentation**: `http://localhost:3000/api/docs` (disabled by default; set `SWAGGER_ENABLED=true`, `SWAGGER_USER`, and `SWAGGER_PASSWORD`)
- **Web UI**: `http://localhost:3001`

For Kubernetes, use your configured ingress hostnames or port-forward the services as described in the [Installation guide](installation.md#kubernetes-with-helm), then verify the health endpoint.

## Configuration

### Port Configuration

The API listens on port 3000 and the Web UI on port 3001 by default. For local source development, change the API port with the `PORT` environment variable:

```bash
PORT=8080 npm run api:dev
```

## First Steps

After installation, you can:

1. **Register a User**: Create your first user account using the authentication API
2. **Add Components**: Register software components in the catalog
3. **Create Documentation**: Add documentation entries for your components

## Example: Logging In

After seeding the database in a development environment (see [Development Setup](../developer-guide/setup.md#seeding-sample-data)), you can log in with the sample admin account:

```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "username": "admin",
    "password": "Admin1234"
  }'
```

The response includes a JWT access token and a refresh token. Use the access token in subsequent requests:

```bash
curl -X GET http://localhost:3000/api/v1/catalog/components \
  -H "Authorization: Bearer <your-token>" \
  -H "X-Organization-Id: <org-id>"
```

Users are created via the database seed (development) or by an existing admin through the admin user management API (production).

## Example: Adding Your First Component

After logging in, register a component in the catalog:

```bash
curl -X POST http://localhost:3000/api/v1/catalog/components \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <your-token>" \
  -H "X-Organization-Id: <org-id>" \
  -d '{
    "name": "my-first-service",
    "kind": "service",
    "description": "My first service in Farm",
    "owner": "platform-team",
    "lifecycle": "experimental"
  }'
```

## Next Steps

- Review the [Installation guide](installation.md) for Kubernetes/Helm, Docker Compose, and local source deployment details
- Read the [Production Deployment Guide](production.md) for hardening, secrets, and Kubernetes operations
- Learn more about the [Catalog](catalog.md) to manage your software components
- Explore [Documentation Management](documentation.md) to organize technical docs
- Read about [Authentication](authentication.md) for user management



