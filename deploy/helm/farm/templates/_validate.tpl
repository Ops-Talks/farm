{{/*
farm.validateValues — Guards that run on every render when api.existingSecret is
not set. Both checks are skipped entirely when existingSecret is configured
because the secret is managed externally and the chart has no visibility into
its contents.
*/}}
{{- define "farm.validateValues" -}}

{{- /* ── FARM-S576: JWT_SECRET strength check ────────────────────────────── */}}
{{- if not .Values.api.existingSecret -}}
  {{- $jwt := .Values.api.secrets.JWT_SECRET | default "" -}}
  {{- $placeholder := "change-me-this-must-be-at-least-32-characters-long" -}}
  {{- if eq $jwt $placeholder -}}
    {{- fail "FARM-S576: api.secrets.JWT_SECRET is set to the placeholder default value. Provide a unique secret (>=32 chars) or configure api.existingSecret to reference an externally managed Kubernetes Secret." -}}
  {{- end -}}
  {{- if lt (len $jwt) 32 -}}
    {{- fail (printf "FARM-S576: api.secrets.JWT_SECRET must be at least 32 characters long (current length: %d). Provide a stronger value or configure api.existingSecret." (len $jwt)) -}}
  {{- end -}}
{{- end -}}

{{- /* ── Credential encryption key validation ────────────────────────────── */}}
{{- if not .Values.api.existingSecret -}}
  {{- $credKey := toString (.Values.api.secrets.CREDENTIAL_ENCRYPTION_KEY | default "") -}}
  {{- if eq $credKey "" -}}
    {{- fail "api.secrets.CREDENTIAL_ENCRYPTION_KEY is required. Provide a 32-byte key encoded as 64-character hex (openssl rand -hex 32) or base64, or configure api.existingSecret." -}}
  {{- end -}}
  {{- $isHex := regexMatch "^[0-9a-fA-F]{64}$" $credKey -}}
  {{- $isBase64 := regexMatch "^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=?$" $credKey -}}
  {{- if and (not $isHex) (not $isBase64) -}}
    {{- fail "api.secrets.CREDENTIAL_ENCRYPTION_KEY must be a 32-byte key encoded as 64-character hex or base64." -}}
  {{- end -}}
  {{- if $isBase64 -}}
    {{- $padded := ternary $credKey (printf "%s=" $credKey) (eq (len $credKey) 44) -}}
    {{- if ne (len (b64dec $padded)) 32 -}}
      {{- fail "api.secrets.CREDENTIAL_ENCRYPTION_KEY base64 value must decode to exactly 32 bytes." -}}
    {{- end -}}
  {{- end -}}
{{- end -}}

{{- /* ── Background jobs coherence: worker OR API jobs ──────────────────── */}}
{{- $apiEnv := .Values.api.env | default (dict) -}}
{{- $workerEnabled := .Values.worker.enabled -}}
{{- $apiRunBackgroundJobs := lower (trim (toString ((get $apiEnv "RUN_BACKGROUND_JOBS") | default ""))) -}}
{{- if $workerEnabled -}}
  {{- if ne $apiRunBackgroundJobs "false" -}}
    {{- fail "worker.enabled=true requires api.env.RUN_BACKGROUND_JOBS=\"false\" so only the worker processes background jobs. Set worker.enabled=false and RUN_BACKGROUND_JOBS=\"true\" to run jobs inside the API." -}}
  {{- end -}}
{{- else -}}
  {{- if ne $apiRunBackgroundJobs "true" -}}
    {{- fail "worker.enabled=false requires api.env.RUN_BACKGROUND_JOBS=\"true\" so the API process runs BullMQ processors and cron schedules." -}}
  {{- end -}}
{{- end -}}
{{- range $item := (.Values.api.extraEnv | default list) -}}
  {{- if and (kindIs "map" $item) (eq (toString (get $item "name" | default "")) "RUN_BACKGROUND_JOBS") -}}
    {{- fail "api.extraEnv must not set reserved variable RUN_BACKGROUND_JOBS; use api.env.RUN_BACKGROUND_JOBS so Helm can validate worker/API coherence." -}}
  {{- end -}}
{{- end -}}
{{- range $item := (.Values.worker.extraEnv | default list) -}}
  {{- if and (kindIs "map" $item) (eq (toString (get $item "name" | default "")) "RUN_BACKGROUND_JOBS") -}}
    {{- fail "worker.extraEnv must not set reserved variable RUN_BACKGROUND_JOBS; the worker always runs with RUN_BACKGROUND_JOBS=true." -}}
  {{- end -}}
{{- end -}}

