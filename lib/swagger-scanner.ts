import {
  DynamicModule,
  ForwardReference,
  INestApplication,
  InjectionToken,
  Type
} from '@nestjs/common';
import { MODULE_METADATA, MODULE_PATH } from '@nestjs/common/constants.js';
import { ApplicationConfig, NestContainer } from '@nestjs/core';
import { InstanceWrapper } from '@nestjs/core/injector/instance-wrapper.js';
import { Module } from '@nestjs/core/injector/module.js';
import cloneDeepWith from 'es-toolkit/compat/cloneDeepWith';
import flatten from 'es-toolkit/compat/flatten';
import isEmpty from 'es-toolkit/compat/isEmpty';
import isPlainObject from 'es-toolkit/compat/isPlainObject';
import { GlobalMetadata } from './interfaces/global-metadata.interface.js';
import {
  OpenAPIObject,
  OperationIdFactory,
  SwaggerDocumentOptions
} from './interfaces/index.js';
import { ModuleRoute } from './interfaces/module-route.interface.js';
import {
  ReferenceObject,
  SchemaObject
} from './interfaces/open-api-spec.interface.js';
import { ModelPropertiesAccessor } from './services/model-properties-accessor.js';
import { SchemaObjectFactory } from './services/schema-object-factory.js';
import { SwaggerTypesMapper } from './services/swagger-types-mapper.js';
import { SwaggerExplorer } from './swagger-explorer.js';
import { SwaggerTransformer } from './swagger-transformer.js';
import { applyExampleMaxDepth } from './utils/apply-example-max-depth.util.js';
import { getGlobalPrefix } from './utils/get-global-prefix.js';
import {
  stripDynamicDefaults,
  stripDynamicOperationDefaults
} from './utils/strip-dynamic-defaults.util.js';
import { stripLastSlash } from './utils/strip-last-slash.util.js';

export class SwaggerScanner {
  private readonly transformer = new SwaggerTransformer();
  private readonly modelPropertiesAccessor = new ModelPropertiesAccessor();
  private readonly swaggerTypesMapper = new SwaggerTypesMapper();
  private schemaObjectFactory = new SchemaObjectFactory(
    this.modelPropertiesAccessor,
    this.swaggerTypesMapper
  );
  private explorer: SwaggerExplorer | undefined;

  public scanApplication(
    app: INestApplication,
    options: SwaggerDocumentOptions,
    globalMetadata: GlobalMetadata = {}
  ): Omit<OpenAPIObject, 'openapi' | 'info'> {
    const {
      deepScanRoutes,
      include: includedModules = [],
      extraModels = [],
      ignoreGlobalPrefix = false,
      operationIdFactory,
      linkNameFactory,
      autoTagControllers = true,
      onlyIncludeDecoratedEndpoints = false,
      excludeDynamicDefaults = false,
      exampleMaxDepth,
      standardSchemaConverter
    } = options;

    this.schemaObjectFactory = new SchemaObjectFactory(
      this.modelPropertiesAccessor,
      this.swaggerTypesMapper,
      standardSchemaConverter
    );

    const untypedApp = app as any;
    const container = untypedApp.container as NestContainer;
    const internalConfigRef = untypedApp.config as ApplicationConfig;
    const httpAdapterType = app.getHttpAdapter().getType();
    this.initializeSwaggerExplorer(
      httpAdapterType,
      standardSchemaConverter,
      globalMetadata
    );

    const modules: Module[] = this.getModules(
      container.getModules(),
      includedModules
    );
    const globalPrefix = !ignoreGlobalPrefix
      ? stripLastSlash(getGlobalPrefix(app))
      : '';

    const controllerBatches: Array<{
      controllers: Map<InjectionToken, InstanceWrapper>;
      modulePath: string | undefined;
    }> = [];

    for (const module of modules) {
      const { controllers, metatype, imports } = module;

      if (deepScanRoutes) {
        // Only load submodules routes if explicitly enabled
        const explicitGlobalTokens =
          this.getExplicitlyImportedGlobalModuleTokens(container, module);

        Array.from(imports.values())
          .filter(
            (importedModule) =>
              !importedModule.isGlobal ||
              explicitGlobalTokens.has(importedModule.token)
          )
          .forEach(({ metatype, controllers }) => {
            controllerBatches.push({
              controllers,
              modulePath: this.getModulePathMetadata(container, metatype)
            });
          });
      }
      controllerBatches.push({
        controllers,
        modulePath: this.getModulePathMetadata(container, metatype)
      });
    }

    this.explorer.setScannedControllers(
      controllerBatches.flatMap(({ controllers, modulePath }) =>
        [...controllers.values()].map((wrapper) => ({
          wrapper,
          modulePath,
          globalPrefix,
          onlyIncludeDecoratedEndpoints
        }))
      ),
      internalConfigRef
    );

    const denormalizedPaths = controllerBatches.map(
      ({ controllers, modulePath }) =>
        this.scanModuleControllers(controllers, internalConfigRef, {
          modulePath,
          globalPrefix,
          operationIdFactory,
          linkNameFactory,
          autoTagControllers,
          onlyIncludeDecoratedEndpoints
        })
    );

    const routes = flatten(denormalizedPaths);
    const exploredSchemas = this.explorer.getSchemas();
    this.addExtraModels(exploredSchemas, extraModels);
    // Nested schemas (e.g. "items" or "oneOf" members) are the objects stored
    // by the decorators, and documents are post-processed in place, so each
    // document gets its own copy. Other values (e.g. a Date used as a default)
    // are not rewritten and are shared as is.
    const schemas = cloneDeepWith(exploredSchemas, (value: unknown) =>
      Array.isArray(value) || isPlainObject(value) ? undefined : value
    );

    if (excludeDynamicDefaults) {
      stripDynamicDefaults(schemas as Record<string, SchemaObject>);
      for (const route of routes) {
        stripDynamicOperationDefaults(route);
      }
    }

    applyExampleMaxDepth(
      schemas as Record<string, SchemaObject>,
      exampleMaxDepth
    );

    return {
      ...this.transformer.normalizePaths(routes, globalMetadata.globalSecurity),
      components: {
        schemas: schemas as Record<string, SchemaObject | ReferenceObject>
      }
    };
  }

