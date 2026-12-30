import { posix } from 'path';
import * as ts from 'typescript';
import { PluginOptions } from '../merge-options.js';
import { pluginDebugLogger } from '../plugin-debug-logger.js';
import {
  convertPath,
  extractTypeArgumentIfArray,
  getOutputExtension,
  getSingleNonNullableUnionMember,
  replaceImportPath,
  SourceImport
} from './plugin-utils.js';

export function typeReferenceToIdentifier(
  typeReferenceDescriptor: {
    typeName: string;
    isArray?: boolean;
    arrayDepth?: number;
  },
  hostFilename: string,
  options: PluginOptions,
  factory: ts.NodeFactory,
  type: ts.Type,
  typeImports: Record<string, string>,
  hoistedTypeImports?: Map<string, string>,
  sourceImportSpecifiers?: Map<ts.Symbol, SourceImport>
) {
  const elementType = resolveElementType(
    type,
    typeReferenceDescriptor.arrayDepth
  );
  if (options.readonly) {
    assertReferenceableType(
      elementType,
      typeReferenceDescriptor.typeName,
      hostFilename,
      options
    );
  }

  const { typeReference, importPath, typeName } = replaceImportPath(
    typeReferenceDescriptor.typeName,
    hostFilename,
    options,
    resolveSourceSpecifier(
      type,
      typeReferenceDescriptor.arrayDepth,
      sourceImportSpecifiers
    ),
    resolveDeclarationFileName(
      type,
      typeReferenceDescriptor.arrayDepth,
      typeReferenceDescriptor.typeName
    )
  );

  let identifier: ts.Identifier;
  if (options.readonly && typeReference?.includes('import')) {
    if (!typeImports[importPath]) {
      typeImports[importPath] = typeReference;
    }

    let ref = `t["${importPath}"].${typeName}`;
    if (typeReferenceDescriptor.isArray) {
      ref = wrapTypeInArray(ref, typeReferenceDescriptor.arrayDepth);
    }
    identifier = factory.createIdentifier(ref);
  } else if (
    options.readonly &&
    !typeReference?.includes('import') &&
    isSameFileValueType(elementType, hostFilename)
  ) {
    // Same-file type reference in readonly mode (SWC/metadata.ts generation).
    // The type is defined in the same file as the property that references it.
    // We must use the t["./path"].TypeName pattern instead of a bare identifier,
    // because bare identifiers are not in scope in the generated metadata.ts.
    const sameFileImportPath = buildSameFileImportPath(
      hostFilename,
      options
    );
    // Build a synthetic async import expression for the type imports map
    const syntheticImportRef = `await import("${sameFileImportPath}")`;
    if (!typeImports[sameFileImportPath]) {
      typeImports[sameFileImportPath] = syntheticImportRef;
    }

    let ref = `t["${sameFileImportPath}"].${typeReferenceDescriptor.typeName}`;
    if (typeReferenceDescriptor.isArray) {
      ref = wrapTypeInArray(ref, typeReferenceDescriptor.arrayDepth);
    }
    identifier = factory.createIdentifier(ref);
  } else if (
    !options.readonly &&
    options.esmCompatible &&
    typeName &&
    importPath &&
    hoistedTypeImports
  ) {
    // Inline ESM output: a synchronous factory cannot contain `await import()`,
    // so reference the type through a hoisted static namespace import instead
    // (or directly by its declared name, when the type is declared in the
    // very same file).
    let elementType = type;
    for (
      let depth = typeReferenceDescriptor.arrayDepth ?? 0;
      depth > 0;
      depth--
    ) {
      const arrayTuple = extractTypeArgumentIfArray(elementType);
      if (!arrayTuple) {
        break;
      }
      elementType = arrayTuple.type;
    }
    let ref =
      (isSameFileUserType(elementType, hostFilename) &&
        toSameFileReference(elementType, typeName, hostFilename)) ||
      `${hoistTypeImport(importPath, hoistedTypeImports)}.${typeName}`;
    if (typeReferenceDescriptor.isArray) {
      ref = wrapTypeInArray(ref, typeReferenceDescriptor.arrayDepth);
    }
    identifier = factory.createIdentifier(ref);
  } else {
    let ref = typeReference;
    if (typeReferenceDescriptor.isArray) {
      ref = wrapTypeInArray(ref, typeReferenceDescriptor.arrayDepth);
    }
    identifier = factory.createIdentifier(ref);
  }
  return identifier;
}

