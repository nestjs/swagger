import {
  DocComment,
  DocExcerpt,
  DocNode,
  ParserContext,
  TSDocParser
} from '@microsoft/tsdoc';
import * as ts from 'typescript';
import {
  CallExpression,
  Decorator,
  Identifier,
  LeftHandSideExpression,
  Node,
  ObjectFlags,
  ObjectType,
  PropertyAccessExpression,
  SyntaxKind,
  Type,
  TypeChecker,
  TypeFlags,
  TypeFormatFlags,
  TypeNode,
  TypeReference,
  UnionTypeNode
} from 'typescript';
import { isDynamicallyAdded } from './plugin-utils.js';

export function renderDocNode(docNode: DocNode) {
  let result: string = '';
  if (docNode) {
    if (docNode instanceof DocExcerpt) {
      result += docNode.content.toString();
    }
    for (const childNode of docNode.getChildNodes()) {
      result += renderDocNode(childNode);
    }
  }
  return result;
}

export function isArray(type: Type) {
  const symbol = type.getSymbol();
  if (!symbol) {
    return false;
  }
  const name = symbol.getName();
  return (
    (name === 'Array' || name === 'ReadonlyArray') &&
    getTypeArguments(type).length === 1
  );
}

/**
 * Whether `type` is a tuple, such as `[number, number]` or
 * `readonly [lat: number, lng: number]`.
 */
export function isTuple(type: Type) {
  const target = (type as TypeReference).target;
  return (
    hasObjectFlag(type, ObjectFlags.Reference) &&
    !!target &&
    hasObjectFlag(target, ObjectFlags.Tuple)
  );
}

export function getTypeArguments(type: Type) {
  return (type as any).typeArguments || [];
}

export function isBoolean(type: Type) {
  return (
    hasFlag(type, TypeFlags.Boolean) || hasFlag(type, TypeFlags.BooleanLiteral)
  );
}

export function isBooleanLiteral(type: Type) {
  return hasFlag(type, TypeFlags.BooleanLiteral) && !type.isUnion();
}

export function isString(type: Type) {
  return hasFlag(type, TypeFlags.String);
}

export function isStringLiteral(type: Type) {
  return hasFlag(type, TypeFlags.StringLiteral) && !type.isUnion();
}

export function isStringMapping(type: Type) {
  return hasFlag(type, TypeFlags.StringMapping);
}

export function isNumber(type: Type) {
  return hasFlag(type, TypeFlags.Number);
}

export function isBigInt(type: Type) {
  return hasFlag(type, TypeFlags.BigInt);
}

export function isInterface(type: Type) {
  return hasObjectFlag(type, ObjectFlags.Interface);
}

export function isEnum(type: Type) {
  const hasEnumFlag = hasFlag(type, TypeFlags.Enum);
  if (hasEnumFlag) {
    return true;
  }
  if (isEnumLiteral(type)) {
    return false;
  }
  const symbol = type.getSymbol();
  if (!symbol) {
    return false;
  }
  const valueDeclaration = symbol.valueDeclaration;
  if (!valueDeclaration) {
    return false;
  }
  return valueDeclaration.kind === SyntaxKind.EnumDeclaration;
}

export function isEnumLiteral(type: Type) {
  return hasFlag(type, TypeFlags.EnumLiteral) && !type.isUnion();
}

export function hasFlag(type: Type, flag: TypeFlags) {
  return (type.flags & flag) === flag;
}

export function hasObjectFlag(type: Type, flag: ObjectFlags) {
  return ((type as ObjectType).objectFlags & flag) === flag;
}

export function getText(
  type: Type,
  typeChecker: TypeChecker,
  enclosingNode?: Node,
  typeFormatFlags?: TypeFormatFlags
) {
  if (!typeFormatFlags) {
    typeFormatFlags = getDefaultTypeFormatFlags(enclosingNode);
  }
  const compilerNode = !enclosingNode ? undefined : enclosingNode;
  return typeChecker.typeToString(type, compilerNode, typeFormatFlags);
}