  private getExplicitlyImportedGlobalModuleTokens(
    container: NestContainer,
    module: Module
  ): Set<string> {
    const tokens = new Set<string>();

    // Nest adds the modules a module imports to its (insertion-ordered)
    // imports before it binds every global module to it, and the internal
    // core module is the first global it binds. The entries before the core
    // module are therefore the module's own imports as Nest resolved them,
    // including those that cannot be identified synchronously here: a
    // promise, or a forward reference that builds a new dynamic module on
    // each call.
    const resolvedImports = Array.from(module.imports.values());
    const coreModule = container.getInternalCoreModuleRef?.();
    const coreModuleIndex = coreModule
      ? resolvedImports.indexOf(coreModule)
      : -1;
    resolvedImports
      .slice(0, Math.max(coreModuleIndex, 0))
      .forEach(({ token }) => tokens.add(token));

    // A lazily loaded module has the globals bound before its own imports,
    // so match the declared imports by token too. An import that cannot be
    // matched there (a promise) adds nothing.
    const tokenFactory = container.getModuleTokenFactory();
    const staticImports =
      Reflect.getMetadata(MODULE_METADATA.IMPORTS, module.metatype) || [];
    const dynamicImports =
      container.getDynamicMetadataByToken(module.token, 'imports') || [];

    for (const importedModule of [...staticImports, ...dynamicImports]) {
      const token = this.getModuleToken(
        importedModule,
        container,
        tokenFactory
      );
      if (token !== undefined && container.getModules().has(token)) {
        tokens.add(token);
      }
    }

    return tokens;
  }

  private getModuleToken(
    moduleReference:
      Type<unknown> | DynamicModule | ForwardReference | Promise<DynamicModule>,
    container: NestContainer,
    tokenFactory: ReturnType<NestContainer['getModuleTokenFactory']>
  ): string | undefined {
    let reference:
      | Type<unknown>
      | DynamicModule
      | ForwardReference
      | Promise<DynamicModule> = moduleReference;

    if (
      'forwardRef' in reference &&
      typeof reference.forwardRef === 'function'
    ) {
      // Unwrapped first: a forward reference may resolve to a promise. The
      // compiler returns what Nest resolved it to, which differs from a new
      // call when the reference builds a new dynamic module on each call
      const compiler = container.getModuleCompiler?.();
      reference =
        typeof compiler?.resolveForwardReference === 'function'
          ? compiler.resolveForwardReference(reference)
          : reference.forwardRef();
    }
    if (!reference || reference instanceof Promise) {
      return undefined;
    }

    if ('module' in reference) {
      const { module: metatype, ...dynamicMetadata } = reference;
      return tokenFactory.createForDynamic(
        metatype,
        dynamicMetadata,
        reference
      );
    }

    return tokenFactory.createForStatic(
      reference as Type<unknown>,
      reference as Type<unknown>
    );
  }

  public scanModuleControllers(
    controller: Map<InjectionToken, InstanceWrapper>,
    applicationConfig: ApplicationConfig,
    options: {
      modulePath: string | undefined;
      globalPrefix: string | undefined;
      operationIdFactory?: OperationIdFactory;
      linkNameFactory?: (
        controllerKey: string,
        methodKey: string,
        fieldKey: string
      ) => string;
      autoTagControllers?: boolean;
      onlyIncludeDecoratedEndpoints?: boolean;
    }
  ): ModuleRoute[] {
    const denormalizedArray = [...controller.values()].map((ctrl) =>
      this.explorer.exploreController(ctrl, applicationConfig, options)
    );
    return flatten(denormalizedArray) as any;
  }

  public getModules(
    modulesContainer: Map<string, Module>,
    include: Function[]
  ): Module[] {
    if (!include || isEmpty(include)) {
      return [...modulesContainer.values()];
    }
    return [...modulesContainer.values()].filter(({ metatype }) =>
      include.some((item) => item === metatype)
    );
  }

  public addExtraModels(
    schemas: Record<string, SchemaObject>,
    extraModels: Function[]
  ) {
    extraModels.forEach((item) => {
      this.schemaObjectFactory.exploreModelSchema(item, schemas);
    });
  }

  private getModulePathMetadata(
    container: NestContainer,
    metatype: Type<unknown>
  ): string | undefined {
    const modulesContainer = container.getModules();
    const modulePath = Reflect.getMetadata(
      MODULE_PATH + modulesContainer.applicationId,
      metatype
    );
    return modulePath ?? Reflect.getMetadata(MODULE_PATH, metatype);
  }

  private initializeSwaggerExplorer(
    httpAdapterType: string,
    standardSchemaConverter?: SwaggerDocumentOptions['standardSchemaConverter'],
    globalMetadata?: GlobalMetadata
  ) {
    this.explorer = new SwaggerExplorer(this.schemaObjectFactory, {
      httpAdapterType,
      standardSchemaConverter,
      ...globalMetadata
    });
  }
}