/**
 * Returns the import the visited file brings `type` in through, if any. Array
 * types are unwrapped first, so `Status[]` is matched on `Status`.
 */
function resolveSourceSpecifier(
  type: ts.Type,
  arrayDepth: number | undefined,
  sourceImportSpecifiers: Map<ts.Symbol, SourceImport> | undefined
): SourceImport | undefined {
  if (!sourceImportSpecifiers?.size || !type) {
    return undefined;
  }
  const symbol = elementSymbol(type, arrayDepth);
  return symbol ? sourceImportSpecifiers.get(symbol) : undefined;
}

/**
 * Returns the file declaring the type `typeName` imports. A merged declaration
 * or a module augmentation spreads a symbol over several files, so the one
 * whose path matches the `import("...")` in `typeName` is preferred.
 */
function resolveDeclarationFileName(
  type: ts.Type,
  arrayDepth: number | undefined,
  typeName: string
): string | undefined {
  const declarations = elementSymbol(type, arrayDepth)?.declarations;
  if (!declarations?.length) {
    return undefined;
  }
  const importPath = /import\("([^"]+)"/.exec(typeName)?.[1];
  const fileNames = declarations.map((decl) => decl.getSourceFile().fileName);
  const matching =
    importPath &&
    fileNames.find(
      (fileName) =>
        convertPath(fileName).replace(/(\.d)?\.[mc]?tsx?$/, '') ===
        convertPath(importPath).replace(/\.[mc]?jsx?$/, '')
    );
  return matching || fileNames[0];
}

/**
 * An array property carries the `Array<T>` type, whose declaration every
 * array in the program shares through lib.es5.d.ts. The element is the type
 * the import speaks about. A nullable union has no symbol of its own, so its
 * only other member is used, as in the emitted type name.
 */
function elementSymbol(
  type: ts.Type,
  arrayDepth: number | undefined
): ts.Symbol | undefined {
  const elementType = resolveElementType(type, arrayDepth);
  return elementType?.aliasSymbol ?? elementType?.symbol;
}

/**
 * Unwraps `arrayDepth` array levels of `type`, along with the nullable union
 * around each of them, so `Cat[] | null` gives `Cat`.
 */
function resolveElementType(
  type: ts.Type,
  arrayDepth: number | undefined
): ts.Type {
  let elementType = getSingleNonNullableUnionMember(type) ?? type;
  for (let depth = arrayDepth ?? 0; depth > 0; depth--) {
    const arrayTuple = extractTypeArgumentIfArray(elementType);
    if (!arrayTuple) {
      break;
    }
    elementType =
      getSingleNonNullableUnionMember(arrayTuple.type) ?? arrayTuple.type;
  }
  return elementType;
}

/**
 * Registers `importPath` for hoisting as a static `import * as <ns>` declaration
 * in the visited file and returns the (stable, per-file) namespace identifier.
 */
function hoistTypeImport(
  importPath: string,
  hoistedTypeImports: Map<string, string>
): string {
  let namespaceName = hoistedTypeImports.get(importPath);
  if (!namespaceName) {
    namespaceName = `openapi_import_${hoistedTypeImports.size + 1}`;
    hoistedTypeImports.set(importPath, namespaceName);
  }
  return namespaceName;
}

/**
 * Returns the expression that reaches a type declared in the visited file from
 * inside that file. `typeName` starts with the name the file exports the type
 * under (`export { A as B }`, `export default class A`), which is not
 * necessarily a binding of the file, so that segment is replaced with the name
 * of the top-level declaration. Returns `undefined` when that declaration has
 * no name of its own (e.g. a module augmentation).
 */
