import { RequestMethod, VersioningType } from '@nestjs/common';
import {
  METHOD_METADATA,
  PATH_METADATA,
  VERSION_METADATA
} from '@nestjs/common/constants.js';
import {
  Controller,
  Type,
  VERSION_NEUTRAL,
  VersioningOptions,
  VersionValue
} from '@nestjs/common/interfaces/index.js';
import {
  addLeadingSlash,
  isUndefined
} from '@nestjs/common/utils/shared.utils.js';
import { ApplicationConfig, MetadataScanner } from '@nestjs/core';
import { InstanceWrapper } from '@nestjs/core/injector/instance-wrapper.js';
import { LegacyRouteConverter } from '@nestjs/core/router/legacy-route-converter.js';
import { RoutePathFactory } from '@nestjs/core/router/route-path-factory.js';
import cloneDeep from 'es-toolkit/compat/cloneDeep';
import flatten from 'es-toolkit/compat/flatten';
import get from 'es-toolkit/compat/get';
import head from 'es-toolkit/compat/head';
import isArray from 'es-toolkit/compat/isArray';
import isEmpty from 'es-toolkit/compat/isEmpty';
import mapValues from 'es-toolkit/compat/mapValues';
import omit from 'es-toolkit/compat/omit';
import omitBy from 'es-toolkit/compat/omitBy';
import pick from 'es-toolkit/compat/pick';
import { parse, Wildcard } from 'path-to-regexp';
import { DECORATORS } from './constants.js';
import {
  exploreApiCallbacksMetadata,
  exploreGlobalApiCallbacksMetadata
} from './explorers/api-callbacks.explorer.js';
import { exploreApiExcludeControllerMetadata } from './explorers/api-exclude-controller.explorer.js';
import { exploreApiExcludeEndpointMetadata } from './explorers/api-exclude-endpoint.explorer.js';
import {
  exploreApiExtraModelsMetadata,
  exploreGlobalApiExtraModelsMetadata
} from './explorers/api-extra-models.explorer.js';
import { exploreGlobalApiHeaderMetadata } from './explorers/api-headers.explorer.js';
import { exploreApiIncludeEndpointMetadata } from './explorers/api-include-endpoint.explorer.js';
import { exploreApiOperationMetadata } from './explorers/api-operation.explorer.js';
import { exploreApiParametersMetadata } from './explorers/api-parameters.explorer.js';
import {
  exploreApiResponseMetadata,
  exploreGlobalApiResponseMetadata
} from './explorers/api-response.explorer.js';
import {
  exploreApiSecurityMetadata,
  exploreGlobalApiSecurityMetadata
} from './explorers/api-security.explorer.js';
import {
  exploreApiTagsMetadata,
  exploreGlobalApiTagsMetadata
} from './explorers/api-use-tags.explorer.js';
import { DenormalizedDocResolvers } from './interfaces/denormalized-doc-resolvers.interface.js';
import { DenormalizedDoc } from './interfaces/denormalized-doc.interface.js';
import { GlobalMetadata } from './interfaces/global-metadata.interface.js';
import { OperationIdFactory } from './interfaces/index.js';
import {
  OpenAPIObject,
  SchemaObject
} from './interfaces/open-api-spec.interface.js';
import { StandardSchemaConverter } from './interfaces/swagger-document-options.interface.js';
import { MimetypeContentWrapper } from './services/mimetype-content-wrapper.js';
import { ResponseObjectFactory } from './services/response-object-factory.js';
import { SchemaObjectFactory } from './services/schema-object-factory.js';
import { getClassExtensions } from './utils/get-class-extensions.util.js';
import { isBodyParameter } from './utils/is-body-parameter.util.js';
import { isSameParameter } from './utils/is-same-parameter.util.js';
import { mergeAndUniq } from './utils/merge-and-uniq.util.js';

export interface ScannedControllerContext {
  wrapper: InstanceWrapper<Controller>;
  modulePath?: string;
  globalPrefix?: string;
  onlyIncludeDecoratedEndpoints?: boolean;
}

