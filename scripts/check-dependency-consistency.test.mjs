import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  findOverrideConflicts,
  resolveWorkspaceManifests,
} from './check-dependency-consistency.mjs';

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

test('parses scoped selector overrides', () => {
  const result = findOverrideConflicts(
    manifests({ '@scope/pkg@^1': '1.0.5', '@scope/pkg@^2': '2.0.0' }, [
      {
        path: 'apps/web/package.json',
        manifest: { dependencies: { '@scope/pkg': '^1.2.0' } },
      },
    ]),
  );
  assert.equal(result.length, 1);
  assert.match(
    result[0],
    /apps\/web\/package\.json dependencies\.@scope\/pkg requires "\^1\.2\.0", but root override "@scope\/pkg@\^1" pins "1\.0\.5"/,
  );
});

test('rejects a prerelease override for a stable direct range', () => {
  const result = findOverrideConflicts(
    manifests({ react: '19.4.0-rc.1' }, [
      {
        path: 'apps/web/package.json',
        manifest: { dependencies: { react: '^19.3.1' } },
      },
    ]),
  );
  assert.equal(result.length, 1);
});

test('allows a prerelease override when the direct range includes a prerelease', () => {
  const result = findOverrideConflicts(
    manifests({ react: '19.4.0-beta.2' }, [
      {
        path: 'apps/web/package.json',
        manifest: { dependencies: { react: '^19.3.1-beta.1' } },
      },
    ]),
  );
  assert.deepEqual(result, []);
});

test('resolveWorkspaceManifests reads root and workspace manifests', () => {
  const rootDir = mkdtempSync(join(tmpdir(), 'deps-check-'));
  try {
    writeFileSync(
      join(rootDir, 'package.json'),
      JSON.stringify({ workspaces: ['apps/*', 'packages/*'] }),
    );
    mkdirSync(join(rootDir, 'apps', 'api'), { recursive: true });
    writeFileSync(
      join(rootDir, 'apps', 'api', 'package.json'),
      JSON.stringify({ name: 'api', dependencies: { axios: '^1.18.1' } }),
    );
    mkdirSync(join(rootDir, 'apps', 'empty'), { recursive: true });
    mkdirSync(join(rootDir, 'packages', 'types'), { recursive: true });
    writeFileSync(
      join(rootDir, 'packages', 'types', 'package.json'),
      JSON.stringify({ name: '@farm/types' }),
    );

    const resolved = resolveWorkspaceManifests(rootDir);
    assert.deepEqual(
      resolved.map((entry) => entry.path),
      [
        'package.json',
        'apps/api/package.json',
        'packages/types/package.json',
      ],
    );
    assert.equal(resolved[1].manifest.name, 'api');
    assert.equal(resolved[2].manifest.name, '@farm/types');
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});
