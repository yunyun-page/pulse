import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, test } from "node:test";
import ts from "typescript";

const SRC_ROOT = path.resolve(process.cwd(), "src");
const DICTIONARIES_DIR = path.resolve(SRC_ROOT, "lib/i18n/dictionaries");
const DICTIONARIES_INDEX = path.resolve(DICTIONARIES_DIR, "index");

async function collectSourceFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectSourceFiles(fullPath)));
    } else if (
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".test.tsx")
    ) {
      files.push(fullPath);
    }
  }
  return files;
}

function isUseClientModule(sourceFile: ts.SourceFile): boolean {
  for (const stmt of sourceFile.statements) {
    if (
      ts.isExpressionStatement(stmt) &&
      ts.isStringLiteral(stmt.expression)
    ) {
      if (stmt.expression.text === "use client") {
        return true;
      }
      continue;
    }
    break;
  }
  return false;
}

function isDictionaryBarrelSpecifier(specifier: string, filePath: string): boolean {
  const normalized = specifier.replace(/\.(?:[cm]?ts|[cm]?js|tsx|jsx)$/, "");
  if (
    normalized === "@/lib/i18n/dictionaries" ||
    normalized === "@/lib/i18n/dictionaries/index"
  ) {
    return true;
  }
  if (normalized.startsWith(".")) {
    const resolved = path.resolve(path.dirname(filePath), normalized);
    return resolved === DICTIONARIES_DIR || resolved === DICTIONARIES_INDEX;
  }
  return false;
}

function findRuntimeDictionaryBarrelImports(
  filePath: string,
  content: string
): string[] {
  const scriptKind = filePath.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
    scriptKind
  );

  if (!isUseClientModule(sourceFile)) {
    return [];
  }

  const violations: string[] = [];

  const visit = (node: ts.Node) => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      isDictionaryBarrelSpecifier(node.moduleSpecifier.text, filePath)
    ) {
      const clause = node.importClause;
      const isTypeOnly =
        clause !== undefined &&
        (clause.isTypeOnly ||
          (!clause.name &&
            clause.namedBindings !== undefined &&
            ts.isNamedImports(clause.namedBindings) &&
            clause.namedBindings.elements.length > 0 &&
            clause.namedBindings.elements.every((el) => el.isTypeOnly)));

      if (!isTypeOnly) {
        const line =
          sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
            .line + 1;
        violations.push(
          `${path.relative(process.cwd(), filePath)}:${line} imports runtime values from "${node.moduleSpecifier.text}"`
        );
      }
    }

    if (
      ts.isExportDeclaration(node) &&
      !node.isTypeOnly &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      isDictionaryBarrelSpecifier(node.moduleSpecifier.text, filePath)
    ) {
      const isAllTypeOnlyNamedExport =
        node.exportClause !== undefined &&
        ts.isNamedExports(node.exportClause) &&
        node.exportClause.elements.length > 0 &&
        node.exportClause.elements.every((el) => el.isTypeOnly);

      if (!isAllTypeOnlyNamedExport) {
        const line =
          sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
            .line + 1;
        violations.push(
          `${path.relative(process.cwd(), filePath)}:${line} re-exports runtime values from "${node.moduleSpecifier.text}"`
        );
      }
    }

    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length > 0 &&
      ts.isStringLiteral(node.arguments[0]) &&
      isDictionaryBarrelSpecifier(node.arguments[0].text, filePath)
    ) {
      const line =
        sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          .line + 1;
      violations.push(
        `${path.relative(process.cwd(), filePath)}:${line} dynamically imports "${node.arguments[0].text}"`
      );
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return violations;
}

describe("client dictionary split guard", () => {
  test('no "use client" module imports runtime values from @/lib/i18n/dictionaries', async () => {
    const files = await collectSourceFiles(SRC_ROOT);
    assert.ok(files.length > 0, "expected source files under src/");

    const violations: string[] = [];
    let clientModuleCount = 0;

    for (const filePath of files) {
      const content = await readFile(filePath, "utf-8");
      const scriptKind = filePath.endsWith(".tsx")
        ? ts.ScriptKind.TSX
        : ts.ScriptKind.TS;
      const sf = ts.createSourceFile(
        filePath,
        content,
        ts.ScriptTarget.Latest,
        true,
        scriptKind
      );
      if (isUseClientModule(sf)) {
        clientModuleCount += 1;
      }
      violations.push(...findRuntimeDictionaryBarrelImports(filePath, content));
    }

    assert.ok(
      clientModuleCount > 0,
      'expected at least one "use client" module under src/'
    );
    assert.deepEqual(
      violations,
      [],
      `Client modules must import only their active locale dictionary (or type-only from @/lib/i18n/dictionaries):\n${violations.join("\n")}`
    );
  });
});
