import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configPath = path.join(apiRoot, "tsconfig.scripts.json");
const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
if (configFile.error) {
  throw new Error(
    ts.flattenDiagnosticMessageText(configFile.error.messageText, "\n"),
  );
}
const parsed = ts.parseJsonConfigFileContent(
  configFile.config,
  ts.sys,
  apiRoot,
  undefined,
  configPath,
);
if (parsed.errors.length > 0) {
  throw new Error(
    parsed.errors
      .map((diagnostic) =>
        ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"),
      )
      .join("\n"),
  );
}
// Bundler resolution + ESNext keeps emitted .ts specifiers for this loader.
// NodeNext requires module NodeNext, which rejects allowImportingTsExtensions
// while emitting. noEmitOnError: false is intentional so program.emit still
// produces modules despite that option diagnostic; parsed config errors throw
// above.
const compilerOptions = {
  ...parsed.options,
  noEmit: false,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
  rewriteRelativeImportExtensions: false,
  declaration: false,
  declarationMap: false,
  sourceMap: false,
  inlineSourceMap: false,
  incremental: false,
  composite: false,
  noEmitOnError: false,
  outDir: undefined,
  rootDir: undefined,
};
const rootNames = parsed.fileNames.filter(
  (file) => !file.endsWith(".spec.ts") && !file.includes("__mocks__"),
);
const program = ts.createProgram(rootNames, compilerOptions);
const outputs = new Map();
program.emit(undefined, (_fileName, text, _bom, _onError, sourceFiles) => {
  for (const sourceFile of sourceFiles ?? []) {
    outputs.set(path.resolve(sourceFile.fileName), text);
  }
});

export async function load(url, context, nextLoad) {
  if (url.endsWith(".ts") || url.endsWith(".tsx")) {
    const source = outputs.get(path.resolve(fileURLToPath(url)));
    if (source === undefined) {
      throw new Error(`No TypeScript emit output for ${url}`);
    }
    return { format: "module", source, shortCircuit: true };
  }
  return nextLoad(url, context);
}