export function getDefaultTypeFormatFlags(enclosingNode: Node) {
  let formatFlags =
    TypeFormatFlags.UseTypeOfFunction |
    TypeFormatFlags.NoTruncation |
    TypeFormatFlags.UseFullyQualifiedType |
    TypeFormatFlags.WriteTypeArgumentsOfSignature;
  if (enclosingNode && enclosingNode.kind === SyntaxKind.TypeAliasDeclaration)
    formatFlags |= TypeFormatFlags.InTypeAlias;
  return formatFlags;
}

export function getDocComment(node: Node): DocComment {
  const tsdocParser: TSDocParser = new TSDocParser();
  const parserContext: ParserContext = tsdocParser.parseString(
    getJSDocText(node)
  );
  return parserContext.docComment;
}

// TSDoc only parses text that starts with `/**`, so skip the comments before the JSDoc block.
// `/**/` is an empty block comment, not a JSDoc (TypeScript skips it too).
function getJSDocText(node: Node): string {
  const text = node.getSourceFile().text;
  const jsDoc = (ts.getLeadingCommentRanges(text, node.pos) ?? [])
    .filter(
      (range) =>
        text.startsWith('/**', range.pos) && text[range.pos + 3] !== '/'
    )
    .pop();
  return jsDoc ? text.slice(jsDoc.pos, jsDoc.end) : node.getFullText();
}

export function getMainCommentOfNode(node: Node): string {
  const docComment = getDocComment(node);
  return renderDocNode(docComment.summarySection).trim();
}

/**
 * Extracts the descriptions of the JSDoc/TSDoc `@param` tags of a node, keyed
 * by the documented parameter name (i.e. the variable name, which may differ
 * from the route parameter name passed to `@Query('...')`/`@Param('...')`).
 */
export function getJSDocParamDescriptionsOfNode(
  node: Node
): Record<string, string> {
  const docComment = getDocComment(node);
  const descriptions: Record<string, string> = {};
  for (const paramBlock of docComment.params.blocks) {
    // Collapse internal whitespace so wrapped multi-line descriptions keep a
    // word boundary between lines (renderDocNode concatenates soft breaks
    // without inserting a space).
    const description = renderDocNode(paramBlock.content)
      .replace(/\s+/g, ' ')
      .trim();
    if (paramBlock.parameterName && description) {
      descriptions[paramBlock.parameterName] = description;
    }
  }
  return descriptions;
}

