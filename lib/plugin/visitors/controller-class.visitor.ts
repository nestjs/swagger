import { HttpStatus } from '@nestjs/common';
import compact from 'es-toolkit/compat/compact';
import head from 'es-toolkit/compat/head';
import { posix } from 'path';
import * as ts from 'typescript';
import {
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse
} from '../../decorators/index.js';
import { PluginOptions } from '../merge-options.js';
import { OPENAPI_NAMESPACE } from '../plugin-constants.js';
import {
  collectExistingApiParamNames,
  createBooleanLiteral,
  createLiteralFromAnyValue,
  createPrimitiveLiteral,
  getDecoratorArguments,
  getDecoratorName,
  getJSDocParamDescriptionsOfNode,
  getMainCommentOfNode,
  getNamedParamDecoratorArg,
  getTsDocErrorsOfNode,
  getTsDocTagsOfNode
} from '../utils/ast-utils.js';
import {
  convertPath,
  getDecoratorOrUndefinedByNames,
  getStringLiteralUnionValues,
  getTypeReferenceAsString,
  hasPropertyKey
} from '../utils/plugin-utils.js';
import { resolvePluginOptionsForFile } from '../utils/module-format.util.js';
import { typeReferenceToIdentifier } from '../utils/type-reference-to-identifier.util.js';
import { AbstractFileVisitor } from './abstract.visitor.js';

type ClassMetadata = Record<string, ts.ObjectLiteralExpression>;

export class ControllerClassVisitor extends AbstractFileVisitor {
  private readonly _collectedMetadata: Record<
    string,
    Record<string, ClassMetadata>
  > = {};
  private readonly _typeImports: Record<string, string> = {};

  get typeImports() {
    return this._typeImports;
  }

  collectedMetadata(): Array<
    [ts.CallExpression, Record<string, ClassMetadata>]
  > {
    return this.buildMetadataImports(this._collectedMetadata);
  }

  visit(
    sourceFile: ts.SourceFile,
    ctx: ts.TransformationContext,
    program: ts.Program,
    options: PluginOptions
  ) {
    options = resolvePluginOptionsForFile(
      options,
      sourceFile,
      program.getCompilerOptions()
    );
    const typeChecker = program.getTypeChecker();
    this._hoistedTypeImports.clear();
    this.refreshSourceImportSpecifiers(sourceFile, typeChecker);
    if (!options.readonly) {
      sourceFile = this.updateImports(sourceFile, ctx.factory, program, options);
    }

    const visitNode = (node: ts.Node): ts.Node => {
      if (ts.isMethodDeclaration(node)) {
        try {
          const metadata: ClassMetadata = {};
          const updatedNode = this.addDecoratorToNode(
            ctx.factory,
            node,
            typeChecker,
            options,
            sourceFile,
            metadata
          );
          if (!options.readonly) {
            return updatedNode;
          } else {
            const filePath = this.normalizeImportPath(
              options.pathToSource,
              sourceFile.fileName
            );
            this.registerOutputExtension(filePath, sourceFile, options);

            if (!this._collectedMetadata[filePath]) {
              this._collectedMetadata[filePath] = {};
            }

            const parent = node.parent as ts.ClassDeclaration;
            const clsName = parent.name?.getText();

            if (clsName) {
              if (!this._collectedMetadata[filePath][clsName]) {
                this._collectedMetadata[filePath][clsName] = {};
              }
              Object.assign(
                this._collectedMetadata[filePath][clsName],
                metadata
              );
            }
          }
        } catch {
          if (!options.readonly) {
            return node;
          }
        }
      }

      if (options.readonly) {
        ts.forEachChild(node, visitNode);
      } else {
        return ts.visitEachChild(node, visitNode, ctx);
      }
    };
    const visitedSourceFile = ts.visitNode(sourceFile, visitNode);
    if (options.readonly) {
      return visitedSourceFile;
    }
    return this.insertHoistedTypeImports(
      visitedSourceFile as ts.SourceFile,
      ctx.factory
    );
  }