export class SwaggerExplorer {
  private readonly mimetypeContentWrapper = new MimetypeContentWrapper();
  private readonly metadataScanner = new MetadataScanner();
  private readonly schemas: Record<string, SchemaObject> = {};
  private readonly responseObjectFactory: ResponseObjectFactory;
  private operationIdFactory: OperationIdFactory = (
    controllerKey: string,
    methodKey: string,
    version?: string
  ) =>
    version
      ? controllerKey
        ? `${controllerKey}_${methodKey}_${version}`
        : `${methodKey}_${version}`
      : controllerKey
        ? `${controllerKey}_${methodKey}`
        : methodKey;
  private routePathFactory?: RoutePathFactory;
  private scannedControllers?: ScannedControllerContext[];
  private methodControllersMap?: Map<Function, ScannedControllerContext[]>;
  private currentController?: ScannedControllerContext;
  private applicationConfig?: ApplicationConfig;
  private linkNameFactory = (
    controllerKey: string,
    methodKey: string,
    fieldKey: string
  ) =>
    controllerKey
      ? `${controllerKey}_${methodKey}_from_${fieldKey}`
      : `${methodKey}_from_${fieldKey}`;

  constructor(
    private readonly schemaObjectFactory: SchemaObjectFactory,
    private readonly options: {
      httpAdapterType?: string;
      standardSchemaConverter?: StandardSchemaConverter;
    } & GlobalMetadata = {}
  ) {
    this.responseObjectFactory = new ResponseObjectFactory(
      this.options.standardSchemaConverter
    );
  }

  /**
   * Registers the controllers included in an application scan so response
   * links can resolve inherited handlers to their concrete controller.
   */
  public setScannedControllers(
    controllers: ScannedControllerContext[],
    applicationConfig: ApplicationConfig
  ) {
    const seen = new Set<InstanceWrapper<Controller>>();
    this.scannedControllers = controllers.filter((context) => {
      if (seen.has(context.wrapper)) {
        return false;
      }
      seen.add(context.wrapper);
      return true;
    });
    this.methodControllersMap = undefined;
    this.applicationConfig = applicationConfig;
    this.routePathFactory = new RoutePathFactory(applicationConfig);
  }

  public exploreController(
    wrapper: InstanceWrapper<Controller>,
    applicationConfig: ApplicationConfig,
    options: {
      modulePath?: string;
      globalPrefix?: string;
      operationIdFactory?: OperationIdFactory;
      linkNameFactory?: (
        controllerKey: string,
        methodKey: string,
        fieldKey: string
      ) => string;
      autoTagControllers?: boolean;
      onlyIncludeDecoratedEndpoints?: boolean;
    }
  ) {
    const { operationIdFactory, linkNameFactory } = options;

    this.applicationConfig = applicationConfig;
    this.routePathFactory = new RoutePathFactory(applicationConfig);
    if (operationIdFactory) {
      this.operationIdFactory = operationIdFactory;
    }

    if (linkNameFactory) {
      this.linkNameFactory = linkNameFactory;
    }
    const { instance, metatype } = wrapper;
    const prototype = Object.getPrototypeOf(instance);
    const documentResolvers: DenormalizedDocResolvers = {
      root: [
        this.exploreRoutePathAndMethod,
        exploreApiOperationMetadata,
        exploreApiParametersMetadata.bind(
          null,
          this.schemas,
          this.schemaObjectFactory,
          this.options.globalParameters ?? []
        )
      ],
      security: [exploreApiSecurityMetadata],
      tags: [exploreApiTagsMetadata],
      callbacks: [
        exploreApiCallbacksMetadata.bind(
          null,
          this.schemas,
          this.schemaObjectFactory
        )
      ],
      responses: [
        exploreApiResponseMetadata.bind(
          null,
          this.schemas,
          this.responseObjectFactory,
          this.options.globalResponses ?? {},
          {
            operationId: this.operationIdFactory,
            resolveLinkedOperation: (
              controllerPrototype: { constructor: Function },
              method: Function
            ) => this.resolveLinkedOperation(controllerPrototype, method),
            linkName: this.linkNameFactory
          }
        )
      ]
    };
    this.currentController = {
      wrapper,
      modulePath: options.modulePath,
      globalPrefix: options.globalPrefix,
      onlyIncludeDecoratedEndpoints: options.onlyIncludeDecoratedEndpoints
    };
    try {
      return this.generateDenormalizedDocument(
        metatype as Type<unknown>,
        prototype,
        instance,
        documentResolvers,
        applicationConfig,
        options
      );
    } finally {
      this.currentController = undefined;
    }
  }

  public getSchemas(): Record<string, SchemaObject> {
    return this.schemas;
  }

