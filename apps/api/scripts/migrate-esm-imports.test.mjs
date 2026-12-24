import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { resolveTsSpecifier, rewriteSource } from "./migrate-esm-imports.mjs";

test("adds .ts to relative file specifiers", () => {
  const dir = mkdtempSync(join(tmpdir(), "esm-codemod-"));
  try {
    const from = join(dir, "a.ts");
    writeFileSync(join(dir, "b.ts"), "export const b = 1;\n");
    assert.equal(resolveTsSpecifier(from, "./b"), "./b.ts");
    assert.equal(resolveTsSpecifier(from, "./b.ts"), "./b.ts");
    assert.equal(resolveTsSpecifier(from, "node:fs"), "node:fs");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("resolves directory imports to index.ts", () => {
  const dir = mkdtempSync(join(tmpdir(), "esm-codemod-"));
  try {
    const from = join(dir, "a.ts");
    mkdirSync(join(dir, "dto"));
    writeFileSync(join(dir, "dto", "index.ts"), "export {};\n");
    assert.equal(resolveTsSpecifier(from, "./dto"), "./dto/index.ts");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("rewrites import, export and dynamic import specifiers", () => {
  const dir = mkdtempSync(join(tmpdir(), "esm-codemod-"));
  try {
    const file = join(dir, "main.ts");
    writeFileSync(join(dir, "dep.ts"), "export const x = 1;\n");
    const source = 'import { x } from "./dep";\nexport * from "./dep";\nconst m = import("./dep");\ntype T = import("./dep").x;\n';
    const out = rewriteSource(file, source);
    assert.match(out, /from "\.\/dep\.ts"/);
    assert.match(out, /export \* from "\.\/dep\.ts"/);
    assert.match(out, /import\("\.\/dep\.ts"\)/);
    assert.match(out, /import\("\.\/dep\.ts"\)\.x/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
