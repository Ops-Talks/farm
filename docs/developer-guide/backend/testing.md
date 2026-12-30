# Testing

This guide covers testing strategies and practices for Farm development.

## Overview

API tests run with Vitest in ESM mode. The test suite includes:

- Unit tests for individual components
- End-to-end tests for API validation

## Test Structure

```text
farm/
  apps/
    api/
      src/
        **/*.spec.ts          # Unit tests (co-located with source)
      test/
        app.e2e-spec.ts                    # Health and app bootstrap
        auth.e2e-spec.ts                   # Authentication endpoints
        catalog.e2e-spec.ts                # Catalog CRUD
        catalog-yaml.e2e-spec.ts           # YAML-driven component registration
        documentation.e2e-spec.ts          # Documentation CRUD
        environments.e2e-spec.ts           # Environments CRUD
        deployments.e2e-spec.ts            # Deployments CRUD and matrix
        teams.e2e-spec.ts                  # Teams CRUD and membership
        organizations.e2e-spec.ts          # Organizations and RBAC
        plugins.e2e-spec.ts                # Plugin registry
        dashboards.e2e-spec.ts             # Custom dashboard builder
        slos.e2e-spec.ts                   # SLO and error budget
        incidents.e2e-spec.ts              # Incident lifecycle
        service-templates.e2e-spec.ts      # Service scaffolding templates
        environment-requests.e2e-spec.ts   # Environment request approval flow
        gateway.e2e-spec.ts                # API gateway routes
        api-specs.e2e-spec.ts              # API spec lifecycle
        istio.e2e-spec.ts                  # Istio service mesh integration
        rbac.e2e-spec.ts                   # RBAC permission enforcement across modules
        vitest.e2e.config.ts               # E2E Vitest configuration
```

## Running Tests

### Unit Tests

Run all unit tests:

```bash
npm run test
```

Run tests in watch mode:

```bash
npm run test:watch
```

Run tests with coverage:

```bash
npm run test:cov
```

### End-to-End Tests

Run E2E tests:

```bash
npm run api:test:e2e
```

### Debug Tests

Run tests with debugging:

```bash
npm run test:debug
```

## Writing Unit Tests

### Test File Naming

Unit test files should be named with the `.spec.ts` suffix and located alongside the source file:

```text
catalog.service.ts
catalog.service.spec.ts
```

### Basic Test Structure

```typescript
import { Test, TestingModule } from '@nestjs/testing';
import { CatalogService } from './catalog.service';

describe('CatalogService', () => {
  let service: CatalogService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [CatalogService],
    }).compile();

    service = module.get<CatalogService>(CatalogService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should create a new component', () => {
      const dto = {
        name: 'test-service',
        kind: ComponentKind.SERVICE,
        owner: 'test-team',
      };

      const result = service.create(dto);

      expect(result.name).toBe('test-service');
      expect(result.id).toBeDefined();
    });
  });
});
```

### Testing Services

Services contain business logic and should be thoroughly tested:

```typescript
describe('findOne', () => {
  it('should return a component by ID', () => {
    const created = service.create({
      name: 'test',
      kind: ComponentKind.SERVICE,
      owner: 'team',
    });

    const found = service.findOne(created.id);

    expect(found).toEqual(created);
  });

  it('should throw NotFoundException when not found', () => {
    expect(() => service.findOne('invalid-id')).toThrow(NotFoundException);
  });
});
```

### Testing Controllers

Controllers should be tested for proper request handling:

```typescript
import { Test, TestingModule } from '@nestjs/testing';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';

describe('CatalogController', () => {
  let controller: CatalogController;
  let service: CatalogService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CatalogController],
      providers: [CatalogService],
    }).compile();

    controller = module.get<CatalogController>(CatalogController);
    service = module.get<CatalogService>(CatalogService);
  });

  describe('findAll', () => {
    it('should return all components', () => {
      const result = controller.findAll();
      expect(Array.isArray(result)).toBe(true);
    });
  });
});
```

## Writing End-to-End Tests

E2E tests validate the API from an external perspective. Always use the `createE2EApp()` and `registerAndLogin()` helpers from `test/helpers/e2e-setup.ts` — they configure PostgreSQL 16 via Testcontainers and handle admin token generation:

```typescript
import * as request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { createE2EApp, registerAndLogin } from './helpers/e2e-setup';

describe('Catalog (e2e)', () => {
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    app = await createE2EApp();
    token = await registerAndLogin(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/catalog/components', async () => {
    return request(app.getHttpServer())
      .get('/api/v1/catalog/components')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => {
        expect(Array.isArray(res.body)).toBe(true);
      });
  });
});
```

Note: all API routes use the `/api/v1/` prefix (URI versioning, default version `1`).

## Test Coverage

### Viewing Coverage Report

```bash
npm run test:cov
```

Coverage reports are generated in the `coverage/` directory.

### Coverage Goals

The project enforces coverage thresholds via Vitest configuration in `vitest.config.ts`. The current minimum thresholds are:

| Type | Threshold |
|------|-----------|
| Statements | 80% |
| Branches | 80% |
| Functions | 80% |
| Lines | 80% |

Running `npm run test:cov` will fail if coverage drops below these thresholds.

## Best Practices

### Test Organization

- Group related tests with `describe` blocks
- Use clear, descriptive test names
- Follow the Arrange-Act-Assert pattern

### Test Independence

- Each test should be independent
- Use `beforeEach` to reset state
- Avoid test order dependencies

### Mocking

When testing units in isolation, mock dependencies:

```typescript
const mockService = {
  findAll: vi.fn().mockReturnValue([]),
  findOne: vi.fn().mockReturnValue(mockComponent),
};

const module: TestingModule = await Test.createTestingModule({
  controllers: [CatalogController],
  providers: [
    { provide: CatalogService, useValue: mockService },
  ],
}).compile();
```

### Testing Error Cases

Always test error scenarios:

```typescript
it('should throw NotFoundException for invalid ID', () => {
  expect(() => service.findOne('invalid')).toThrow(NotFoundException);
});

it('should throw ConflictException for duplicate', () => {
  service.register({ username: 'user1', ... });
  expect(() => service.register({ username: 'user1', ... })).toThrow(ConflictException);
});
```

### Running Tests via Docker (Recommended)

To run tests in a clean, isolated container environment:

```bash
make test-docker
```

### Continuous Integration

Tests run automatically on pull requests. You can run the full project check locally using:

```bash
make check
```

This command runs formatting, linting (API + web), unit tests, E2E tests (API), and Playwright end-to-end tests (web). It is mandatory before opening any PR.