  private generateDenormalizedDocument(
    metatype: Type<unknown>,
    prototype: Type<unknown>,
    instance: object,
    documentResolvers: DenormalizedDocResolvers,
    applicationConfig: ApplicationConfig,
    options: {
      modulePath?: string;
      globalPrefix?: string;
      autoTagControllers?: boolean;
      onlyIncludeDecoratedEndpoints?: boolean;
    }
  ): DenormalizedDoc[] {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;

    const excludeController = exploreApiExcludeControllerMetadata(metatype);
    if (excludeController) {
      return [];
    }
    const methodNames = this.metadataScanner
      .getAllMethodNames(prototype)
      .filter((name) =>
        this.isEndpointIncluded(instance, prototype, prototype[name], options)
      );
    // Exploring class-level metadata registers the schemas it refers to, so
    // skip controllers that do not contribute any endpoint to the document
    if (isEmpty(methodNames)) {
      return [];
    }
    const globalMetadata = this.exploreGlobalMetadata(metatype, {
      autoTagControllers: options.autoTagControllers
    });
    const ctrlExtraModels = exploreGlobalApiExtraModelsMetadata(metatype);
    this.registerExtraModels(ctrlExtraModels);

    const denormalizedPaths = methodNames.map((name): DenormalizedDoc[] => {
      const targetCallback = prototype[name];
      const ctrlExtraModels = exploreApiExtraModelsMetadata(
        instance,
        prototype,
        targetCallback
      );
      this.registerExtraModels(ctrlExtraModels);

      const methodMetadata = mapValues(documentResolvers, (explorers: any[]) =>
        explorers.reduce((metadata, fn) => {
          const exploredMetadata = fn.call(
            self,
            instance,
            prototype,
            targetCallback,
            metatype,
            options.globalPrefix,
            options.modulePath,
            applicationConfig,
            options.autoTagControllers
          );
          if (!exploredMetadata) {
            return metadata;
          }
          if (!isArray(exploredMetadata)) {
            if (Array.isArray(metadata)) {
              return metadata.map((item) => ({
                ...item,
                ...exploredMetadata
              }));
            }
            return { ...metadata, ...exploredMetadata };
          }
          return isArray(metadata)
            ? [...metadata, ...exploredMetadata]
            : exploredMetadata;
        }, {})
      );

      if (Array.isArray(methodMetadata.root)) {
        return methodMetadata.root.map((endpointMetadata: DenormalizedDoc) => {
          endpointMetadata = cloneDeep({
            ...methodMetadata,
            root: endpointMetadata as any
          });
          // Controller-level values (e.g., "security", "tags") are the very
          // objects stored by class decorators, so each operation needs a copy.
          const controllerMetadata = cloneDeep(globalMetadata);
          const mergedMethodMetadata = this.mergeMetadata(
            controllerMetadata,
            omitBy(endpointMetadata, isEmpty)
          );
          return this.migrateOperationSchema(
            {
              responses: {},
              ...omit(controllerMetadata, 'chunks'),
              ...mergedMethodMetadata
            },
            prototype,
            targetCallback,
            metatype
          );
        });
      }
      const mergedMethodMetadata = this.mergeMetadata(
        globalMetadata,
        omitBy(methodMetadata, isEmpty)
      );
      return [
        this.migrateOperationSchema(
          {
            responses: {},
            ...omit(globalMetadata, 'chunks'),
            ...mergedMethodMetadata
          },
          prototype,
          targetCallback,
          metatype
        )
      ];
    });

    return flatten(denormalizedPaths).filter((path) => path.root?.path);
  }

  private isEndpointIncluded(
    instance: object,
    prototype: Type<unknown>,
    method: Function,
    options: {
      onlyIncludeDecoratedEndpoints?: boolean;
    }
  ): boolean {
    if (isUndefined(Reflect.getMetadata(PATH_METADATA, method))) {
      return false;
    }
    const includeEndpoint = exploreApiIncludeEndpointMetadata(
      instance,
      prototype,
      method
    );
    if (options.onlyIncludeDecoratedEndpoints && !includeEndpoint?.disable) {
      return false;
    }
    const excludeEndpoint = exploreApiExcludeEndpointMetadata(
      instance,
      prototype,
      method
    );
    return !(excludeEndpoint && excludeEndpoint.disable);
  }

