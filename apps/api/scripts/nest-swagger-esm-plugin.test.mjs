import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import plugin from "./nest-swagger-esm-plugin.cjs";

function transform(fileName, identifierText) {
  const sourceFile = ts.createSourceFile(
    fileName,
    "const x = placeholder;",
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const replacePlaceholder = (context) => (root) => {
    const visit = (node) => {
      if (ts.isIdentifier(node) && node.text === "placeholder") {
        return context.factory.createIdentifier(identifierText);
      }
      return ts.visitEachChild(node, visit, context);
    };
    return ts.visitNode(root, visit);
  };
  const result = ts.transform(
    sourceFile,
    [replacePlaceholder, plugin.before({}, {})],
    {},
  );
  try {
    return ts.createPrinter().printFile(result.transformed[0]);
  } finally {
    result.dispose();
  }
}

test("rewrites cross-file await import to a static namespace import", () => {
  const output = transform(
    path.resolve("src/a.ts"),
    '(await import("./b.js")).B',
  );
  assert.match(output, /import \* as __swagger_import_0 from "\.\/b\.js";/);
  assert.match(output, /__swagger_import_0\.B/);
  assert.doesNotMatch(output, /await import\(/);
});

test("rewrites same-file await import to a direct identifier", () => {
  const output = transform(
    path.resolve("src/team.entity.ts"),
    '(await import("./team.entity.js")).TeamType',
  );
  assert.match(output, /const x = TeamType;/);
  assert.doesNotMatch(output, /await import\(/);
  assert.doesNotMatch(output, /__swagger_import_/);
});

test("rewrites array-wrapped await imports", () => {
  const output = transform(
    path.resolve("src/a.ts"),
    '[(await import("./b.js")).B]',
  );
  assert.match(output, /\[__swagger_import_0\.B\]/);
  assert.doesNotMatch(output, /await import\(/);
});

test("throws on unrecognized await import expressions", () => {
  assert.throws(
    () =>
      transform(
        path.resolve("src/a.ts"),
        '(await import("./b.js"))',
      ),
    /unresolved await import in .*src\/a\.ts/,
  );
});
