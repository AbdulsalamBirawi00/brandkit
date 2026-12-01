/**
 * Export-surface snapshots (P5-10): every public name of a package entry, values and types,
 * read with the TypeScript compiler. A test snapshots the list, so adding, removing or changing
 * the kind of an export shows up in review as a snapshot diff.
 */
import { dirname, resolve } from "node:path";

import ts from "typescript";

function describeKind(checker: ts.TypeChecker, exported: ts.Symbol): string {
  const symbol =
    exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
  const isValue = (symbol.flags & ts.SymbolFlags.Value) !== 0;
  const isType = (symbol.flags & ts.SymbolFlags.Type) !== 0;
  // `export type { X }` of a value is usable as a type only.
  const typeOnly = exported.declarations?.some(
    (declaration) =>
      ts.isExportSpecifier(declaration) && ts.isTypeOnlyExportDeclaration(declaration),
  );
  if (isValue && !typeOnly) return isType ? "value+type" : "value";
  return "type";
}

/**
 * Lists `name: kind` (`value`, `type` or `value+type`), sorted, for each entry file, using the
 * compiler options of `tsconfigPath`. Keys of the result are the entry paths as given.
 */
export function getExportSurface(
  tsconfigPath: string,
  entries: readonly string[],
): Record<string, string[]> {
  const configDir = dirname(tsconfigPath);
  const config = ts.getParsedCommandLineOfConfigFile(
    tsconfigPath,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
      },
    },
  );
  if (config === undefined) throw new Error(`Cannot read ${tsconfigPath}.`);

  const files = entries.map((entry) => resolve(configDir, entry));
  const program = ts.createProgram(files, { ...config.options, noEmit: true });
  const checker = program.getTypeChecker();

  const surface: Record<string, string[]> = {};
  entries.forEach((entry, index) => {
    const source = program.getSourceFile(files[index] ?? "");
    const module = source === undefined ? undefined : checker.getSymbolAtLocation(source);
    if (module === undefined) throw new Error(`Cannot load entry ${entry}.`);
    surface[entry] = checker
      .getExportsOfModule(module)
      .map((symbol) => `${symbol.name}: ${describeKind(checker, symbol)}`)
      .sort();
  });
  return surface;
}
