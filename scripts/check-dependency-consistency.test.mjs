import assert from 'node:assert/strict';
import test from 'node:test';
import { findOverrideConflicts } from './check-dependency-consistency.mjs';

const manifests = (overrides, workspaces) => [
  { path: 'package.json', manifest: { overrides } },
  ...workspaces,
];

test('accepts an override that satisfies the direct dependency range', () => {
  const result = findOverrideConflicts(
    manifests({ axios: '1.22.0' }, [
      {
        path: 'apps/api/package.json',
        manifest: { dependencies: { axios: '^1.18.1' } },
      },
    ]),
  );
  assert.deepEqual(result, []);
});

test('rejects overrides that conflict with direct dependency ranges', () => {
  const result = findOverrideConflicts(
    manifests({ react: '19.2.6', 'react-dom': '19.2.6' }, [
      {
        path: 'apps/web/package.json',
        manifest: {
          dependencies: { react: '^19.3.1', 'react-dom': '^19.3.1' },
        },
      },
    ]),
  );
  assert.equal(result.length, 2);
  assert.match(
    result[0],
    /apps\/web\/package\.json dependencies\.react requires "\^19\.3\.1", but root override "react" pins "19\.2\.6"/,
  );
  assert.match(
    result[1],
    /apps\/web\/package\.json dependencies\.react-dom requires "\^19\.3\.1", but root override "react-dom" pins "19\.2\.6"/,
  );
});

test('only evaluates selector overrides when they intersect the direct range', () => {
  const result = findOverrideConflicts(
    manifests({ 'semver@^6': '6.3.2', 'semver@>=7': '7.8.6' }, [
      {
        path: 'apps/api/package.json',
        manifest: { dependencies: { semver: '^7.8.6' } },
      },
    ]),
  );
  assert.deepEqual(result, []);
});

test('rejects a matching selector override that violates the direct range', () => {
  const result = findOverrideConflicts(
    manifests({ 'semver@^6': '6.2.0' }, [
      {
        path: 'apps/api/package.json',
        manifest: { dependencies: { semver: '^6.3.0' } },
      },
    ]),
  );
  assert.equal(result.length, 1);
  assert.match(result[0], /semver@\^6/);
});

test('ignores nested object overrides and workspace protocol ranges', () => {
  const result = findOverrideConflicts(
    manifests({ '@nestjs/core': { 'path-to-regexp': '8.4.0' } }, [
      {
        path: 'apps/api/package.json',
        manifest: { dependencies: { '@farm/types': 'workspace:*' } },
      },
    ]),
  );
  assert.deepEqual(result, []);
});