  addDecoratorToNode(
    factory: ts.NodeFactory,
    compilerNode: ts.MethodDeclaration,
    typeChecker: ts.TypeChecker,
    options: PluginOptions,
    sourceFile: ts.SourceFile,
    metadata: ClassMetadata
  ): ts.MethodDeclaration {
    const hostFilename = sourceFile.fileName;
    const decorators =
      ts.canHaveDecorators(compilerNode) && ts.getDecorators(compilerNode);

    if (!decorators) {
      return compilerNode;
    }

    const apiOperationDecoratorsArray = this.createApiOperationDecorator(
      factory,
      compilerNode,
      decorators,
      options,
      sourceFile,
      typeChecker,
      metadata
    );

    const apiResponseDecoratorsArray = this.createApiResponseDecorator(
      factory,
      compilerNode,
      options,
      metadata
    );

    const apiQueryDecoratorsArray = this.createApiQueryDecorators(
      factory,
      compilerNode,
      decorators,
      options
    );

    const apiParamDecoratorsArray = this.createApiParamDecorators(
      factory,
      compilerNode,
      decorators,
      options,
      typeChecker
    );

    const apiHeaderDecoratorsArray = this.createApiHeaderDecorators(
      factory,
      compilerNode,
      decorators,
      options,
      typeChecker
    );

    if (options.readonly) {
      this.addParametersToMetadata(
        factory,
        compilerNode,
        [
          ...apiQueryDecoratorsArray.map((item) => ['query', item] as const),
          ...apiParamDecoratorsArray.map((item) => ['path', item] as const),
          ...apiHeaderDecoratorsArray.map((item) => ['header', item] as const)
        ],
        metadata
      );
    }

    // Only the first @ApiOperation() is rewritten with the comment, so only
    // that one is replaced; any other stacked @ApiOperation() is kept.
    const rewrittenApiOperationDecorator =
      apiOperationDecoratorsArray.length > 0 &&
      getDecoratorOrUndefinedByNames([ApiOperation.name], decorators, factory);

    const existingDecorators = rewrittenApiOperationDecorator
      ? decorators.filter((item) => item !== rewrittenApiOperationDecorator)
      : decorators;

    const hasExplicitApiResponseDecorator = decorators.some((item) => {
      try {
        const decoratorName = getDecoratorName(item);
        // Error factories (4xx/5xx) must not suppress the auto-inferred 2xx.
        if (decoratorName === ApiResponse.name) {
          return this.isSuccessOrRedirectApiResponseArg(item, typeChecker);
        }
        const statusNameMatch = decoratorName.match(/^Api(.+)Response$/);
        if (!statusNameMatch) return false;
        const statusKey = statusNameMatch[1]
          .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
          .toUpperCase();
        const status = Number(HttpStatus[statusKey as keyof typeof HttpStatus]);
        return isNaN(status) || status < 400;
      } catch {
        return false;
      }
    });

    const modifiers = ts.getModifiers(compilerNode) ?? [];
    const objectLiteralExpr = this.createDecoratorObjectLiteralExpr(
      factory,
      compilerNode,
      typeChecker,
      factory.createNodeArray(),
      hostFilename,
      metadata,
      options
    );
    const autoGeneratedApiResponseDecorators = hasExplicitApiResponseDecorator
      ? []
      : [
          factory.createDecorator(
            factory.createCallExpression(
              factory.createIdentifier(
                `${OPENAPI_NAMESPACE}.${ApiResponse.name}`
              ),
              undefined,
              [
                factory.createObjectLiteralExpression(
                  objectLiteralExpr.properties
                )
              ]
            )
          )
        ];
    const updatedDecorators = [
      ...apiOperationDecoratorsArray,
      ...apiResponseDecoratorsArray,
      ...apiQueryDecoratorsArray,
      ...apiParamDecoratorsArray,
      ...apiHeaderDecoratorsArray,
      ...existingDecorators,
      ...autoGeneratedApiResponseDecorators
    ];

    if (!options.readonly) {
      return factory.updateMethodDeclaration(
        compilerNode,
        [...updatedDecorators, ...modifiers],
        compilerNode.asteriskToken,
        compilerNode.name,
        compilerNode.questionToken,
        compilerNode.typeParameters,
        compilerNode.parameters,
        compilerNode.type,
        compilerNode.body
      );
    } else {
      return compilerNode;
    }
  }

