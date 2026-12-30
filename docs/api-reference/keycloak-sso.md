# Keycloak SSO API

Base path: `/api/v1`

All endpoints require authentication via `Authorization: Bearer {token}` unless noted.

## OIDC Login Flow

### Initiate Keycloak Login

```http
GET /auth/keycloak?orgId={orgId}
```

Redirects the browser to the Keycloak authorization endpoint for the organization's configured realm. No authentication token required.

If the organization has no Keycloak credential configured, redirects to `/?error=keycloak_not_configured`.

### Keycloak Callback

```http
GET /auth/keycloak/callback
```

Handles the OIDC redirect from Keycloak. On success, returns:

```json
{
  "user": {
    "id": "uuid",
    "username": "jdoe",
    "email": "jdoe@example.com",
    "roles": ["user"]
  },
  "token": "eyJ...",
  "refreshToken": "abc123..."
}
```

## Group Sync

### Trigger Manual Sync

```http
POST /auth/keycloak/sync/:orgId
```

Requires admin role. Enqueues a `keycloak-sync` BullMQ job for the organization.

**Response:**
```json
{ "queued": true }
```

The sync job:
1. Fetches all Keycloak Groups via the Admin REST API
2. Creates Farm Teams for groups that do not already exist (matched by `externalId`)
3. Fetches group members and adds matching Farm users (matched by email) to each team

## Keycloak Credential Management

Keycloak credentials are managed through the standard Integration Credentials API. All routes require `Authorization: Bearer <token>` and `X-Organization-Id: <org-uuid>`.

### List Keycloak Credentials

```http
GET /integrations/credentials
Authorization: Bearer <token>
X-Organization-Id: <org-uuid>
```

Requires `INTEGRATION_CREDENTIAL_READ`. The endpoint returns all credentials for the resolved organization; there is no `orgId` or `type` query parameter. Filter the response by `type === "keycloak"` if only Keycloak credentials are needed.

### Create Keycloak Credential

```http
POST /integrations/credentials
Authorization: Bearer <token>
X-Organization-Id: <org-uuid>
Content-Type: application/json
```

Requires `INTEGRATION_CREDENTIAL_MANAGE` (admin or owner). **Body:**
```json
{
  "type": "keycloak",
  "name": "Production Keycloak",
  "plainValue": "{\"keycloakUrl\":\"https://keycloak.example.com\",\"realm\":\"farm-prod\",\"clientId\":\"farm-client\",\"clientSecret\":\"secret\"}"
}
```

The `plainValue` field is a JSON string containing the Keycloak connection details. Farm encrypts it at rest using AES-256-GCM and stores the key version in `encryptionKeyVersion`.

### Delete Keycloak Credential

```http
DELETE /integrations/credentials/:id
Authorization: Bearer <token>
X-Organization-Id: <org-uuid>
```

Requires `INTEGRATION_CREDENTIAL_MANAGE` (admin or owner).

## Pipeline Secret URI Scheme

Pipeline stage configs may reference Keycloak client credentials using the `keycloak://` URI scheme:

```text
keycloak://{realm}/{clientId}
```

At pipeline execution time, Farm:
1. Loads the org's Keycloak credential
2. Calls `POST {keycloakUrl}/realms/{realm}/protocol/openid-connect/token` with `grant_type=client_credentials`
3. Caches the resulting access token until 30 seconds before expiry
4. Substitutes the token value into the stage config

**Example stage config:**
```json
{
  "MY_SERVICE_TOKEN": "keycloak://farm-prod/my-service-client"
}
```