  private exploreGlobalMetadata(
    metatype: Type<unknown>,
    options: {
      autoTagControllers?: boolean;
    }
  ): Partial<OpenAPIObject> {
    const globalExplorers = [
      exploreGlobalApiTagsMetadata(options.autoTagControllers),
      exploreGlobalApiSecurityMetadata,
      exploreGlobalApiResponseMetadata.bind(
        null,
        this.schemas,
        this.responseObjectFactory,
        this.options.globalResponses ?? {}
      ),
      exploreGlobalApiHeaderMetadata,
      exploreGlobalApiCallbacksMetadata.bind(
        null,
        this.schemas,
        this.schemaObjectFactory
      )
    ];
    const globalMetadata = globalExplorers
      .map((explorer) => (explorer as Function).call(explorer, metatype))
      .filter((val) => !isUndefined(val))
      .reduce((curr: any, next: any) => {
        if (next.depth) {
          return {
            ...curr,
            chunks: (curr.chunks || []).concat(next)
          };
        }
        return { ...curr, ...next };
      }, {});

    return globalMetadata;
  }

  private exploreRoutePathAndMethod(
    instance: object,
    prototype: Type<unknown>,
    method: Function,
    metatype: Type<unknown>,
    globalPrefix: string | undefined,
    modulePath: string | undefined,
    applicationConfig: ApplicationConfig
  ) {
    const operationContexts = this.buildOperationContexts(
      metatype,
      method,
      globalPrefix,
      modulePath,
      applicationConfig
    );
    if (!operationContexts) {
      return undefined;
    }
    const webhookMetadata = Reflect.getMetadata(
      DECORATORS.API_WEBHOOK,
      method
    ) as string | boolean | undefined;
    // An unnamed webhook is keyed by its method name, unless a webhook of
    // another handler has that key too.
    const webhook = !webhookMetadata
      ? {}
      : typeof webhookMetadata === 'string'
        ? { isWebhook: true, webhookName: webhookMetadata }
        : {
            isWebhook: true,
            webhookName: method.name,
            qualifiedWebhookName: `${instance.constructor?.name || ''}_${method.name}`
          };
    const apiExtension = {
      ...getClassExtensions(metatype),
      ...Reflect.getMetadata(DECORATORS.API_EXTENSION, method)
    };

    return flatten(
      operationContexts.map((ctx) => {
        if (ctx.requestMethod === RequestMethod.ALL) {
          // Workaround for the invalid "ALL" Method
          const validMethods = [
            'get',
            'post',
            'put',
            'delete',
            'patch',
            'options',
            'head',
            'search',
            'query'
          ];

          return validMethods.map((requestMethod) => ({
            method: requestMethod,
            path: ctx.fullPath === '' ? '/' : ctx.fullPath,
            ...webhook,
            operationId: `${this.getOperationId(
              instance,
              ctx.methodKey,
              ctx.allMethodsVersion
            )}_${requestMethod.toLowerCase()}`,
            ...apiExtension
          }));
        }

        return {
          method: RequestMethod[ctx.requestMethod].toLowerCase(),
          path: ctx.fullPath === '' ? '/' : ctx.fullPath,
          ...webhook,
          operationId: this.getOperationId(
            instance,
            ctx.methodKey,
            ctx.operationVersion
          ),
          ...apiExtension
        };
      })
    );
  }

  private buildOperationContexts(
    metatype: Type<unknown>,
    method: Function,
    globalPrefix: string | undefined,
    modulePath: string | undefined,
    applicationConfig: ApplicationConfig
  ) {
    const methodPath = Reflect.getMetadata(PATH_METADATA, method);
    if (isUndefined(methodPath)) {
      return undefined;
    }
    const requestMethod = Reflect.getMetadata(
      METHOD_METADATA,
      method
    ) as RequestMethod;
    const methodVersion: VersionValue | undefined = Reflect.getMetadata(
      VERSION_METADATA,
      method
    );
    const versioningOptions = applicationConfig.getVersioning();
    const controllerVersion = this.getVersionMetadata(
      metatype,
      versioningOptions
    );

    const versionOrVersions = methodVersion ?? controllerVersion;
    const versions = this.getRoutePathVersions(
      versionOrVersions,
      versioningOptions
    );

    const allRoutePaths = this.routePathFactory.create(
      {
        methodPath,
        methodVersion,
        modulePath,
        globalPrefix,
        controllerVersion,
        ctrlPath: this.reflectControllerPath(metatype),
        versioningOptions
      },
      requestMethod
    );
    const nonPathVersion = this.getNonPathVersion(
      methodVersion,
      metatype,
      versioningOptions
    );
    const isAlias =
      allRoutePaths.length > 1 && allRoutePaths.length !== versions.length;

    return allRoutePaths.map((routePath, index) => {
      const fullPath = this.validateRoutePath(routePath);
      const pathVersion = versions.find(
        (v) => fullPath.includes(`/${v}/`) || fullPath.endsWith(`/${v}`)
      );
      const methodKey = isAlias ? `${method.name}[${index}]` : method.name;

      return {
        fullPath,
        requestMethod,
        methodKey,
        operationVersion: pathVersion ?? nonPathVersion,
        // Only routes with several paths get the path version, so that
        // operation ids that are already unique stay unchanged.
        allMethodsVersion: allRoutePaths.length > 1 ? pathVersion : undefined
      };
    });
  }