  createApiOperationDecorator(
    factory: ts.NodeFactory,
    node: ts.MethodDeclaration,
    decorators: readonly ts.Decorator[],
    options: PluginOptions,
    sourceFile: ts.SourceFile,
    typeChecker: ts.TypeChecker,
    metadata: ClassMetadata
  ) {
    if (!options.introspectComments) {
      return [];
    }

    const apiOperationDecorator = getDecoratorOrUndefinedByNames(
      [ApiOperation.name],
      decorators,
      factory
    );
    let apiOperationExistingProps:
      ts.NodeArray<ts.ObjectLiteralElementLike> | undefined = undefined;

    if (apiOperationDecorator && !options.readonly) {
      const apiOperationExpr = head(
        getDecoratorArguments(apiOperationDecorator)
      );
      if (apiOperationExpr) {
        apiOperationExistingProps = ts.isObjectLiteralExpression(
          apiOperationExpr
        )
          ? apiOperationExpr.properties
          : factory.createNodeArray([
              factory.createSpreadAssignment(apiOperationExpr)
            ]);
      }
    }

    const extractedComments = getMainCommentOfNode(node);
    const tags = getTsDocTagsOfNode(node, typeChecker);
    if (!this.hasOperationComment(extractedComments, tags)) {
      return [];
    }
    const properties = [
      ...(apiOperationExistingProps ?? factory.createNodeArray())
    ];

    const existingPropsArray = factory.createNodeArray(
      apiOperationExistingProps
    );
    const hasRemarksKey = hasPropertyKey('description', existingPropsArray);
    // Helper so we never unshift a key the user has already written in the
    // explicit @ApiOperation({...}) call; otherwise the generated object
    // literal would contain duplicate keys (e.g. `{ summary: 'doc', summary: 'user' }`).
    const unshiftIfNotExisting = (key: string, value: string) => {
      if (!value || hasPropertyKey(key, existingPropsArray)) {
        return;
      }
      properties.unshift(
        factory.createPropertyAssignment(
          key,
          factory.createStringLiteral(value)
        )
      );
    };
    if (!hasRemarksKey && tags.remarks) {
      // When the @remarks tag is used in the comment, it will be added to the description property of the @ApiOperation decorator.
      // In this case, even when the "controllerKeyOfComment" option is set to "description", the "summary" property will be used.
      const remarksPropertyAssignment = factory.createPropertyAssignment(
        'description',
        createLiteralFromAnyValue(factory, tags.remarks)
      );
      properties.push(remarksPropertyAssignment);

      if (options.controllerKeyOfComment === 'description') {
        unshiftIfNotExisting('summary', extractedComments);
      } else {
        unshiftIfNotExisting(options.controllerKeyOfComment, extractedComments);
      }
    } else {
      // No @remarks tag was found in the comment so use the attribute set by the user
      unshiftIfNotExisting(options.controllerKeyOfComment, extractedComments);
    }

    const hasDeprecatedKey = hasPropertyKey(
      'deprecated',
      factory.createNodeArray(apiOperationExistingProps)
    );
    if (!hasDeprecatedKey && tags.deprecated) {
      const deprecatedPropertyAssignment = factory.createPropertyAssignment(
        'deprecated',
        createLiteralFromAnyValue(factory, tags.deprecated)
      );
      properties.push(deprecatedPropertyAssignment);
    }
    // Generated keys go before a spread so the user's values win.
    if (apiOperationExistingProps?.some(ts.isSpreadAssignment)) {
      const start = properties.indexOf(apiOperationExistingProps[0]);
      properties.push(
        ...properties.splice(start, apiOperationExistingProps.length)
      );
    }

    const objectLiteralExpr = factory.createObjectLiteralExpression(
      compact(properties)
    );
    const apiOperationDecoratorArguments: ts.NodeArray<ts.Expression> =
      factory.createNodeArray([objectLiteralExpr]);

    const methodKey = node.name.getText();
    if (metadata[methodKey]) {
      const existingObjectLiteralExpr = metadata[methodKey];
      const existingProperties = existingObjectLiteralExpr.properties;
      const updatedProperties = factory.createNodeArray([
        ...existingProperties,
        ...compact(properties)
      ]);
      const updatedObjectLiteralExpr =
        factory.createObjectLiteralExpression(updatedProperties);
      metadata[methodKey] = updatedObjectLiteralExpr;
    } else {
      metadata[methodKey] = objectLiteralExpr;
    }

    if (apiOperationDecorator) {
      const expr = apiOperationDecorator.expression as any as ts.CallExpression;
      const updatedCallExpr = factory.updateCallExpression(
        expr,
        expr.expression,
        undefined,
        [...apiOperationDecoratorArguments, ...expr.arguments.slice(1)]
      );
      return [factory.updateDecorator(apiOperationDecorator, updatedCallExpr)];
    } else {
      return [
        factory.createDecorator(
          factory.createCallExpression(
            factory.createIdentifier(
              `${OPENAPI_NAMESPACE}.${ApiOperation.name}`
            ),
            undefined,
            [
              ...apiOperationDecoratorArguments,
              ...this.createApiOperationOptionsArguments(
                factory,
                extractedComments
              )
            ]
          )
        )
      ];
    }
  }

