"use strict";

const path = require("node:path");
const ts = require("typescript");

function stripExtension(filePath) {
  return filePath.replace(/\.[cm]?[jt]sx?$/, "");
}

/*
 * @nestjs/swagger 11.4.8's `esmCompatible` mode emits
 * `(await import("./x.js")).Type` inside synchronous
 * `_OPENAPI_METADATA_FACTORY` methods, which is invalid ESM syntax.
 * This transformer converts those expressions to static namespace imports
 * (or direct identifiers for same-file references) during emit.
 */
exports.before = (_options, _program) => (ctx) => (sourceFile) => {
  const factory = ctx.factory;
  const imports = new Map();
  let aliasCounter = 0;
  let changed = false;

  const sourceNoExt = stripExtension(path.resolve(sourceFile.fileName));

  const getAlias = (specifier) => {
    let alias = imports.get(specifier);
    if (!alias) {
      alias = `__swagger_import_${aliasCounter++}`;
      imports.set(specifier, alias);
    }
    return alias;
  };

  const awaitImportRe = /\(await import\("([^"]+)"\)\)\.([A-Za-z_$][\w$]*)/g;

  const visitor = (node) => {
    if (ts.isIdentifier(node) && node.text.includes("await import(")) {
      const nextText = node.text.replace(
        awaitImportRe,
        (_match, specifier, name) => {
          const resolvedNoExt = stripExtension(
            path.resolve(path.dirname(sourceFile.fileName), specifier),
          );
          if (resolvedNoExt === sourceNoExt) {
            return name;
          }
          const alias = getAlias(specifier);
          return `${alias}.${name}`;
        },
      );
      if (nextText.includes("await import(")) {
        throw new Error(
          `nest-swagger-esm-plugin: unresolved await import in ${sourceFile.fileName}: ${node.text}`,
        );
      }
      if (nextText !== node.text) {
        changed = true;
        return factory.createIdentifier(nextText);
      }
    }
    return ts.visitEachChild(node, visitor, ctx);
  };

  const updated = ts.visitEachChild(sourceFile, visitor, ctx);
  if (!changed) return sourceFile;

  const importDeclarations = [...imports.entries()]
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([specifier, alias]) =>
      factory.createImportDeclaration(
        undefined,
        factory.createImportClause(
          false,
          undefined,
          factory.createNamespaceImport(factory.createIdentifier(alias)),
        ),
        factory.createStringLiteral(specifier),
        undefined,
      ),
    );

  return factory.updateSourceFile(updated, [
    ...importDeclarations,
    ...updated.statements,
  ]);
};