  private getOperationId(
    instance: object,
    methodKey: string,
    version?: string
  ): string {
    return this.operationIdFactory(
      instance.constructor?.name || '',
      methodKey,
      version
    );
  }

  private resolveLinkedOperation(
    controllerPrototype: { constructor: Function },
    method: Function
  ): { controllerKey: string; operationId?: string } {
    const matches = this.getControllerContextsForMethod(method);
    const target = matches.length === 1 ? matches[0] : undefined;
    const metatype = (target?.wrapper.metatype ??
      controllerPrototype.constructor) as Type<unknown>;
    const controllerKey =
      target?.wrapper.instance?.constructor?.name || metatype.name || '';
    const context = target ?? this.currentController;
    const operationId = this.applicationConfig
      ? this.getLinkedOperationId(
          controllerKey,
          metatype,
          method,
          context?.globalPrefix,
          context?.modulePath,
          this.applicationConfig
        )
      : undefined;
    return { controllerKey, operationId };
  }

  private getControllerContextsForMethod(
    method: Function
  ): ScannedControllerContext[] {
    if (!this.scannedControllers) {
      if (!this.currentController) {
        return [];
      }
      return this.getIncludedMethodsForController(
        this.currentController
      ).includes(method)
        ? [this.currentController]
        : [];
    }

    if (!this.methodControllersMap) {
      this.methodControllersMap = new Map();
      for (const context of this.scannedControllers) {
        for (const includedMethod of this.getIncludedMethodsForController(
          context
        )) {
          const existing = this.methodControllersMap.get(includedMethod);
          if (existing) {
            existing.push(context);
          } else {
            this.methodControllersMap.set(includedMethod, [context]);
          }
        }
      }
    }

    return this.methodControllersMap.get(method) ?? [];
  }

  private getIncludedMethodsForController(
    context: ScannedControllerContext
  ): Function[] {
    const { instance, metatype } = context.wrapper;
    if (
      !instance ||
      !metatype ||
      exploreApiExcludeControllerMetadata(metatype as Type<unknown>)
    ) {
      return [];
    }
    const prototype = Object.getPrototypeOf(instance);
    if (!prototype) {
      return [];
    }
    return [
      ...new Set(
        this.metadataScanner
          .getAllMethodNames(prototype)
          .map((name) => prototype[name] as Function)
          .filter((method) =>
            this.isEndpointIncluded(instance, prototype, method, {
              onlyIncludeDecoratedEndpoints:
                context.onlyIncludeDecoratedEndpoints
            })
          )
      )
    ];
  }

  /**
   * Builds the operation ID of the first operation generated for a linked
   * route, matching multi-path aliases, `@All` GET operations, and versions.
   */
  private getLinkedOperationId(
    controllerKey: string,
    metatype: Type<unknown>,
    method: Function,
    globalPrefix: string | undefined,
    modulePath: string | undefined,
    applicationConfig: ApplicationConfig
  ): string | undefined {
    const firstContext = this.buildOperationContexts(
      metatype,
      method,
      globalPrefix,
      modulePath,
      applicationConfig
    )?.[0];
    if (!firstContext) {
      return undefined;
    }
    if (firstContext.requestMethod === RequestMethod.ALL) {
      return `${this.operationIdFactory(
        controllerKey,
        firstContext.methodKey,
        firstContext.allMethodsVersion
      )}_get`;
    }
    return this.operationIdFactory(
      controllerKey,
      firstContext.methodKey,
      firstContext.operationVersion
    );
  }