  private hasOperationComment(
    summary: string,
    tags: Record<string, unknown>
  ): boolean {
    return Boolean(summary || tags.remarks || tags.deprecated);
  }

  private createApiOperationOptionsArguments(
    factory: ts.NodeFactory,
    summary: string
  ): ts.Expression[] {
    // Without a summary, keep the one set by a custom ApiOperation wrapper (#2153).
    if (summary) {
      return [];
    }
    return [
      factory.createObjectLiteralExpression([
        factory.createPropertyAssignment(
          'overrideExisting',
          factory.createFalse()
        )
      ])
    ];
  }

  createApiResponseDecorator(
    factory: ts.NodeFactory,
    node: ts.MethodDeclaration,
    options: PluginOptions,
    metadata: ClassMetadata
  ) {
    if (!options.introspectComments) {
      return [];
    }

    const tags = getTsDocErrorsOfNode(node);
    if (!tags.length) {
      return [];
    }

    const responses: ts.ObjectLiteralExpression[] = [];
    const decorators = tags.map((tag) => {
      const properties = [];
      properties.push(
        factory.createPropertyAssignment(
          'status',
          factory.createNumericLiteral(tag.status)
        )
      );
      properties.push(
        factory.createPropertyAssignment(
          'description',
          factory.createStringLiteral(tag.description)
        )
      );
      const objectLiteralExpr = factory.createObjectLiteralExpression(
        compact(properties)
      );
      responses.push(objectLiteralExpr);

      const apiResponseDecoratorArguments: ts.NodeArray<ts.Expression> =
        factory.createNodeArray([objectLiteralExpr]);
      return factory.createDecorator(
        factory.createCallExpression(
          factory.createIdentifier(`${OPENAPI_NAMESPACE}.${ApiResponse.name}`),
          undefined,
          apiResponseDecoratorArguments
        )
      );
    });

    const responsesPropertyAssignment = factory.createPropertyAssignment(
      'responses',
      factory.createArrayLiteralExpression(responses)
    );
    const methodKey = node.name.getText();
    if (metadata[methodKey]) {
      const existingProperties = metadata[methodKey].properties;
      metadata[methodKey] = factory.createObjectLiteralExpression([
        ...existingProperties,
        responsesPropertyAssignment
      ]);
    } else {
      metadata[methodKey] = factory.createObjectLiteralExpression([
        responsesPropertyAssignment
      ]);
    }
    return decorators;
  }

  /**
   * Inspects the method's parameters and, for each `@Query('name')` parameter
   * whose TypeScript declaration is optional (via `?`, a default value, or a
   * union type that includes `undefined`), emits an
   * `@ApiQuery({ name, required: false })` decorator so the generated OpenAPI
   * spec marks the query as optional.
   *
   * An existing `@ApiQuery` decorator on the method for the same name takes
   * precedence and is left untouched. If the method already uses
   * `@ApiQuery(...)` in a shape we cannot reliably introspect (no literal
   * `name` property, or a non-object-literal argument), we skip generation
   * entirely for that method to avoid emitting duplicate metadata.
   *
   * Related to issue nestjs/swagger#30.
   */
  createApiQueryDecorators(
    factory: ts.NodeFactory,
    node: ts.MethodDeclaration,
    methodDecorators: readonly ts.Decorator[],
    options: PluginOptions
  ): ts.Decorator[] {
    const parameters = node.parameters;
    if (!parameters || parameters.length === 0) {
      return [];
    }

    // Descriptions are sourced from JSDoc comments, so they are only inferred
    // when comment introspection is enabled; the `required: false` inference
    // below (issue #30) is independent of comments and always applies.
    const paramDescriptions = options.introspectComments
      ? getJSDocParamDescriptionsOfNode(node)
      : {};
    const existingApiQueryNames = collectExistingApiParamNames(
      methodDecorators,
      ApiQuery.name
    );
    if (existingApiQueryNames === null) {
      return [];
    }

    const generated: ts.Decorator[] = [];
    for (const parameter of parameters) {
      const queryName = getNamedParamDecoratorArg(parameter, 'Query');
      if (queryName === undefined) {
        continue;
      }

      if (existingApiQueryNames.has(queryName)) {
        continue;
      }

      const isOptional = this.isParameterOptional(parameter);
      const description = this.getJSDocDescriptionOfParameter(
        parameter,
        paramDescriptions
      );
      if (!isOptional && !description) {
        // Nothing to contribute: a required `@Query` with no documented
        // description would only duplicate metadata Nest already infers.
        continue;
      }

      const properties: ts.PropertyAssignment[] = [
        factory.createPropertyAssignment(
          'name',
          factory.createStringLiteral(queryName)
        )
      ];
      if (isOptional) {
        properties.push(
          factory.createPropertyAssignment('required', factory.createFalse())
        );
      }
      if (description) {
        properties.push(
          factory.createPropertyAssignment(
            'description',
            factory.createStringLiteral(description)
          )
        );
      }

      const objectLiteral = factory.createObjectLiteralExpression(
        properties,
        false
      );

      generated.push(
        factory.createDecorator(
          factory.createCallExpression(
            factory.createIdentifier(`${OPENAPI_NAMESPACE}.${ApiQuery.name}`),
            undefined,
            [objectLiteral]
          )
        )
      );

      // Guard against duplicates when the same literal name is used by
      // more than one `@Query('foo')` parameter in the method.
      existingApiQueryNames.add(queryName);
    }

    return generated;
  }

