#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const roots = [path.join(apiRoot, "src"), path.join(apiRoot, "test")];

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "coverage") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (entry.name.endsWith(".ts")) files.push(full);
  }
  return files;
}

const typeNames = ["Mock", "Mocked", "MockedClass", "MockedFunction", "MockInstance"];

for (const file of roots.flatMap((root) => walk(root))) {
  let source = fs.readFileSync(file, "utf8");
  if (!/\bjest\./.test(source)) continue;

  source = source
    .replaceAll("jest.MockedFunction<", "MockedFunction<")
    .replaceAll("jest.MockedClass<", "MockedClass<")
    .replaceAll("jest.Mocked<", "Mocked<")
    .replaceAll("jest.SpyInstance", "MockInstance")
    .replace(/\bjest\.Mock\b/g, "Mock")
    .replace(/\bjest\./g, "vi.");

  const usedTypes = typeNames.filter((name) => new RegExp(`\\b${name}<|\\b${name}\\b`).test(source));
  const imports = [];
  if (/\bvi\./.test(source)) imports.push('import { vi } from "vitest";');
  if (usedTypes.length > 0) imports.push(`import type { ${usedTypes.join(", ")} } from "vitest";`);
  if (imports.length > 0) source = `${imports.join("\n")}\n${source}`;

  fs.writeFileSync(file, source);
  console.log(`updated ${path.relative(apiRoot, file)}`);
}