  private getRoutePathVersions(
    versionValue?: VersionValue,
    versioningOptions?: VersioningOptions
  ) {
    let versions: string[] = [];

    if (!versionValue || versioningOptions?.type !== VersioningType.URI) {
      return versions;
    }

    if (Array.isArray(versionValue)) {
      versions = versionValue.filter((v) => v !== VERSION_NEUTRAL);
    } else if (versionValue !== VERSION_NEUTRAL) {
      versions = [versionValue];
    }

    const prefix = this.routePathFactory.getVersionPrefix(versioningOptions);
    versions = versions.map((v) => `${prefix}${v}`);

    return versions;
  }

  private reflectControllerPath(metatype: Type<unknown>): string {
    return Reflect.getMetadata(PATH_METADATA, metatype);
  }

  private validateRoutePath(path: string): string {
    if (isUndefined(path)) {
      return '';
    }
    if (Array.isArray(path)) {
      path = head(path);
    }
    let pathWithParams = '';

    try {
      let normalizedPath = LegacyRouteConverter.tryConvert(path, {
        // Skip logs for Fastify as it has different rules for wildcard routes
        logs: this.options.httpAdapterType !== 'fastify'
      });
      // Optional segment groups are not supported by Fastify
      normalizedPath = normalizedPath.replace(/::/g, '\\:');
      normalizedPath = normalizedPath.replace(/\[:\]/g, '\\:');
      // Strip inline regexps (Fastify)
      normalizedPath = normalizedPath.replace(/\(\^([^)]+)\)/g, '');

      const { tokens } = parse(normalizedPath);
      for (const item of tokens) {
        if (item.type === 'text') {
          pathWithParams += item.value;
        } else if (item.type === 'param') {
          pathWithParams += `{${item.name}}`;
        } else if (item.type === 'wildcard') {
          pathWithParams += `{${item.name}}`;
        } else if (item.type === 'group') {
          // Flatten the optional parameter groups to a single parameter
          pathWithParams += item.tokens.reduce(
            (acc, item) =>
              acc +
              (item.type === 'text'
                ? item.value
                : `{${(item as Wildcard).name}}`),
            ''
          );
        }
      }
    } catch (err) {
      if (err instanceof TypeError) {
        LegacyRouteConverter.printError(path);
      }
      throw err;
    }
    return pathWithParams === '/' ? '' : addLeadingSlash(pathWithParams);
  }

  private mergeMetadata(
    globalMetadata: Record<string, any>,
    methodMetadata: Record<string, any>
  ): Record<string, any> {
    if (methodMetadata.root && !methodMetadata.root.parameters) {
      methodMetadata.root.parameters = [];
    }
    const deepMerge =
      (metadata: Record<string, any>) =>
      (value: Record<string, unknown>, key: string) => {
        if (!metadata[key]) {
          return value;
        }
        const globalValue = metadata[key];
        if (metadata.depth) {
          return this.deepMergeMetadata(globalValue, value, metadata.depth);
        }
        return this.mergeValues(globalValue, value);
      };

    if (globalMetadata.chunks) {
      const { chunks } = globalMetadata;
      chunks.forEach((chunk: Record<string, any>) => {
        methodMetadata = mapValues(methodMetadata, deepMerge(chunk));
      });
    }
    return mapValues(methodMetadata, deepMerge(globalMetadata));
  }

  private deepMergeMetadata(
    globalValue: Record<string, any> | Array<any>,
    methodValue: Record<string, any> | Array<any>,
    maxDepth: number,
    currentDepthLevel = 0
  ) {
    if (currentDepthLevel === maxDepth) {
      return this.mergeValues(globalValue, methodValue);
    }
    return mapValues(methodValue, (value, key) => {
      if (key in globalValue) {
        if (key === 'parameters') {
          return this.mergeParameters(
            (globalValue as Record<string, any>)[key],
            value as any[]
          );
        }
        return this.deepMergeMetadata(
          (globalValue as Record<string, any>)[key],
          (methodValue as Record<string, any>)[key],
          maxDepth,
          currentDepthLevel + 1
        );
      }
      return value;
    });
  }

  /**
   * A parameter may only appear once in an operation. When both the controller
   * and the method declare it, the method's values take precedence.
   */
  private mergeParameters(
    controllerParameters: Array<Record<string, any>>,
    methodParameters: Array<Record<string, any>>
  ) {
    const inherited = [...controllerParameters];
    const merged = methodParameters.map((param) => {
      const index = inherited.findIndex((controllerParameter) =>
        isSameParameter(controllerParameter, param)
      );
      if (index < 0) {
        return param;
      }
      const [controllerParameter] = inherited.splice(index, 1);
      return this.mergeParameter(controllerParameter, param);
    });
    return [...inherited, ...merged];
  }

  /**
   * The schema is merged too, so that an `enum` or `example` documented on the
   * controller isn't lost to the plain schema of a `@Headers()` parameter.
   */
  private mergeParameter(
    controllerParameter: Record<string, any>,
    methodParameter: Record<string, any>
  ) {
    const parameter = { ...controllerParameter, ...methodParameter };
    // `schema` and `content` are mutually exclusive, so keep the method's one
    if (methodParameter.content) {
      delete parameter.schema;
    } else if (methodParameter.schema) {
      delete parameter.content;
      parameter.schema = {
        ...controllerParameter.schema,
        ...methodParameter.schema
      };
    }
    return parameter;
  }

  private mergeValues(
    globalValue: Record<string, any> | Array<any>,
    methodValue: Record<string, any> | Array<any>
  ) {
    if (!isArray(globalValue)) {
      return { ...globalValue, ...methodValue };
    }
    return [...globalValue, ...(methodValue as Array<any>)];
  }

  /**
   * Migrates operation schema from OpenAPI 2.0 to OpenAPI 3.0
   * Simply moves "body" parameter under "requestBody" property
   */
  private migrateOperationSchema(
    document: DenormalizedDoc,
    prototype: Type<unknown>,
    method: Function,
    metatype?: Type<unknown>
  ) {
    const parametersObject: Record<string, any>[] = get(
      document,
      'root.parameters'
    );
    const requestBodyIndex = (parametersObject || []).findIndex(
      isBodyParameter
    );
    if (requestBodyIndex < 0) {
      return document;
    }
    const requestBody = parametersObject[requestBodyIndex];
    parametersObject.splice(requestBodyIndex, 1);

    // `@ApiConsumes` is a class-level decorator that stores metadata on the
    // class constructor (the metatype). Reading from `prototype` always
    // returned undefined, silently dropping class-level consumes overrides.
    const classConsumes = Reflect.getMetadata(
      DECORATORS.API_CONSUMES,
      metatype ?? prototype?.constructor
    );
    const methodConsumes = Reflect.getMetadata(DECORATORS.API_CONSUMES, method);
    let consumes = mergeAndUniq(classConsumes, methodConsumes);
    consumes = isEmpty(consumes) ? ['application/json'] : consumes;

    const keysToRemove = ['schema', 'in', 'name', 'examples', 'encoding'];
    document.root.requestBody = {
      ...omit(requestBody, keysToRemove),
      ...this.mimetypeContentWrapper.wrap(
        consumes,
        pick(requestBody, ['schema', 'examples', 'encoding'])
      )
    };
    return document;
  }

  private registerExtraModels(extraModels: Function[]) {
    extraModels.forEach((item) =>
      this.schemaObjectFactory.exploreModelSchema(item, this.schemas)
    );
  }

  private getVersionMetadata(
    metatype: Type<unknown> | Function,
    versioningOptions: VersioningOptions | undefined
  ): VersionValue | undefined {
    if (versioningOptions?.type === VersioningType.URI) {
      return (
        Reflect.getMetadata(VERSION_METADATA, metatype) ??
        versioningOptions.defaultVersion
      );
    }
  }

  private getNonPathVersion(
    methodVersion: VersionValue | undefined,
    metatype: Type<unknown>,
    versioningOptions: VersioningOptions | undefined
  ): string | undefined {
    if (!versioningOptions || versioningOptions.type === VersioningType.URI) {
      return undefined;
    }

    const version =
      methodVersion ??
      Reflect.getMetadata(VERSION_METADATA, metatype) ??
      versioningOptions.defaultVersion;

    if (!version || version === VERSION_NEUTRAL) {
      return undefined;
    }

    if (Array.isArray(version)) {
      const filtered = version.filter((v) => v !== VERSION_NEUTRAL);
      return filtered.length > 0 ? (filtered[0] as string) : undefined;
    }

    return version as string;
  }
}