  /**
   * Inspects the method's parameters and, for each `@Param('name')` parameter,
   * emits an `@ApiParam({ name, description?, enum? })` decorator carrying the
   * metadata that can be inferred statically:
   *   - `description`, from the parameter's JSDoc `@param` tag (only when
   *     comment introspection is enabled)
   *   - `enum`, when the parameter's type resolves to a string- or
   *     number-literal union
   *
   * An existing `@ApiParam` decorator on the method for the same name takes
   * precedence and is left untouched. If the method already uses
   * `@ApiParam(...)` in a shape we cannot reliably introspect (no literal
   * `name` property, or a non-object-literal argument), generation is skipped
   * entirely for that method to avoid emitting duplicate metadata.
   */
  createApiParamDecorators(
    factory: ts.NodeFactory,
    node: ts.MethodDeclaration,
    methodDecorators: readonly ts.Decorator[],
    options: PluginOptions,
    typeChecker: ts.TypeChecker
  ): ts.Decorator[] {
    const parameters = node.parameters;
    if (!parameters || parameters.length === 0) {
      return [];
    }

    // Descriptions are sourced from JSDoc comments, so they are only inferred
    // when comment introspection is enabled; the `enum` inference below is
    // independent of comments and always applies.
    const paramDescriptions = options.introspectComments
      ? getJSDocParamDescriptionsOfNode(node)
      : {};
    const existingApiParamNames = collectExistingApiParamNames(
      methodDecorators,
      ApiParam.name
    );
    if (existingApiParamNames === null) {
      return [];
    }

    const generated: ts.Decorator[] = [];
    for (const parameter of parameters) {
      const paramName = getNamedParamDecoratorArg(parameter, 'Param');
      if (paramName === undefined) {
        continue;
      }

      if (existingApiParamNames.has(paramName)) {
        continue;
      }

      const description = this.getJSDocDescriptionOfParameter(
        parameter,
        paramDescriptions
      );

      let type: ts.Type | undefined;
      try {
        type = typeChecker.getTypeAtLocation(parameter);
      } catch {
        type = undefined;
      }
      const literalUnion = type ? getStringLiteralUnionValues(type) : undefined;
      const enumValues =
        literalUnion && literalUnion.values.length > 0
          ? literalUnion.values
          : undefined;

      if (!description && !enumValues) {
        // Nothing to contribute: emitting an `@ApiParam` with just a name
        // would only duplicate metadata Nest already infers.
        continue;
      }

      const properties: ts.PropertyAssignment[] = [
        factory.createPropertyAssignment(
          'name',
          factory.createStringLiteral(paramName)
        )
      ];
      if (description) {
        properties.push(
          factory.createPropertyAssignment(
            'description',
            factory.createStringLiteral(description)
          )
        );
      }
      if (enumValues) {
        properties.push(
          factory.createPropertyAssignment(
            'enum',
            factory.createArrayLiteralExpression(
              enumValues.map((value) => createPrimitiveLiteral(factory, value)),
              false
            )
          )
        );
      }

      const objectLiteral = factory.createObjectLiteralExpression(
        properties,
        false
      );

      generated.push(
        factory.createDecorator(
          factory.createCallExpression(
            factory.createIdentifier(`${OPENAPI_NAMESPACE}.${ApiParam.name}`),
            undefined,
            [objectLiteral]
          )
        )
      );

      // Guard against duplicates when the same literal name is used by
      // more than one `@Param('foo')` parameter in the method.
      existingApiParamNames.add(paramName);
    }

    return generated;
  }

