#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(apiRoot, "dist");
const bareRequireRe = /(?<![_A-Za-z0-9])require\(/;
const awaitImportRe = /await import\(/;

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

const files = walk(distDir);
const violations = [];
for (const file of files) {
  const source = fs.readFileSync(file, "utf8");
  if (bareRequireRe.test(source)) {
    violations.push(`${path.relative(apiRoot, file)}: bare require() found`);
  }
  if (awaitImportRe.test(source)) {
    violations.push(`${path.relative(apiRoot, file)}: await import() found`);
  }
}
if (violations.length > 0) {
  console.error(violations.join("\n"));
  process.exit(1);
}
console.log(
  `Verified ESM dist: ${files.length} files, no bare require() or await import().`,
);
