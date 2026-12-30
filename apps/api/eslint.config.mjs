// @ts-check
import eslint from '@eslint/js';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Local ESLint rules specific to this project.
 * When this grows to 4+ rules, extract each rule into eslint-rules/<name>.mjs
 * and import them here. If rules need to be shared with apps/web, promote to
 * packages/eslint-plugin-farm.
 */
const localPlugin = {
  rules: {
    /**
     * Warns on direct assignment to global.fetch or globalThis.fetch in test
     * files as a reminder to verify the capture-and-restore guard is in place.
     *
     * vi.clearAllMocks() does NOT restore raw global variable assignments —
     * only vi.fn() instances already tracked by Vitest are reset. Without an
     * explicit restore the mock leaks into every subsequent test in the process.
     *
     * The required guard — scoped to the relevant describe block:
     *
     *   let originalFetch: typeof globalThis.fetch;
     *   beforeEach(() => { originalFetch = globalThis.fetch; });
     *   afterEach(() => { globalThis.fetch = originalFetch; });
     *
     * With those hooks in place the warning is expected and acceptable: the
     * assignment inside the test body is safe because afterEach guarantees
     * restoration. The rule fires as a deliberate reminder, not a hard ban.
     * Restore assignments (RHS is a plain identifier) are intentionally exempt.
     */
    'no-global-fetch-assignment': {
      meta: {
        type: 'suggestion',
        docs: {
          description:
            'Disallow direct assignment to global.fetch / globalThis.fetch in test files without a capture-and-restore guard.',
        },
        messages: {
          noGlobalFetchAssignment:
            'Direct assignment to {{name}}.fetch is flagged as a reminder: ensure a beforeEach/afterEach capture-and-restore guard exists in the enclosing describe block. ' +
            'vi.clearAllMocks() does not restore global variable assignments — without the guard this mock leaks into subsequent tests.',
        },
        schema: [],
      },
      create(context) {
        return {
          AssignmentExpression(node) {
            const left = node.left;
            // Skip restore assignments (right-hand side is a plain identifier,
            // e.g. `globalThis.fetch = originalFetch` in afterEach).
            if (node.right.type === 'Identifier') return;

            if (
              left.type === 'MemberExpression' &&
              left.property.type === 'Identifier' &&
              left.property.name === 'fetch' &&
              left.object.type === 'Identifier' &&
              (left.object.name === 'global' || left.object.name === 'globalThis')
            ) {
              context.report({
                node,
                messageId: 'noGlobalFetchAssignment',
                data: { name: left.object.name },
              });
            }
          },
        };
      },
    },
    /**
     * Flags native fetch() / globalThis.fetch() calls in production source
     * files. The project standard is @nestjs/axios HttpService.
     *
     * Exceptions (documented in code):
     *   - opa.service.ts — uses fetch() for test interception
     */
    'no-native-fetch': {
      meta: {
        type: 'suggestion',
        docs: {
          description:
            'Prefer @nestjs/axios HttpService over native fetch() for external HTTP calls. See FARM-S644.',
        },
        messages: {
          noNativeFetch:
            'Use HttpCircuitBreakerService instead of native fetch(). ' +
            'See ROADMAP.md Phase 55 FARM-S644.',
        },
        schema: [],
      },
      create(context) {
        const filename = context.filename ?? context.getFilename();
        return {
          CallExpression(node) {
            const callee = node.callee;
            let isFetchCall = false;

            if (
              callee.type === 'Identifier' &&
              callee.name === 'fetch'
            ) {
              isFetchCall = true;
            } else if (
              callee.type === 'MemberExpression' &&
              callee.property.type === 'Identifier' &&
              callee.property.name === 'fetch' &&
              callee.object.type === 'Identifier' &&
              (callee.object.name === 'globalThis' || callee.object.name === 'global')
            ) {
              isFetchCall = true;
            }

            if (isFetchCall) {
              context.report({
                node,
                messageId: 'noNativeFetch',
              });
            }
          },
        };
      },
    },
    /**
     * Disallows direct @nestjs/axios / default axios imports in feature
     * modules. All outbound HTTP calls must go through
     * HttpCircuitBreakerService so timeouts, redirects, and circuit breaking
     * are applied consistently. The named `isAxiosError` helper is allowed for
     * error classification.
     */
    'no-direct-http': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Disallow direct HttpService or default axios imports in modules; use HttpCircuitBreakerService.',
        },
        messages: {
          noDirectHttp:
            'Use HttpCircuitBreakerService instead of importing {{source}} in feature modules.',
          noDefaultAxios:
            'Default/namespace axios imports are forbidden in feature modules; use HttpCircuitBreakerService (only the named isAxiosError import is allowed).',
        },
        schema: [],
      },
      create(context) {
        const checkModuleSource = (node, source) => {
          if (source === '@nestjs/axios') {
            context.report({
              node,
              messageId: 'noDirectHttp',
              data: { source },
            });
            return true;
          }
          if (source === 'axios') {
            context.report({
              node,
              messageId: 'noDefaultAxios',
            });
            return true;
          }
          return false;
        };
        return {
          ImportDeclaration(node) {
            const source = node.source.value;
            if (source === '@nestjs/axios') {
              context.report({
                node,
                messageId: 'noDirectHttp',
                data: { source },
              });
              return;
            }
            if (source === 'axios') {
              const invalid = node.specifiers.some(
                (specifier) =>
                  specifier.type !== 'ImportSpecifier' ||
                  specifier.imported.name !== 'isAxiosError',
              );
              if (invalid) {
                context.report({
                  node,
                  messageId: 'noDefaultAxios',
                });
              }
            }
          },
          CallExpression(node) {
            if (
              node.callee.type === 'Identifier' &&
              node.callee.name === 'require' &&
              node.arguments.length > 0 &&
              node.arguments[0].type === 'Literal' &&
              typeof node.arguments[0].value === 'string'
            ) {
              checkModuleSource(node, node.arguments[0].value);
            }
          },
          ImportExpression(node) {
            if (
              node.source.type === 'Literal' &&
              typeof node.source.value === 'string'
            ) {
              checkModuleSource(node, node.source.value);
            }
          },
        };
      },
    },
    /**
     * Warns when controllers declare primitive @Query("param") parameters or
     * call parseInt() directly. Prefer validated query DTOs and ParseUUIDPipe /
     * ParseIntPipe / ParseEnumPipe. Warning-level so existing endpoints can be
     * migrated incrementally without breaking the CI baseline.
     */
    'no-primitive-query': {
      meta: {
        type: 'suggestion',
        docs: {
          description:
            'Prefer validated query DTOs and pipes over primitive @Query("...") and parseInt() in controllers.',
        },
        messages: {
          noPrimitiveQuery:
            'Use a validated query DTO with @Query() instead of primitive @Query("{{name}}").',
          noParseInt:
            'Use a query DTO with @Type(() => Number) / @IsInt() or ParseIntPipe instead of parseInt().',
        },
        schema: [],
      },
      create(context) {
        return {
          CallExpression(node) {
            if (node.callee.type !== 'Identifier') return;
            if (
              node.callee.name === 'Query' &&
              node.arguments.length > 0 &&
              node.arguments[0].type === 'Literal' &&
              typeof node.arguments[0].value === 'string'
            ) {
              context.report({
                node,
                messageId: 'noPrimitiveQuery',
                data: { name: node.arguments[0].value },
              });
            }
            if (node.callee.name === 'parseInt') {
              context.report({
                node,
                messageId: 'noParseInt',
              });
            }
          },
        };
      },
    },
  },
};