  /**
   * Inspects the method's parameters and, for each `@Headers('name')`
   * parameter that is optional (see `isParameterOptional()`) or has a JSDoc
   * `@param` description, emits an `@ApiHeader({ name, required,
   * description?, schema? })` decorator, as `createApiQueryDecorators()` does
   * for queries.
   *
   * An existing `@ApiHeader` decorator on the method for the same name takes
   * precedence and is left untouched. If the method already uses
   * `@ApiHeader(...)` in a shape we cannot reliably introspect, generation is
   * skipped entirely for that method.
   */
  createApiHeaderDecorators(
    factory: ts.NodeFactory,
    node: ts.MethodDeclaration,
    methodDecorators: readonly ts.Decorator[],
    options: PluginOptions,
    typeChecker: ts.TypeChecker
  ): ts.Decorator[] {
    const existingApiHeaderNames = collectExistingApiParamNames(
      methodDecorators,
      ApiHeader.name
    );
    if (existingApiHeaderNames === null) {
      return [];
    }
    // HTTP header names are case-insensitive
    const documentedNames = new Set(
      [...existingApiHeaderNames].map((name) => name.toLowerCase())
    );
    const paramDescriptions = options.introspectComments
      ? getJSDocParamDescriptionsOfNode(node)
      : {};

    const generated: ts.Decorator[] = [];
    for (const parameter of node.parameters) {
      const headerName = getNamedParamDecoratorArg(parameter, 'Headers');
      if (
        headerName === undefined ||
        documentedNames.has(headerName.toLowerCase())
      ) {
        continue;
      }

      const isOptional = this.isParameterOptional(parameter);
      const description = this.getJSDocDescriptionOfParameter(
        parameter,
        paramDescriptions
      );
      if (!isOptional && !description) {
        continue;
      }

      const type = this.getHeaderType(parameter, typeChecker);
      if (!type) {
        continue;
      }

      const properties: ts.PropertyAssignment[] = [
        factory.createPropertyAssignment(
          'name',
          factory.createStringLiteral(headerName)
        ),
        // Unlike `@ApiQuery()`, `@ApiHeader()` has no default for `required`
        factory.createPropertyAssignment(
          'required',
          createBooleanLiteral(factory, !isOptional)
        )
      ];
      if (description) {
        properties.push(
          factory.createPropertyAssignment(
            'description',
            factory.createStringLiteral(description)
          )
        );
      }
      if (type !== 'string') {
        // `@ApiHeader()` documents a string unless it is given a schema
        properties.push(
          factory.createPropertyAssignment(
            'schema',
            factory.createObjectLiteralExpression([
              factory.createPropertyAssignment(
                'type',
                factory.createStringLiteral(type)
              )
            ])
          )
        );
      }

      generated.push(
        factory.createDecorator(
          factory.createCallExpression(
            factory.createIdentifier(`${OPENAPI_NAMESPACE}.${ApiHeader.name}`),
            undefined,
            [factory.createObjectLiteralExpression(properties, false)]
          )
        )
      );
      documentedNames.add(headerName.toLowerCase());
    }

    return generated;
  }

  /**
   * Returns the schema type of a header parameter, or `undefined` for an array
   * or an object, whose reflected schema `@ApiHeader()` would replace.
   */
  private getHeaderType(
    parameter: ts.ParameterDeclaration,
    typeChecker: ts.TypeChecker
  ): 'string' | 'number' | 'integer' | 'boolean' | undefined {
    const type = typeChecker.getNonNullableType(
      typeChecker.getTypeAtLocation(parameter)
    );
    const members = type.isUnion() ? type.types : [type];
    const isEvery = (flags: ts.TypeFlags) =>
      members.every((member) => (member.flags & flags) !== 0);
    if (isEvery(ts.TypeFlags.NumberLike)) {
      return 'number';
    }
    if (isEvery(ts.TypeFlags.BigIntLike)) {
      return 'integer';
    }
    if (isEvery(ts.TypeFlags.BooleanLike)) {
      return 'boolean';
    }
    return members.some((member) => (member.flags & ts.TypeFlags.Object) !== 0)
      ? undefined
      : 'string';
  }

