#!/usr/bin/env node
/**
 * Fails when a root npm `overrides` entry pins a version that cannot satisfy
 * a workspace's direct dependency range for the same package.
 *
 * Dependabot updates workspace manifests but does not reconcile root overrides.
 * PR #310 updated apps/web to react ^19.3.1 while root still pinned 19.2.6,
 * producing a lockfile rejected by `npm ci` in every CI job.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import semver from 'semver';

const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
];

const PRERELEASE_VERSION = /\d+\.\d+\.\d+-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*/;

/**
 * Only opt into prerelease matching when the direct range itself mentions a
 * prerelease version. Otherwise a prerelease override must not silently
 * satisfy a stable range.
 */
function rangeIncludesPrerelease(range) {
  return PRERELEASE_VERSION.test(range);
}

/**
 * Expand the simple workspace patterns used in this repository (`apps/*`,
 * `packages/*`) plus explicit workspace paths.
 */
export function resolveWorkspaceManifests(rootDir) {
  const rootManifest = JSON.parse(
    readFileSync(join(rootDir, 'package.json'), 'utf8'),
  );
  const manifests = [{ path: 'package.json', manifest: rootManifest }];

  for (const pattern of rootManifest.workspaces ?? []) {
    const baseDir = join(rootDir, pattern.replace(/\/\*$/, ''));
    const entries = pattern.endsWith('/*')
      ? readdirSync(baseDir)
          .sort()
          .map((entry) => join(baseDir, entry))
      : [baseDir];

    for (const entry of entries) {
      const manifestPath = join(entry, 'package.json');
      try {
        manifests.push({
          path: relative(rootDir, manifestPath).replaceAll('\\', '/'),
          manifest: JSON.parse(readFileSync(manifestPath, 'utf8')),
        });
      } catch (error) {
        if (
          error?.code === 'ENOENT' ||
          error?.code === 'EISDIR' ||
          error?.code === 'ENOTDIR'
        ) {
          continue;
        }
        throw error;
      }
    }
  }

  return manifests;
}

/**
 * @param {Array<{path: string, manifest: object}>} manifests
 * @returns {string[]} human-readable violation messages
 */
export function findOverrideConflicts(manifests) {
  const root = manifests.find((entry) => entry.path === 'package.json');
  const overrides = root?.manifest?.overrides ?? {};
  const violations = [];

  for (const { path, manifest } of manifests) {
    for (const field of DEPENDENCY_FIELDS) {
      for (const [name, range] of Object.entries(manifest[field] ?? {})) {
        if (typeof range !== 'string' || range.startsWith('workspace:')) continue;
        if (!semver.validRange(range)) continue;

        for (const [overrideKey, overrideValue] of Object.entries(overrides)) {
          if (typeof overrideValue !== 'string') continue;
          const selectorIndex = overrideKey.lastIndexOf('@');
          const overrideName =
            selectorIndex > 0
              ? overrideKey.slice(0, selectorIndex)
              : overrideKey;
          const selector =
            selectorIndex > 0 ? overrideKey.slice(selectorIndex + 1) : undefined;

          if (overrideName !== name) continue;
          if (selector && !semver.validRange(selector)) continue;
          if (selector && !semver.intersects(range, selector)) continue;
          const options = rangeIncludesPrerelease(range)
            ? { includePrerelease: true }
            : {};
          if (!semver.satisfies(overrideValue, range, options)) {
            violations.push(
              `${path} ${field}.${name} requires "${range}", but root override "${overrideKey}" pins "${overrideValue}"`,
            );
          }
        }
      }
    }
  }

  return violations;
}

function main() {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const violations = findOverrideConflicts(resolveWorkspaceManifests(rootDir));

  if (violations.length > 0) {
    console.error('Root overrides conflict with direct workspace dependencies:');
    for (const violation of violations) console.error(`- ${violation}`);
    console.error(
      '\nUpdate or remove the conflicting override, then regenerate package-lock.json with npm 11.',
    );
    process.exit(1);
  }

  console.log(
    'Root overrides are compatible with all direct workspace dependency ranges.',
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