function parseJsonDocValue(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    try {
      return JSON.parse(text.replace(/'/g, '"'));
    } catch {
      return undefined;
    }
  }
}

export function parseCommentDocValue(docValue: string, type: ts.Type) {
  const lines = docValue.trim().split('\n');
  const rawValue = lines[0].trim();
  let value = rawValue.replace(/'/g, '"');

  if (!type || !isString(type)) {
    // An object or array may span several lines, so add lines until it is complete.
    for (let end = 1; end <= lines.length; end++) {
      const json = parseJsonDocValue(lines.slice(0, end).join('\n'));
      if (json !== undefined) {
        return json;
      }
    }
  } else if (/^"[^"]*"$/.test(rawValue)) {
    value = rawValue.slice(1, -1);
  } else if (isString(type)) {
    if (value.split(' ').length !== 1 && !value.startsWith('"')) {
      value = null;
    } else {
      value = value.replace(/"/g, '');
    }
  }
  return value;
}

export function getTsDocTagsOfNode(node: Node, typeChecker: TypeChecker) {
  const docComment = getDocComment(node);

  const tagDefinitions: {
    [key: string]: {
      hasProperties: boolean;
      repeatable: boolean;
    };
  } = {
    example: {
      hasProperties: true,
      repeatable: true
    }
  };

  const tagResults: any = {};

  const introspectTsDocTags = (docComment: DocComment) => {
    for (const tag in tagDefinitions) {
      const { hasProperties, repeatable } = tagDefinitions[tag];
      const blocks = docComment.customBlocks.filter(
        (block) => block.blockTag.tagName === `@${tag}`
      );
      if (blocks.length === 0) {
        continue;
      }

      if (repeatable && !tagResults[tag]) {
        tagResults[tag] = [];
      }

      const type = typeChecker.getNonNullableType(
        typeChecker.getTypeAtLocation(node)
      );
      if (hasProperties) {
        blocks.forEach((block) => {
          const value = parseCommentDocValue(
            renderDocNode(block.content),
            type
          );

          if (value !== null) {
            if (repeatable) {
              tagResults[tag].push(value);
            } else {
              tagResults[tag] = value;
            }
          }
        });
      } else {
        tagResults[tag] = true;
      }
    }
    if (docComment.remarksBlock) {
      tagResults['remarks'] = renderDocNode(
        docComment.remarksBlock.content
      ).trim();
    }
    if (docComment.deprecatedBlock) {
      tagResults['deprecated'] = true;
    }
  };
  introspectTsDocTags(docComment);

  return tagResults;
}

export function getTsDocErrorsOfNode(node: Node) {
  const docComment = getDocComment(node);

  const tagResults = [];
  const errorParsingRegex = /{(\d+)}\s*(.*)/;

  const introspectTsDocTags = (docComment: DocComment) => {
    const blocks = docComment.customBlocks.filter(
      (block) => block.blockTag.tagName === '@throws'
    );

    blocks.forEach((block) => {
      try {
        const lines = renderDocNode(block.content).split('\n');
        // TSDoc keeps an unknown tag such as `@memberof` inside the block.
        const tagLineIndex = lines.findIndex((line) =>
          line.trim().startsWith('@')
        );
        const docValue = lines
          .slice(0, tagLineIndex === -1 ? lines.length : tagLineIndex)
          .map((line) => line.trim())
          .filter(Boolean)
          .join(' ');
        const match = docValue.match(errorParsingRegex);
        // Keep the raw description text so the caller can safely emit it as a
        // string literal. Pre-wrapping it in quotes breaks round-tripping when
        // the description itself contains a quote character.
        tagResults.push({
          status: Number(match[1]),
          description: match[2]
        });
      } catch {
        // Do nothing
      }
    });
  };
  introspectTsDocTags(docComment);
  return tagResults;
}

export function getDecoratorArguments(decorator: Decorator) {
  const callExpression = decorator.expression;
  return (callExpression && (callExpression as CallExpression).arguments) || [];
}

export function getDecoratorName(decorator: Decorator) {
  const isDecoratorFactory =
    decorator.expression.kind === SyntaxKind.CallExpression;
  if (isDecoratorFactory) {
    const callExpression = decorator.expression;
    const identifier = (callExpression as CallExpression)
      .expression as Identifier;
    if (isDynamicallyAdded(identifier)) {
      return undefined;
    }
    return getImportedName(
      getIdentifierFromName((callExpression as CallExpression).expression)
    );
  }
  return getImportedName(getIdentifierFromName(decorator.expression));
}

/**
 * Collects the literal `name` of every `@<apiDecoratorName>({ name: '...' })`
 * already present on a method, so generation can skip params the developer has
 * already documented.
 *
 * Returns `null` when any such decorator cannot be reliably introspected (its
 * argument is not an object literal, or its `name` is not a string literal) —
 * the caller should treat this as "skip generation for the whole method" to
 * avoid emitting duplicate metadata.
 */
export function collectExistingApiParamNames(
  methodDecorators: readonly Decorator[],
  apiDecoratorName: string
): Set<string> | null {
  const names = new Set<string>();
  for (const decorator of methodDecorators) {
    let decoratorName: string | undefined;
    try {
      decoratorName = getDecoratorName(decorator);
    } catch {
      continue;
    }
    if (decoratorName !== apiDecoratorName) {
      continue;
    }
    const optionsExpr = getDecoratorArguments(decorator)[0];
    if (!optionsExpr || !ts.isObjectLiteralExpression(optionsExpr)) {
      return null;
    }
    const nameProp = optionsExpr.properties.find(
      (p) =>
        ts.isPropertyAssignment(p) &&
        p.name !== undefined &&
        ((ts.isIdentifier(p.name) && p.name.text === 'name') ||
          (ts.isStringLiteral(p.name) && p.name.text === 'name'))
    ) as ts.PropertyAssignment | undefined;
    if (nameProp && ts.isStringLiteral(nameProp.initializer)) {
      names.add(nameProp.initializer.text);
    } else {
      return null;
    }
  }
  return names;
}

/**
 * Returns the literal name passed to a parameter decorator (e.g. the `'foo'`
 * in `@Query('foo')` or `@Param('foo')`), or `undefined` when the parameter
 * has no such decorator or the decorator has no string-literal argument (e.g.
 * a bare `@Query()` referring to the whole object).
 */
export function getNamedParamDecoratorArg(
  parameter: ts.ParameterDeclaration,
  decoratorName: string
): string | undefined {
  const paramDecorators =
    (ts.canHaveDecorators(parameter) && ts.getDecorators(parameter)) || [];
  const decorator = paramDecorators.find((d) => {
    try {
      return getDecoratorName(d) === decoratorName;
    } catch {
      return false;
    }
  });
  if (!decorator) {
    return undefined;
  }
  const firstArg = getDecoratorArguments(decorator)[0];
  if (!firstArg || !ts.isStringLiteral(firstArg)) {
    return undefined;
  }
  return firstArg.text;
}

function getIdentifierFromName(expression: LeftHandSideExpression) {
  const identifier = getNameFromExpression(expression);
  if (identifier && identifier.kind !== SyntaxKind.Identifier) {
    throw new Error();
  }
  return identifier as Identifier;
}

function getNameFromExpression(expression: LeftHandSideExpression) {
  if (expression && expression.kind === SyntaxKind.PropertyAccessExpression) {
    return (expression as PropertyAccessExpression).name;
  }
  return expression;
}

/**
 * Returns the name the decorator was exported under rather than the local
 * binding: `import { Exclude as Hidden }` binds `Hidden` in the file, but the
 * decorator is still `Exclude`. Only renames written in the file itself are
 * followed; `@ns.Name()` already refers to the exported name.
 */
function getImportedName(identifier: Identifier) {
  const name = identifier.getText();
  if (identifier.parent.kind === SyntaxKind.PropertyAccessExpression) {
    return name;
  }
  for (const statement of identifier.getSourceFile().statements) {
    if (!ts.isImportDeclaration(statement)) {
      continue;
    }
    const namedBindings = statement.importClause?.namedBindings;
    if (!namedBindings || !ts.isNamedImports(namedBindings)) {
      continue;
    }
    const importSpecifier = namedBindings.elements.find(
      (element) => element.name.text === name
    );
    if (importSpecifier) {
      return (importSpecifier.propertyName ?? importSpecifier.name).text;
    }
  }
  return name;
}

export function findNullableTypeFromUnion(
  typeNode: UnionTypeNode,
  typeChecker: TypeChecker
) {
  return typeNode.types.find((tNode: TypeNode) =>
    hasFlag(typeChecker.getTypeAtLocation(tNode), TypeFlags.Null)
  );
}

export function createBooleanLiteral(
  factory: ts.NodeFactory,
  flag: boolean
): ts.BooleanLiteral {
  return flag ? factory.createTrue() : factory.createFalse();
}

export function createPrimitiveLiteral(
  factory: ts.NodeFactory,
  item: unknown,
  typeOfItem = typeof item
) {
  switch (typeOfItem) {
    case 'boolean':
      return createBooleanLiteral(factory, item as boolean);
    case 'number': {
      if ((item as number) < 0) {
        return factory.createPrefixUnaryExpression(
          SyntaxKind.MinusToken,
          factory.createNumericLiteral(Math.abs(item as number))
        );
      }
      return factory.createNumericLiteral(item as number);
    }
    case 'string':
      return factory.createStringLiteral(item as string);
  }
}

export function createLiteralFromAnyValue(
  factory: ts.NodeFactory,
  item: unknown
): ts.Expression {
  if (Array.isArray(item)) {
    return factory.createArrayLiteralExpression(
      item.map((item) => createLiteralFromAnyValue(factory, item))
    );
  }
  if (item === null) {
    return factory.createNull();
  }
  if (typeof item === 'object') {
    return factory.createObjectLiteralExpression(
      Object.entries(item).map(([key, value]) =>
        factory.createPropertyAssignment(
          factory.createStringLiteral(key),
          createLiteralFromAnyValue(factory, value)
        )
      )
    );
  }
  return createPrimitiveLiteral(factory, item);
}