  /**
   * Looks up the JSDoc `@param` description for a parameter. The lookup is
   * keyed by the parameter's variable name, which is what `@param` documents
   * (and which may differ from the route name passed to the decorator, e.g.
   * `@Query('order_by') orderBy: string`).
   */
  private getJSDocDescriptionOfParameter(
    parameter: ts.ParameterDeclaration,
    paramDescriptions: Record<string, string>
  ): string | undefined {
    if (!ts.isIdentifier(parameter.name)) {
      return undefined;
    }
    return paramDescriptions[parameter.name.text];
  }

  /**
   * Readonly metadata has no decorators: it lists the options of the
   * `@ApiQuery()`, `@ApiParam()` and `@ApiHeader()` decorators generated for
   * the method, each with its `in`, as `parameters`, for
   * `SwaggerModule.loadPluginMetadata()`.
   */
  private addParametersToMetadata(
    factory: ts.NodeFactory,
    node: ts.MethodDeclaration,
    generated: ReadonlyArray<
      readonly ['query' | 'path' | 'header', ts.Decorator]
    >,
    metadata: ClassMetadata
  ) {
    if (generated.length === 0) {
      return;
    }
    const parameters = generated.map(([location, decorator]) => {
      const [options] = (decorator.expression as ts.CallExpression)
        .arguments as ts.NodeArray<ts.ObjectLiteralExpression>;
      return factory.createObjectLiteralExpression([
        factory.createPropertyAssignment(
          'in',
          factory.createStringLiteral(location)
        ),
        ...options.properties
      ]);
    });
    const methodKey = node.name.getText();
    metadata[methodKey] = factory.createObjectLiteralExpression([
      ...(metadata[methodKey]?.properties ?? []),
      factory.createPropertyAssignment(
        'parameters',
        factory.createArrayLiteralExpression(parameters)
      )
    ]);
  }

  /**
   * Returns true when the parameter should be considered optional from the
   * perspective of the OpenAPI spec:
   *   - declared with a `?` token: `@Query('foo') foo?: string`
   *   - given a default value:     `@Query('foo') foo: string = 'bar'`
   *   - typed with a union that includes `undefined`:
   *                                `@Query('foo') foo: string | undefined`
   *
   * Detection is based on the parameter's AST only so the logic does not
   * depend on a fully resolved TypeChecker; this keeps the transform usable
   * in contexts (e.g. isolated `transpileModule`) where cross-file type
   * information is not available.
   */
  private isParameterOptional(parameter: ts.ParameterDeclaration): boolean {
    if (parameter.questionToken) {
      return true;
    }
    if (parameter.initializer) {
      return true;
    }
    if (parameter.type && ts.isUnionTypeNode(parameter.type)) {
      return parameter.type.types.some(
        (t) => t.kind === ts.SyntaxKind.UndefinedKeyword
      );
    }
    return false;
  }

  createDecoratorObjectLiteralExpr(
    factory: ts.NodeFactory,
    node: ts.MethodDeclaration,
    typeChecker: ts.TypeChecker,
    existingProperties: ts.NodeArray<ts.PropertyAssignment> = factory.createNodeArray(),
    hostFilename: string,
    metadata: ClassMetadata,
    options: PluginOptions
  ): ts.ObjectLiteralExpression {
    let properties = [];

    if (!options.readonly && !options.skipAutoHttpCode) {
      properties = properties.concat(
        existingProperties,
        this.createStatusPropertyAssignment(factory, node, existingProperties)
      );
    }

    properties = properties.concat([
      this.createTypePropertyAssignment(
        factory,
        node,
        typeChecker,
        existingProperties,
        hostFilename,
        options
      )
    ]);
    const objectLiteralExpr = factory.createObjectLiteralExpression(
      compact(properties)
    );

    const methodKey = node.name.getText();
    const existingExprOrUndefined = metadata[methodKey];
    if (existingExprOrUndefined) {
      const existingProperties = existingExprOrUndefined.properties;
      const updatedProperties = factory.createNodeArray([
        ...existingProperties,
        ...compact(properties)
      ]);
      const updatedObjectLiteralExpr =
        factory.createObjectLiteralExpression(updatedProperties);
      metadata[methodKey] = updatedObjectLiteralExpr;
    } else {
      metadata[methodKey] = objectLiteralExpr;
    }
    return objectLiteralExpr;
  }