export default tseslint.config(
  {
    ignores: ['eslint.config.mjs', 'web/**'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.vitest,
      },
      sourceType: 'module',
      parserOptions: {
        project: ['./tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn',
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-call': 'warn',
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      '@typescript-eslint/no-unsafe-return': 'error',
      "prettier/prettier": ["error", { endOfLine: "auto" }],
    },
  },
  {
    files: ['**/*.spec.ts', '**/*.e2e-spec.ts'],
    plugins: { local: localPlugin },
    rules: {
      '@typescript-eslint/unbound-method': 'off',
      'local/no-global-fetch-assignment': 'warn',
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['**/*.spec.ts', '**/*.e2e-spec.ts', '**/opa.service.ts'],
    plugins: { local: localPlugin },
    rules: {
      'local/no-native-fetch': 'error',
    },
  },
  {
    files: ['src/modules/**/*.ts'],
    ignores: ['**/*.spec.ts', '**/*.e2e-spec.ts'],
    plugins: { local: localPlugin },
    rules: {
      'local/no-direct-http': 'error',
    },
  },
  {
    files: ['src/modules/**/*.controller.ts'],
    ignores: ['**/*.spec.ts', '**/*.e2e-spec.ts'],
    plugins: { local: localPlugin },
    rules: {
      'local/no-primitive-query': 'warn',
    },
  },
);
