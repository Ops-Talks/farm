# Developer Guide

Welcome to the Farm Developer Guide. This section provides comprehensive documentation for developers who want to contribute to Farm or deploy it in their environment.

## Overview

Farm is a full-stack application consisting of a **NestJS backend** (API, database, queues, WebSockets) and a **Next.js frontend** (dashboard, catalog browser, monitoring). This guide is organized into shared topics and stack-specific sections.

## Getting Started

If you are new to Farm development, start with the [Development Setup](setup.md) guide to configure your environment.

## What's New (Phase 51-54)

Recent improvements to the development workflow and Kubernetes deployment:

- **Database Seeding**: Seed Job pattern for post-install data population (Phase 51)
- **Helm Test Hooks**: Automated health checks for API, Web, and database connectivity in KinD and production (Phase 52-53)
- **Migration Improvements**: Refined pre-install hook weights and migration-config/secret handling (Phase 51-53)
- **Security Context**: Fixed runAsUser numeric UIDs for container image compatibility (Phase 52-53)

See the [Backend Developer Guide](backend/index.md#database-migrations-and-seeding) for implementation details.

## Backend

The [Backend Developer Guide](backend/index.md) covers the NestJS API server:

| Topic | Description |
|-------|-------------|
| [Architecture](backend/architecture.md) | Module structure, request flow, data storage, and caching |
| [Plugin System](backend/plugins.md) | Feature module metadata registration and external plugin manifest discovery |
| [Testing](backend/testing.md) | Unit tests with Vitest, E2E tests, coverage thresholds |
| [Observability](backend/observability.md) | Prometheus metrics, Grafana dashboards, OpenTelemetry tracing |
| [WebSockets](backend/websockets.md) | Real-time event streaming via Socket.IO |
| [Queues](backend/queues.md) | Background job processing with BullMQ and Redis |
| [Email](backend/email.md) | Transactional email with SMTP and Handlebars templates |

## Infrastructure and Deployment

| Topic | Description |
|-------|-------------|
| [Helm Chart Development](helm-chart.md) | Maintaining and developing the Farm Helm Chart for Kubernetes deployment |

## Frontend

The [Frontend Developer Guide](frontend/index.md) covers the Next.js web application:

| Topic | Description |
|-------|-------------|
| [Architecture](frontend/architecture.md) | Project structure, routing, API integration, and design decisions |
| [Testing](frontend/testing.md) | Vitest setup, writing component tests, and coverage |

## Shared Topics

| Topic | Description |
|-------|-------------|
| [Development Setup](setup.md) | Prerequisites, installation, Docker, and environment variables |
| [Contributing](contributing.md) | Contribution workflow, code style, and pull request guidelines |
| [Test Users](test-users.md) | Seed personas, credentials, and recipes for testing roles, tenancy, and team scopes |
| [System Design](system-design.md) | High-level system architecture, data models, and API design |
| [Security Testing](security-testing.md) | SAST, DAST, secret scanning, container CVE scanning, and accessibility testing |

## Technology Stack

| Layer | Technology |
|-------|------------|
| Backend Framework | NestJS 11 (TypeScript) |
| Frontend Framework | Next.js 16 (React 19) |
| Database | PostgreSQL 16 (Testcontainers for API E2E; Vitest unit tests) |
| Cache | Redis (in-memory fallback) |
| Queue | BullMQ with Redis |
| Background Jobs | BullMQ worker process (`apps/api/src/worker.ts`) with Redis and distributed cron locks |
| UI Components | Shadcn/ui + Tailwind CSS v4 |
| Backend Tests | Vitest (unit + E2E) |
| Frontend Tests | Vitest + React Testing Library |
| Observability | Prometheus, Grafana, OpenTelemetry, Tempo |
| Containerization | Docker + Docker Compose |

## Quick Reference

```bash
# Full stack (Docker)
make up-all

# Backend only
make up-docker

# Run all checks
make check          # Backend + Frontend
make check-back     # Backend only (fmt, lint, test, e2e)
make check-front    # Frontend only (lint, build, test)

# Seed sample data
make seed
```