{{- /* ── CORS and Swagger validation ─────────────────────────────────────── */}}
{{- $nodeEnv := toString ($apiEnv.NODE_ENV | default "production") -}}
{{- $isProduction := or (eq $nodeEnv "production") (eq $nodeEnv "provision") -}}
{{- $allowedOrigins := toString ($apiEnv.ALLOWED_ORIGINS | default "") -}}
{{- range $entry := splitList "," $allowedOrigins -}}
  {{- $origin := trim $entry -}}
  {{- if $origin -}}
    {{- if and $isProduction (contains "*" $origin) -}}
      {{- fail (printf "ALLOWED_ORIGINS must not contain wildcard '*' in production (found %q). Configure explicit http(s) origins." $origin) -}}
    {{- end -}}
    {{- if not (regexMatch "^https?://[^/?#@[:space:]]+$" $origin) -}}
      {{- fail (printf "ALLOWED_ORIGINS entry %q is not a valid http(s) origin." $origin) -}}
    {{- end -}}
  {{- end -}}
{{- end -}}
{{- $swaggerEnabled := eq (lower (toString ($apiEnv.SWAGGER_ENABLED | default "false"))) "true" -}}
{{- if and $isProduction $swaggerEnabled -}}
  {{- $swaggerUser := trim (toString ($apiEnv.SWAGGER_USER | default "")) -}}
  {{- if eq $swaggerUser "" -}}
    {{- fail "SWAGGER_USER is required when api.env.SWAGGER_ENABLED=true in production." -}}
  {{- end -}}
  {{- if not .Values.api.existingSecret -}}
    {{- $swaggerPassword := toString (.Values.api.secrets.SWAGGER_PASSWORD | default "") -}}
    {{- if lt (len $swaggerPassword) 16 -}}
      {{- fail (printf "api.secrets.SWAGGER_PASSWORD must be at least 16 characters when api.env.SWAGGER_ENABLED=true in production (current length: %d)." (len $swaggerPassword)) -}}
    {{- end -}}
  {{- end -}}
{{- end -}}

{{- /* ── FARM-S583: externalDatabase.host required when subchart is off ───── */}}
{{- /*
     When postgresql.enabled=false the application connects to an operator-
     managed database. An empty externalDatabase.host makes the migration Job
     and the API pod silently connect to nothing, causing obscure failures at
     runtime instead of a loud error at deploy time.
*/}}
{{- if and (not .Values.postgresql.enabled) (not .Values.externalDatabase.host) -}}
  {{- fail "FARM-S583: When postgresql.enabled=false, externalDatabase.host must be set. Configure externalDatabase.host (or externalDatabase.existingSecret) to point to your production database, or set postgresql.enabled=true to use the bundled subchart (dev/staging only)." -}}
{{- end -}}
{{- if and (not .Values.redis.enabled) (empty .Values.externalRedis.host) }}
{{- fail "externalRedis.host is required when redis.enabled is false. Set externalRedis.host to your Redis endpoint." }}
{{- end }}
{{- if and .Values.prometheusRule.enabled (eq (default "" .Values.prometheusRule.alertmanagerReceiverName) "") -}}
  {{- fail "FARM-S587: prometheusRule.alertmanagerReceiverName must be set when prometheusRule.enabled=true. Set it to a valid Alertmanager receiver name (e.g. \"pagerduty\", \"slack-farm-alerts\") or to \"null\" in non-production environments to use the built-in no-op receiver." -}}
{{- end -}}
{{- end -}}
