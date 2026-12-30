# Cloud Integrations API

Base path: `/api/v1/cloud`

All endpoints require authentication via `Authorization: Bearer <token>` and organization context via `X-Organization-Id: <org-uuid>`. Organization membership is validated by `OrgRequiredGuard`; authorization uses `CLOUD_READ` or `CLOUD_MANAGE` permissions.

---

## GET /resources

Discover cloud resources across connected providers for the resolved organization.

**Permission:** `CLOUD_READ`

**Query Parameters**

| Parameter | Required | Description |
|-----------|----------|-------------|
| `provider` | No | Filter by provider: `aws`, `gcp`, or `azure` |

**Response `200 OK`**

```json
[
  {
    "provider": "aws",
    "resourceId": "arn:aws:ecs:us-east-1:123456789:service/prod/my-api",
    "resourceType": "ecs:service",
    "name": "my-api",
    "region": "us-east-1",
    "tags": {
      "farm:component": "my-api",
      "farm:environment": "production"
    },
    "linkedComponentId": "comp-uuid"
  }
]
```

Returns an empty array when no providers are connected.

---

## GET /cost

Get aggregated cloud spend across all connected providers for the resolved organization.

**Permission:** `CLOUD_READ`

**Query Parameters**

| Parameter | Required | Default | Description |
|-----------|----------|---------|-------------|
| `days` | No | `30` | Number of days to look back (integer, `1..365`) |

**Response `200 OK`**

```json
[
  {
    "provider": "aws",
    "entries": [
      {
        "environment": "production",
        "component": "my-api",
        "cost": 120.00,
        "currency": "USD"
      },
      {
        "environment": "staging",
        "cost": 60.50,
        "currency": "USD"
      }
    ]
  }
]
```

Returns an empty array when no providers are connected.

---

## POST /secrets/resolve

Resolve a secret reference string to its plain-text value for the resolved organization.

**Permission:** `CLOUD_MANAGE`

**Request Body**

```json
{
  "ref": "arn:aws:secretsmanager:us-east-1:123456789:secret:prod/db-password"
}
```

Supported reference formats:

| Provider | Format |
|----------|--------|
| AWS Secrets Manager | `arn:aws:secretsmanager:{region}:{account}:secret:{name}` |
| GCP Secret Manager | `gcp:projects/{project}/secrets/{name}/versions/{version}` |
| Azure Key Vault | `azure:{vaultUrl}:{secretName}` |

**Response `200 OK`**

```json
{
  "value": "super-secret-value"
}
```

**Response `400 Bad Request`**

```json
{
  "statusCode": 400,
  "message": "Unrecognized secret reference format"
}
```

---

## GET /providers

List cloud providers that have active credentials configured for the resolved organization.

**Permission:** `CLOUD_READ`

**Response `200 OK`**

```json
{
  "providers": ["aws", "azure"]
}
```

Returns `{ "providers": [] }` when no credentials are configured.