function toSameFileReference(
  type: ts.Type,
  typeName: string,
  hostFilename: string
): string | undefined {
  const normalizedHost = convertPath(hostFilename);
  let node: ts.Node | undefined = type.symbol.declarations.find(
    (decl) => convertPath(decl.getSourceFile().fileName) === normalizedHost
  );
  while (node && !ts.isSourceFile(node.parent)) {
    node = node.parent;
  }
  const localName = node && ts.getNameOfDeclaration(node as ts.Declaration);
  if (!localName || !ts.isIdentifier(localName)) {
    return undefined;
  }
  return typeName.replace(/^[^.]+/, () => localName.text);
}

/**
 * Checks whether a type is a user-defined type declared in the same file
 * as hostFilename (as opposed to a built-in type like String, Number, etc.).
 */
function isSameFileUserType(type: ts.Type, hostFilename: string): boolean {
  if (!type.symbol || !type.symbol.declarations) {
    return false;
  }
  const normalizedHost = convertPath(hostFilename);
  return type.symbol.declarations.some((decl) => {
    const declFile = convertPath(decl.getSourceFile().fileName);
    return (
      declFile === normalizedHost && !decl.getSourceFile().isDeclarationFile
    );
  });
}

/**
 * Checks whether a type is declared in the same file as hostFilename and has a
 * value at runtime. Interfaces and type literals have none and are emitted as
 * `Object`, which the file does not export.
 */
function isSameFileValueType(type: ts.Type, hostFilename: string): boolean {
  const valueFlags =
    ts.SymbolFlags.Class | ts.SymbolFlags.Enum | ts.SymbolFlags.EnumMember;
  return (
    isSameFileUserType(type, hostFilename) &&
    (type.symbol.flags & valueFlags) !== 0
  );
}

function buildSameFileImportPath(
  hostFilename: string,
  options: PluginOptions
): string {
  const from = convertPath(options.pathToSource);
  const to = convertPath(hostFilename).replace(/\.[jt]s$/, '');
  let relativePath = posix.relative(from, to);
  if (relativePath[0] !== '.') {
    relativePath = './' + relativePath;
  }
  if (options.esmCompatible) {
    relativePath += getOutputExtension(hostFilename);
  }
  return relativePath;
}

export function wrapTypeInArray(typeRef: string, arrayDepth: number) {
  for (let i = 0; i < arrayDepth; i++) {
    typeRef = `[${typeRef}]`;
  }
  return typeRef;
}

function assertReferenceableType(
  type: ts.Type,
  parsedTypeName: string,
  hostFilename: string,
  options: PluginOptions
) {
  if (!type?.symbol) {
    return true;
  }
  // Type comes from a different file (has import path) — always referenceable
  if (parsedTypeName.includes('import')) {
    return true;
  }
  // Check if this is a same-file user-defined type that isn't exported.
  // Built-in types (String, Number, Date, Object, etc.) are declared in .d.ts
  // files and should always pass, and so should interfaces and type literals,
  // which are emitted as `Object`. Only reject types that are declared in the
  // same host file but not exported.
  if (!isSameFileValueType(type, hostFilename)) {
    // Not a same-file class or enum — nothing to import from the host file
    return true;
  }
  // Same-file type: check whether it is exported.
  const declarations =
    type.symbol.declarations ??
    (type.symbol.valueDeclaration
      ? [type.symbol.valueDeclaration]
      : []);
  const isExported = declarations.some((decl) => {
    if (!decl) return false;
    return (
      ts.canHaveModifiers(decl) &&
      ts.getModifiers(decl)?.some(
        (mod) => mod.kind === ts.SyntaxKind.ExportKeyword
      )
    );
  });
  if (isExported) {
    // Exported same-file type — referenceable via t["./path"].TypeName
    return true;
  }
  // Not exported — not referenceable in metadata.ts
  const errorMessage = `Type "${parsedTypeName}" is not referenceable ("${hostFilename}"). To fix this, make sure to export this type.`;
  if (options.debug) {
    pluginDebugLogger.debug(errorMessage);
  }
  throw new Error(errorMessage);
}