  createTypePropertyAssignment(
    factory: ts.NodeFactory,
    node: ts.MethodDeclaration,
    typeChecker: ts.TypeChecker,
    existingProperties: ts.NodeArray<ts.PropertyAssignment>,
    hostFilename: string,
    options: PluginOptions
  ) {
    if (hasPropertyKey('type', existingProperties)) {
      return undefined;
    }
    // The value a @Redirect() handler returns sets the location of the
    // redirect; it is not the body of the response
    const decorators = ts.canHaveDecorators(node) && ts.getDecorators(node);
    if (getDecoratorOrUndefinedByNames(['Redirect'], decorators, factory)) {
      return undefined;
    }
    const signature = typeChecker.getSignatureFromDeclaration(node);
    const type = typeChecker.getReturnTypeOfSignature(signature);
    if (!type) {
      return undefined;
    }
    const typeReferenceDescriptor = getTypeReferenceAsString(type, typeChecker);
    if (!typeReferenceDescriptor.typeName) {
      return undefined;
    }
    if (typeReferenceDescriptor.typeName.includes('node_modules')) {
      return undefined;
    }
    const identifier = typeReferenceToIdentifier(
      typeReferenceDescriptor,
      hostFilename,
      options,
      factory,
      typeReferenceDescriptor.type ?? type,
      this._typeImports,
      this._hoistedTypeImports,
      this._sourceImportSpecifiers
    );
    return factory.createPropertyAssignment('type', identifier);
  }

  createStatusPropertyAssignment(
    factory: ts.NodeFactory,
    node: ts.MethodDeclaration,
    existingProperties: ts.NodeArray<ts.PropertyAssignment>
  ) {
    if (hasPropertyKey('status', existingProperties)) {
      return undefined;
    }
    const statusNode = this.getStatusCodeIdentifier(factory, node);
    return factory.createPropertyAssignment('status', statusNode);
  }

  getStatusCodeIdentifier(factory: ts.NodeFactory, node: ts.MethodDeclaration) {
    const decorators = ts.canHaveDecorators(node) && ts.getDecorators(node);
    const redirectDecorator = getDecoratorOrUndefinedByNames(
      ['Redirect'],
      decorators,
      factory
    );
    if (redirectDecorator) {
      // Nest answers with the status code passed to @Redirect(), or 302, and
      // ignores @HttpCode() for the redirect
      const statusCode = getDecoratorArguments(redirectDecorator)[1];
      return statusCode ?? factory.createIdentifier('302');
    }
    const httpCodeDecorator = getDecoratorOrUndefinedByNames(
      ['HttpCode'],
      decorators,
      factory
    );
    if (httpCodeDecorator) {
      const argument = head(getDecoratorArguments(httpCodeDecorator));
      if (argument) {
        return argument;
      }
    }
    const postDecorator = getDecoratorOrUndefinedByNames(
      ['Post'],
      decorators,
      factory
    );
    if (postDecorator) {
      return factory.createIdentifier('201');
    }
    return factory.createIdentifier('200');
  }

  private normalizeImportPath(pathToSource: string, path: string) {
    let relativePath = posix.relative(
      convertPath(pathToSource),
      convertPath(path)
    );
    relativePath = relativePath[0] !== '.' ? './' + relativePath : relativePath;
    return relativePath;
  }

  private isSuccessOrRedirectApiResponseArg(
    decorator: ts.Decorator,
    typeChecker: ts.TypeChecker
  ): boolean {
    const [firstArg] = getDecoratorArguments(decorator);
    if (!firstArg || !ts.isObjectLiteralExpression(firstArg)) return true;
    const statusProp = firstArg.properties.find(
      (p): p is ts.PropertyAssignment =>
        ts.isPropertyAssignment(p) &&
        ts.isIdentifier(p.name) &&
        p.name.text === 'status'
    );
    if (!statusProp) return true;
    const init = statusProp.initializer;
    if (ts.isNumericLiteral(init)) return Number(init.text) < 400;
    if (ts.isStringLiteral(init)) {
      return (
        init.text === '1XX' ||
        init.text === '2XX' ||
        init.text === '3XX' ||
        init.text === 'default'
      );
    }
    if (
      ts.isPropertyAccessExpression(init) ||
      ts.isElementAccessExpression(init)
    ) {
      const constantValue = typeChecker.getConstantValue(init);
      if (typeof constantValue === 'number') {
        return constantValue < 400;
      }
      if (
        ts.isPropertyAccessExpression(init) &&
        ts.isIdentifier(init.expression) &&
        init.expression.text === 'HttpStatus'
      ) {
        const status = HttpStatus[init.name.text as keyof typeof HttpStatus];
        if (typeof status === 'number') {
          return status < 400;
        }
      }
    }
    // Unknown expressions cannot be safely evaluated at compile time.
    return true;
  }
}
