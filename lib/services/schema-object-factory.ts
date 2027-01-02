import { Logger, Type } from '@nestjs/common';
import { isUndefined } from '@nestjs/common/utils/shared.utils.js';
import flatten from 'es-toolkit/compat/flatten';
import isEqual from 'es-toolkit/compat/isEqual';
import isFunction from 'es-toolkit/compat/isFunction';
import isString from 'es-toolkit/compat/isString';
import keyBy from 'es-toolkit/compat/keyBy';
import mapValues from 'es-toolkit/compat/mapValues';
import omit from 'es-toolkit/compat/omit';
import omitBy from 'es-toolkit/compat/omitBy';
import pick from 'es-toolkit/compat/pick';
import { DECORATORS } from '../constants.js';
import { getTypeIsArrayTuple } from '../decorators/helpers.js';
import { ApiSchemaOptions } from '../decorators/index.js';
import { exploreGlobalApiExtraModelsMetadata } from '../explorers/api-extra-models.explorer.js';
import {
  BaseParameterObject,
  ParameterObject,
  ReferenceObject,
  SchemaObject
} from '../interfaces/open-api-spec.interface.js';
import { SchemaObjectMetadata } from '../interfaces/schema-object-metadata.interface.js';
import { StandardSchemaConverter } from '../interfaces/swagger-document-options.interface.js';
import { SwaggerEnumType } from '../types/swagger-enum.type.js';
import {
  getEnumType,
  getEnumValues,
  isEnumArray,
  isEnumMetadata,
  isLazyEnumTypeInferred
} from '../utils/enum.utils.js';
import { getClassExtensions } from '../utils/get-class-extensions.util.js';
import { getSchemaPath } from '../utils/index.js';
import { isBodyParameter } from '../utils/is-body-parameter.util.js';
import {
  isBuiltInType,
  isPrimitiveTypeName
} from '../utils/is-built-in-type.util.js';
import { getDateCtorFormat, isDateCtor } from '../utils/is-date-ctor.util.js';
import { wrapRefInAllOf } from '../utils/wrap-ref-in-all-of.util.js';
import { ModelPropertiesAccessor } from './model-properties-accessor.js';
import { ParamWithTypeMetadata } from './parameter-metadata-accessor.js';
import { StandardSchemaOpenApiConverter } from './standard-schema-openapi.converter.js';
import { SwaggerTypesMapper } from './swagger-types-mapper.js';

export class SchemaObjectFactory {
  private readonly standardSchemaOpenApiConverter =
    new StandardSchemaOpenApiConverter(this.standardSchemaConverter);

  constructor(
    private readonly modelPropertiesAccessor: ModelPropertiesAccessor,
    private readonly swaggerTypesMapper: SwaggerTypesMapper,
    private readonly standardSchemaConverter?: StandardSchemaConverter
  ) {}

  createFromModel(
    parameters: ParamWithTypeMetadata[],
    schemas: Record<string, SchemaObject>
  ): Array<ParamWithTypeMetadata | BaseParameterObject> {
    const parameterObjects = parameters.map((param) => {
      const schemaOverride = this.getSchemaOverride(param, schemas);
      if (schemaOverride) {
        const overriddenParam = this.createSchemaOverrideParam(
          param,
          schemaOverride,
          schemas
        );
        if (overriddenParam) {
          return overriddenParam;
        }
      }
      if (this.isLazyTypeFunc(param.type)) {
        [param.type, param.isArray] = getTypeIsArrayTuple(
          (param.type as Function)(),
          param.isArray
        ) as [Type<any>, boolean];
      }
      param = this.resolveLazyEnum(param);
      param = this.pickDocumentedParamDefault(param);
      if (!isBodyParameter(param) && param.enumName) {
        return this.createEnumParam(param, schemas);
      }
      if (this.isPrimitiveType(param.type)) {
        return param;
      }
      if (this.isArrayCtor(param.type)) {
        return this.mapArrayCtorParam(param);
      }
      if (!this.isModelBody(param)) {
        return this.createQueryOrParamSchema(param, schemas);
      }
      const customType = this.getCustomType(param, schemas);
      const schema = customType.schema as Record<string, any>;
      return {
        ...customType,
        schema:
          '$ref' in schema
            ? this.wrapModelRef(schema)
            : { ...schema, items: this.wrapModelRef(schema.items) }
      };
    });

    return flatten(parameterObjects);
  }

  getCustomType(
    param: ParamWithTypeMetadata,
    schemas: Record<string, SchemaObject>
  ) {
    const modelName = this.exploreModelSchema(param.type, schemas);
    const name = param.name || modelName;
    const schema = {
      ...((param as BaseParameterObject).schema || {}),
      $ref: getSchemaPath(modelName)
    };
    const isArray = param.isArray;
    param = omit(param, 'isArray');

    if (isArray) {
      return {
        ...param,
        name,
        schema: {
          type: 'array',
          items: schema
        }
      };
    }
    return {
      ...param,
      name,
      schema
    };
  }

  /**
   * Wraps a model `$ref` that carries sibling keys (see `wrapRefInAllOf`).
   * Models are objects, and OpenAPI 3.0 only applies `nullable` when `type`
   * is set alongside it, so a nullable wrapper also gets `type: 'object'`.
   */
  private wrapModelRef(
    schema: Record<string, any>,
    extraAllOf: Array<SchemaObject | ReferenceObject> = []
  ): SchemaObject | ReferenceObject {
    const wrapped = wrapRefInAllOf(
      schema as ReferenceObject & Record<string, any>,
      extraAllOf
    ) as SchemaObject;
    if (!wrapped.nullable || wrapped.type !== undefined) {
      return wrapped;
    }
    const { allOf, ...rest } = wrapped;
    return { ...rest, type: 'object', allOf };
  }

  private createQueryOrParamSchema(
    param: ParamWithTypeMetadata,
    schemas: Record<string, SchemaObject>
  ) {
    if (isDateCtor(param.type as Function)) {
      const format = getDateCtorFormat(param.type as Function);
      return {
        ...(format && { format }),
        ...param,
        type: 'string'
      };
    }
    if (this.isBigInt(param.type as Function)) {
      return {
        format: 'int64',
        ...param,
        type: 'integer'
      };
    }
    if (isFunction(param.type)) {
      if (param.name && param.type === Object) {
        // any, object, Record and unions reflect as Object, which is not a model
        const { type: _type, ...rest } = param;
        const hasCombinator = ['oneOf', 'anyOf', 'allOf'].some(
          (key) => key in rest
        );
        return hasCombinator ? rest : { ...rest, type: 'object' };
      }
      if (param.name) {
        // We should not spread parameters that have a name
        // Just generate the schema for the type instead and link it with ref if needed
        const customType = this.getCustomType(param, schemas);

        // Move schema-level options (e.g., example, allOf) from the top level into
        // the schema object so they are not lost when mapParamTypes strips top-level
        // keys. A parameter-level allOf is always moved so it can be merged with
        // the schema's own allOf below.
        const schemaOptionsKeys =
          this.swaggerTypesMapper.getSchemaOptionsKeys();
        const schemaOptionsFromParam: Record<string, any> = {};
        for (const key of schemaOptionsKeys) {
          // Skip 'type' and 'items' as they are handled by getCustomType
          if (key === 'type' || key === 'items') {
            continue;
          }
          // A key the schema leaves undefined does not take precedence, since
          // it would otherwise silently drop the parameter's own value.
          if (
            key in customType &&
            (key === 'allOf' ||
              (customType.schema as Record<string, any>)[key] === undefined)
          ) {
            schemaOptionsFromParam[key] = (customType as any)[key];
            delete (customType as any)[key];
          }
        }
        const existingSchema = customType.schema as Record<string, any>;
        if ('$ref' in existingSchema) {
          // Merge the parameter's allOf with the schema's own entries rather
          // than letting one overwrite the other.
          const { allOf: paramAllOf, ...restParamOptions } =
            schemaOptionsFromParam;
          (customType as any).schema = this.wrapModelRef(
            { ...existingSchema, ...restParamOptions },
            Array.isArray(paramAllOf) ? paramAllOf : []
          );
        } else {
          // Array params: getCustomType nests the model under `items`, so the
          // options (including allOf) describe the array itself.
          (customType as any).schema = {
            ...existingSchema,
            ...schemaOptionsFromParam,
            items: this.wrapModelRef(existingSchema.items)
          };
        }
        return customType;
      }

      const propertiesWithType = this.extractPropertiesFromType(
        param.type,
        schemas
      );
      if (!propertiesWithType) {
        return param;
      }

      return propertiesWithType.map(
        (property: ParameterObject & ParamWithTypeMetadata) => {
          const keysToOmit = [
            'isArray',
            'enumName',
            'enumSchema',
            'selfRequired'
          ];
          const parameterObject = {
            ...(omit(property, keysToOmit) as ParameterObject),
            in: 'query',
            required:
              'selfRequired' in property
                ? property.selfRequired
                : typeof property.required === 'boolean'
                  ? property.required
                  : true
          };

          // `enum` describes the value itself unless the property is an array,
          // whose enum already lives in `items`.
          const keysToMoveToSchema: string[] = [
            ...this.swaggerTypesMapper.getSchemaOptionsKeys(),
            ...('items' in property ? [] : ['enum'])
          ];
          const result = keysToMoveToSchema.reduce((acc, key) => {
            if (key in property) {
              acc.schema = { ...acc.schema, [key]: property[key] };
              delete acc[key];
            }
            return acc;
          }, parameterObject);
          // An inline object type lists its required fields as an array,
          // which belongs to the schema rather than the parameter.
          if (Array.isArray(property.required)) {
            result.schema = { ...result.schema, required: property.required };
          }
          return result;
        }
      ) as ParameterObject[];
    }
    if (this.isConstEnumObject(param.type as Record<string, any>)) {
      const enumValues = getEnumValues(param.type as Record<string, any>);
      const enumType = getEnumType(enumValues);
      return {
        ...param,
        schema: {
          type: enumType,
          enum: enumValues
        },
        selfRequired: param.required
      };
    }
    if (this.isObjectLiteral(param.type)) {
      const schemaFromObjectLiteral = this.createFromObjectLiteral(
        param.name as string,
        param.type as Record<string, any>,
        schemas
      );

      if (param.isArray) {
        return {
          ...param,
          schema: {
            type: 'array',
            items: omit(schemaFromObjectLiteral, 'name')
          },
          selfRequired: param.required
        };
      }
      return {
        ...param,
        schema: {
          type: schemaFromObjectLiteral.type,
          properties: schemaFromObjectLiteral.properties,
          ...(schemaFromObjectLiteral.required && {
            required: schemaFromObjectLiteral.required
          })
        },
        selfRequired: param.required
      };
    }
    return param;
  }

  /**
   *
   * @param type
   * @param schemas
   * @param pendingSchemasRefs Used internally to avoid infinite recursion
   */
  extractPropertiesFromType(
    type: Type<unknown>,
    schemas: Record<string, SchemaObject>,
    pendingSchemasRefs: string[] = []
  ) {
    const { prototype } = type;
    if (!prototype) {
      return;
    }
    const extraModels = exploreGlobalApiExtraModelsMetadata(type);
    extraModels.forEach((item) =>
      this.exploreModelSchema(item, schemas, pendingSchemasRefs)
    );

    this.modelPropertiesAccessor.applyMetadataFactory(prototype);
    const modelProperties =
      this.modelPropertiesAccessor.getModelProperties(prototype);
    const propertiesWithType = modelProperties.map((key) => {
      let property: ReturnType<typeof this.mergePropertyWithMetadata>;
      try {
        property = this.mergePropertyWithMetadata(
          key,
          prototype,
          schemas,
          pendingSchemasRefs
        );
      } catch (err) {
        // Prepend the current class name to the error message so that, as the
        // recursion unwinds, users see the full chain of classes involved in
        // the failure (e.g. "[RootDto] [ParentDto] [ChildDto] A circular
        // dependency has been detected ..."). This makes it much easier to
        // locate the offending class in large codebases.
        if (err instanceof Error) {
          const className = type?.name || 'UnknownType';
          const prefix = `[${className}] `;
          if (!err.message.startsWith(prefix)) {
            err.message = `${prefix}${err.message}`;
          }
        }
        throw err;
      }

      const schemaCombinators = ['oneOf', 'anyOf', 'allOf'];
      const declaredSchemaCombinator = schemaCombinators.find(
        (combinator) => combinator in property
      );
      if (declaredSchemaCombinator) {
        const reflectedPropertyMetadata = Reflect.getMetadata(
          DECORATORS.API_MODEL_PROPERTIES,
          prototype,
          key
        );
        const explicitOptions: string[] =
          Reflect.getMetadata(
            DECORATORS.API_MODEL_PROPERTY_EXPLICIT_OPTIONS,
            prototype,
            key
          ) ?? [];
        const hasDeclaredSchemaCombinator = schemaCombinators.some(
          (combinator) => combinator in (reflectedPropertyMetadata || {})
        );
        const schemaObjectMetadata = property as SchemaObjectMetadata;

        const arrayKeywords = [
          'items',
          'prefixItems',
          'minItems',
          'maxItems',
          'uniqueItems',
          'contains',
          'minContains',
          'maxContains',
          'additionalItems',
          'unevaluatedItems'
        ];
        const combinatorEntries = property[declaredSchemaCombinator];
        const hasArrayLevelCombinator =
          Array.isArray(combinatorEntries) &&
          combinatorEntries.some(
            (entry) =>
              entry &&
              typeof entry === 'object' &&
              arrayKeywords.some((kw) => kw in entry)
          );
        const keepCombinatorOnArray =
          explicitOptions.includes('items') ||
          hasArrayLevelCombinator ||
          (declaredSchemaCombinator === 'allOf' &&
            explicitOptions.includes('type') &&
            reflectedPropertyMetadata?.type !== 'array' &&
            reflectedPropertyMetadata?.type !== Object);
        if (
          (schemaObjectMetadata?.type === 'array' ||
            schemaObjectMetadata.isArray) &&
          !keepCombinatorOnArray
        ) {
          schemaObjectMetadata.items = {};
          schemaObjectMetadata.items[declaredSchemaCombinator] =
            property[declaredSchemaCombinator];
          delete property[declaredSchemaCombinator];
        } else if (hasDeclaredSchemaCombinator) {
          // A declared combinator describes the property, so the keywords
          // inferred from its TypeScript type give way to it.
          for (const keyword of ['type', 'additionalProperties']) {
            if (
              !explicitOptions.includes(keyword) &&
              !(keyword === 'type' && schemaObjectMetadata.isArray)
            ) {
              delete schemaObjectMetadata[keyword];
            }
          }
        }
      }
      return property as ParameterObject;
    });
    return propertiesWithType;
  }

  /**
   *
   * @param type
   * @param schemas
   * @param pendingSchemasRefs Used internally to avoid infinite recursion
   */
  exploreModelSchema(
    type: Type<unknown> | Function,
    schemas: Record<string, SchemaObject>,
    pendingSchemasRefs: string[] = []
  ): string {
    if (this.isLazyTypeFunc(type as Function)) {
      type = (type as Function)();
    }
    const propertiesWithType = this.extractPropertiesFromType(
      type as Type<unknown>,
      schemas,
      pendingSchemasRefs
    );
    if (!propertiesWithType) {
      return '';
    }
    const extensionProperties = getClassExtensions(type as Function);

    const { schemaName, schemaProperties } = this.getSchemaMetadata(type);

    const typeDefinition: SchemaObject = {
      type: 'object',
      properties: mapValues(keyBy(propertiesWithType, 'name'), (property) => {
        const keysToOmit = [
          'name',
          'isArray',
          'enumName',
          'enumSchema',
          'selfRequired'
        ];

        if ('required' in property && Array.isArray(property.required)) {
          return omit(property, keysToOmit);
        }

        return omit(property, [...keysToOmit, 'required']);
      }) as Record<string, SchemaObject | ReferenceObject>,
      ...extensionProperties,
      ...schemaProperties
    };

    const typeDefinitionRequiredFields = propertiesWithType
      .filter((property) =>
        'selfRequired' in property
          ? property.selfRequired != false
          : property.required != false && !Array.isArray(property.required)
      )
      .map((property) => property.name);

    if (typeDefinitionRequiredFields.length > 0) {
      typeDefinition['required'] = typeDefinitionRequiredFields;
    }

    if (schemas[schemaName] && !isEqual(schemas[schemaName], typeDefinition)) {
      Logger.warn(
        `Duplicate DTO detected: "${schemaName}" is defined multiple times with different schemas.\n` +
          `Consider using unique class names or applying @ApiExtraModels() decorator with custom schema names.\n` +
          `Note: This will throw an error in the next major version.`
      );
    }

    schemas[schemaName] = typeDefinition;

    return schemaName;
  }

  getSchemaMetadata(type: Function | Type<unknown>) {
    const schemas: ApiSchemaOptions[] =
      Reflect.getOwnMetadata(DECORATORS.API_SCHEMA, type) ?? [];
    const { name, ...schemaProperties } = schemas[schemas.length - 1] ?? {};
    return { schemaName: name ?? type.name, schemaProperties };
  }

  mergePropertyWithMetadata(
    key: string,
    prototype: Type<unknown>,
    schemas: Record<string, SchemaObject>,
    pendingSchemaRefs: string[],
    metadata?: SchemaObjectMetadata
  ):
    | SchemaObjectMetadata
    | ReferenceObject
    | ParameterObject
    | (SchemaObject & { selfRequired?: boolean }) {
    if (!metadata) {
      metadata =
        omit(
          Reflect.getMetadata(DECORATORS.API_MODEL_PROPERTIES, prototype, key),
          'link'
        ) || {};
    }

    if (this.isLazyTypeFunc(metadata.type as Function)) {
      metadata.type = (metadata.type as Function)();
      // An array type next to "isArray: true" is a nested array here
      if (!metadata.isArray) {
        [metadata.type, metadata.isArray] = getTypeIsArrayTuple(
          metadata.type as Function,
          metadata.isArray
        );
      }
    }

    metadata = this.resolveLazyEnum(metadata);

    if (metadata.default !== undefined) {
      metadata = {
        ...metadata,
        default: this.pickDocumentedDefaultKeys(metadata.default, metadata.type)
      };
    }

    if (Array.isArray(metadata.type)) {
      return this.createFromNestedArray(
        key,
        metadata,
        schemas,
        pendingSchemaRefs
      );
    }

    return this.createSchemaMetadata(key, metadata, schemas, pendingSchemaRefs);
  }

  /**
   * Resolves an `enum` given as a function (see `ApiProperty`) into the same
   * metadata the decorator would have produced for static values.
   */
  private resolveLazyEnum<
    T extends { enum?: unknown; isArray?: boolean; type?: unknown }
  >(metadata: T): T {
    if (typeof metadata.enum !== 'function') {
      return metadata;
    }
    const lazyEnum = metadata.enum as () => SwaggerEnumType;
    const enumValues = getEnumValues(lazyEnum);

    if (metadata.isArray) {
      return {
        ...omit(metadata, 'enum'),
        type: 'array',
        items: {
          type: getEnumType(enumValues, metadata.type),
          enum: enumValues
        }
      } as unknown as T;
    }
    return {
      ...metadata,
      enum: enumValues,
      type: isLazyEnumTypeInferred(lazyEnum)
        ? getEnumType(enumValues)
        : metadata.type
    };
  }

  createEnumParam(
    param: ParamWithTypeMetadata & BaseParameterObject,
    schemas: Record<string, SchemaObject>
  ) {
    const enumName = param.enumName;
    const $ref = getSchemaPath(enumName);

    if (!(enumName in schemas)) {
      const _enum = param.enum
        ? param.enum
        : param.schema
          ? param.schema['items']
            ? param.schema['items']['enum']
            : param.schema['enum']
          : param.isArray && param.items
            ? param.items.enum
            : undefined;

      schemas[enumName] = {
        type: this.getEnumParamType(param),
        enum: _enum,
        ...param.enumSchema,
        ...(param['x-enumNames'] ? { 'x-enumNames': param['x-enumNames'] } : {})
      };
    } else {
      // Enum type is already defined so grab it and
      // assign additional metadata if specified
      if (param.enumSchema) {
        schemas[enumName] = {
          ...schemas[enumName],
          ...param.enumSchema
        };
      }
    }

    const newSchema =
      param.isArray || param.schema?.['items']
        ? { ...param.schema, type: 'array', items: { $ref } }
        : { $ref };

    return omit({ ...param, schema: newSchema }, [
      'isArray',
      'items',
      'enumName',
      'enum',
      'x-enumNames',
      'enumSchema'
    ]);
  }

  createEnumSchemaType(
    key: string,
    metadata: SchemaObjectMetadata,
    schemas: Record<string, SchemaObject>
  ): SchemaObjectMetadata {
    if (!('enumName' in metadata) || !metadata.enumName) {
      return {
        ...metadata,
        name: metadata.name || key
      };
    }

    const enumName = metadata.enumName;
    const $ref = getSchemaPath(enumName);

    const enumType: string =
      (metadata.isArray ? metadata.items['type'] : metadata.type) ?? 'string';

    if (!schemas[enumName]) {
      schemas[enumName] = {
        type: enumType,
        enum:
          metadata.isArray && metadata.items
            ? metadata.items['enum']
            : metadata.enum,
        description: metadata.description ?? undefined,
        'x-enumNames': metadata['x-enumNames'] ?? undefined,
        ...metadata.enumSchema
      };
    } else {
      if (metadata.enumSchema) {
        schemas[enumName] = {
          ...schemas[enumName],
          ...metadata.enumSchema
        };
      }

      if (metadata['x-enumNames']) {
        schemas[enumName]['x-enumNames'] = metadata['x-enumNames'];
      }
    }

    const _schemaObject = {
      ...metadata,
      name: metadata.name || key,
      type: metadata.isArray ? 'array' : 'string'
    };

    const existingCombinator = (['oneOf', 'anyOf'] as const).find(
      (key) => key in metadata && Array.isArray(metadata[key])
    );

    const refHost = metadata.isArray
      ? { items: { $ref } }
      : existingCombinator
        ? { [existingCombinator]: [...metadata[existingCombinator], { $ref }] }
        : { allOf: [{ $ref }] };

    const paramObject = { ..._schemaObject, ...refHost };
    const pathsToOmit = ['enum', 'enumName', 'enumSchema', 'x-enumNames'];

    if (!metadata.isArray) {
      pathsToOmit.push('type');
    }

    return omit(paramObject, pathsToOmit) as SchemaObjectMetadata;
  }

  createNotBuiltInTypeReference(
    key: string,
    metadata: SchemaObjectMetadata,
    trueMetadataType: unknown,
    schemas: Record<string, SchemaObject>,
    pendingSchemaRefs: string[]
  ): SchemaObjectMetadata {
    if (isUndefined(trueMetadataType)) {
      const errorIn =
        pendingSchemaRefs?.length > 0
          ? `in "${pendingSchemaRefs[pendingSchemaRefs.length - 1]}" `
          : '';

      throw new Error(
        `A circular dependency has been detected ${errorIn}(property key: "${key}"). To resolve this, use a lazy resolver for the property type ("type: () => ClassType") on each side of the relationship, or break the cycle by introducing a reference via @ApiExtraModels.`
      );
    }
    let { schemaName: schemaObjectName } = this.getSchemaMetadata(
      trueMetadataType as Function | Type<unknown>
    );

    if (
      !(schemaObjectName in schemas) &&
      !pendingSchemaRefs.includes(schemaObjectName)
    ) {
      schemaObjectName = this.exploreModelSchema(
        trueMetadataType as Function,
        schemas,
        [...pendingSchemaRefs, schemaObjectName]
      );
    }
    const $ref = getSchemaPath(schemaObjectName);
    if (metadata.isArray) {
      return this.transformToArraySchemaProperty(metadata, key, { $ref });
    }
    const keysToRemove = ['type', 'isArray', 'required', 'name'];
    const validMetadataObject = omit(metadata, keysToRemove);
    const extraMetadataKeys = Object.keys(validMetadataObject);

    if (extraMetadataKeys.length > 0) {
      return {
        name: metadata.name || key,
        required: metadata.required,
        ...validMetadataObject,
        ...(validMetadataObject['nullable'] ? { type: 'object' } : {}),
        allOf: [
          ...(Array.isArray(validMetadataObject.allOf)
            ? validMetadataObject.allOf
            : []),
          { $ref }
        ]
      } as SchemaObjectMetadata;
    }
    return {
      name: metadata.name || key,
      required: metadata.required,
      $ref
    } as SchemaObjectMetadata;
  }

  transformToArraySchemaProperty(
    metadata: SchemaObjectMetadata,
    key: string,
    type: string | Record<string, any>
  ): SchemaObjectMetadata {
    const keysToRemove = ['type', 'enum'];
    const [movedProperties, keysToMove] =
      this.extractPropertyModifiers(metadata);
    const schemaHost = {
      ...omit(metadata, [...keysToRemove, ...keysToMove]),
      name: metadata.name || key,
      type: 'array',
      items: metadata.items
        ? { ...(metadata.items as Record<string, any>), ...movedProperties }
        : isString(type)
          ? { type, ...movedProperties }
          : { ...type, ...movedProperties }
    };
    schemaHost.items = omitBy(schemaHost.items, isUndefined);

    return schemaHost as unknown;
  }

  mapArrayCtorParam(param: ParamWithTypeMetadata): any {
    const { schema } = param as BaseParameterObject;
    // Only an array schema is kept: "@ApiHeader()" always sets a string schema,
    // and "enum" without "isArray" sets a scalar one
    const isArraySchema =
      !!schema && 'type' in schema && schema.type === 'array';

    return {
      ...omit(param, 'type'),
      schema: isArraySchema
        ? schema
        : {
            type: 'array',
            items: {
              type: 'string'
            }
          }
    };
  }

  createFromObjectLiteral(
    key: string,
    literalObj: Record<string, any>,
    schemas: Record<string, SchemaObject>,
    pendingSchemaRefs: string[] = []
  ) {
    const objLiteralKeys = Object.keys(literalObj);
    const properties = {};
    const required = [];

    objLiteralKeys.forEach((key) => {
      const propertyCompilerMetadata = literalObj[key];
      if (isEnumArray<Record<string, any>>(propertyCompilerMetadata)) {
        propertyCompilerMetadata.type = 'array';

        const enumValues = getEnumValues(propertyCompilerMetadata.enum);
        propertyCompilerMetadata.items = {
          type: propertyCompilerMetadata.items?.type ?? getEnumType(enumValues),
          enum: enumValues
        };
        delete propertyCompilerMetadata.enum;
      } else if (propertyCompilerMetadata.enum) {
        const enumValues = getEnumValues(propertyCompilerMetadata.enum);

        propertyCompilerMetadata.enum = enumValues;
        if (!propertyCompilerMetadata.type) {
          propertyCompilerMetadata.type = getEnumType(enumValues);
        }
      }
      const propertyMetadata = this.mergePropertyWithMetadata(
        key,
        Object,
        schemas,
        pendingSchemaRefs,
        propertyCompilerMetadata
      );

      // A nested object literal tells whether it is required itself with
      // "selfRequired", and lists the required keys of its own properties
      // with "required".
      const nestedRequired = Array.isArray(propertyMetadata['required'])
        ? (propertyMetadata['required'] as string[])
        : undefined;
      const isRequired =
        'selfRequired' in propertyMetadata
          ? propertyMetadata.selfRequired
          : !nestedRequired && propertyMetadata['required'];
      if (isRequired) {
        required.push(key);
      }
      const keysToRemove = ['isArray', 'name', 'selfRequired'];
      if (!nestedRequired?.length) {
        keysToRemove.push('required');
      }
      const validMetadataObject = omit(propertyMetadata, keysToRemove);
      properties[key] = validMetadataObject;
    });

    const schema: {
      name: string;
      type: 'object';
      properties: Record<string, any>;
      required?: string[];
    } = {
      name: key,
      type: 'object',
      properties
    };
    // An empty "required" array is not valid in OpenAPI 3.0
    if (required.length > 0) {
      schema.required = required;
    }
    return schema;
  }

  createFromNestedArray(
    key: string,
    metadata: SchemaObjectMetadata,
    schemas: Record<string, SchemaObject>,
    pendingSchemaRefs: string[]
  ) {
    let elementType: unknown = metadata.type;
    let depth = 0;
    while (Array.isArray(elementType)) {
      elementType = elementType[0];
      depth++;
    }
    const schema = omit(
      this.createSchemaMetadata(
        key,
        metadata,
        schemas,
        pendingSchemaRefs,
        elementType
      ),
      ['isArray']
    ) as SchemaObject & { name?: string };

    // A lazy nested array type such as `type: () => [[Cell]]` (which the CLI
    // plugin also emits for `Cell[][]`) arrives here with `isArray`, so the
    // schema built above is already the outermost array and carries the
    // property metadata ("required", "description", "nullable", ...). Only
    // its items are wrapped in the nested arrays
    if (schema.type === 'array' && schema.items) {
      return { ...schema, items: this.wrapInArrays(schema.items, depth) };
    }

    // Without `isArray` the schema built above is the element schema
    return this.wrapInArrays(omit(schema, ['name']), depth, key);
  }

  private wrapInArrays(
    items: SchemaObject | ReferenceObject,
    depth: number,
    name?: string
  ): SchemaObject | ReferenceObject {
    for (let i = 0; i < depth; i++) {
      items = {
        ...(name !== undefined && { name }),
        type: 'array',
        items
      } as SchemaObject;
    }
    return items;
  }

  private createSchemaMetadata(
    key: string,
    metadata: SchemaObjectMetadata,
    schemas: Record<string, SchemaObject>,
    pendingSchemaRefs: string[],
    nestedArrayType?: unknown
  ):
    | SchemaObjectMetadata
    | ReferenceObject
    | ParameterObject
    | (SchemaObject & { selfRequired?: boolean }) {
    const typeRef = nestedArrayType || metadata.type;
    if (metadata.enum && typeRef === Object) {
      const enumValues = getEnumValues(metadata.enum);
      const enumType = getEnumType(enumValues);

      if (metadata.isArray) {
        return this.transformToArraySchemaProperty(
          {
            ...metadata,
            items: {
              type: enumType,
              enum: enumValues
            }
          } as SchemaObjectMetadata,
          key,
          { type: enumType, enum: enumValues }
        );
      }

      return this.createSchemaMetadata(
        key,
        {
          ...metadata,
          type: enumType,
          enum: enumValues
        } as SchemaObjectMetadata,
        schemas,
        pendingSchemaRefs,
        enumType
      );
    }
    if (this.isConstEnumObject(typeRef as Record<string, any>)) {
      const enumValues = getEnumValues(typeRef as Record<string, any>);
      const enumType = getEnumType(enumValues);
      const syntheticMetadata = {
        ...metadata,
        type: enumType,
        enum: enumValues
      } as SchemaObjectMetadata;
      return this.createSchemaMetadata(
        key,
        syntheticMetadata,
        schemas,
        pendingSchemaRefs,
        enumType
      );
    }
    if (this.isObjectLiteral(typeRef as Record<string, any>)) {
      const schemaFromObjectLiteral = this.createFromObjectLiteral(
        key,
        typeRef as Record<string, any>,
        schemas,
        pendingSchemaRefs
      );
      // Keep the options of the property itself (e.g. "description" or "nullable")
      const propertyOptions = omit(metadata, [
        'type',
        'isArray',
        'required',
        'name',
        'selfRequired'
      ]) as Omit<SchemaObject, 'type' | 'required'>;
      if (metadata.isArray) {
        return {
          ...propertyOptions,
          name: schemaFromObjectLiteral.name,
          type: 'array',
          items: omit(schemaFromObjectLiteral, 'name'),
          selfRequired: metadata.required as boolean
        };
      }

      return {
        ...propertyOptions,
        ...schemaFromObjectLiteral,
        selfRequired: metadata.required as boolean
      };
    }

    if (isString(typeRef)) {
      if (isEnumMetadata(metadata)) {
        return this.createEnumSchemaType(key, metadata, schemas);
      }
      if (metadata.isArray) {
        return this.transformToArraySchemaProperty(metadata, key, typeRef);
      }

      return {
        ...metadata,
        name: metadata.name || key
      };
    }
    if (isDateCtor(typeRef as Function)) {
      const format = metadata.format || getDateCtorFormat(typeRef as Function);
      if (metadata.isArray) {
        return this.transformToArraySchemaProperty(metadata, key, {
          ...(format && { format }),
          type: 'string'
        });
      }
      return {
        ...(format && { format }),
        ...metadata,
        type: 'string',
        name: metadata.name || key
      } as SchemaObjectMetadata;
    }
    if (this.isBigInt(typeRef as Function)) {
      if (metadata.isArray) {
        return this.transformToArraySchemaProperty(metadata, key, {
          format: metadata.format || 'int64',
          type: 'integer'
        });
      }
      return {
        format: 'int64',
        ...metadata,
        type: 'integer',
        name: metadata.name || key
      } as SchemaObjectMetadata;
    }
    if (!isBuiltInType(typeRef as Function)) {
      return this.createNotBuiltInTypeReference(
        key,
        metadata,
        typeRef,
        schemas,
        pendingSchemaRefs
      );
    }
    const typeName = this.getTypeName(typeRef as Type<unknown>);
    const itemType = this.swaggerTypesMapper.mapTypeToOpenAPIType(typeName);

    if (metadata.isArray) {
      return this.transformToArraySchemaProperty(metadata, key, {
        type: itemType
      });
    } else if (itemType === 'array') {
      const defaultOnArray = 'string';

      // Check if the schema has a combinator because if so
      // we should not auto-wrap the type in an array
      //
      // Example:
      // @ApiProperty({
      //   oneOf: [
      //     { type: 'array', items: { type: 'string' } },
      //     { type: 'array', items: { type: 'number' } },
      //     { type: 'array', items: { type: 'boolean' } }
      //   ],
      // })
      // attribute: string[] | number[] | boolean[];
      //
      // this should not produce an array of arrays
      const hasSchemaCombinator = ['oneOf', 'anyOf', 'allOf'].some(
        (combinator) => combinator in metadata
      );
      if (hasSchemaCombinator) {
        return {
          ...metadata,
          type: undefined,
          name: metadata.name || key
        };
      }

      return this.transformToArraySchemaProperty(metadata, key, {
        type: defaultOnArray
      });
    }
    return {
      ...metadata,
      name: metadata.name || key,
      type: itemType
    } as SchemaObjectMetadata;
  }

  private isArrayCtor(type: Type<unknown> | string): boolean {
    return type === Array;
  }

  private isPrimitiveType(type: Type<unknown> | string): boolean {
    return (
      isFunction(type) &&
      [String, Boolean, Number].some((item) => item === type)
    );
  }

  isLazyTypeFunc(
    type: Function | Type<unknown> | string
  ): type is { type: Function } & Function {
    return isFunction(type) && type.name == 'type';
  }

  /**
   * Keeps only the keys of a default value that its model documents, so that a
   * property hidden from the model (e.g. with "@ApiHideProperty()") is not
   * published through the default of a property that holds the model.
   */
  private pickDocumentedDefaultKeys(
    value: unknown,
    type: unknown,
    ancestors = new Set<object>()
  ): unknown {
    if (Array.isArray(value)) {
      return value.map((item) =>
        this.pickDocumentedDefaultKeys(item, type, ancestors)
      );
    }
    if (!value || typeof value !== 'object' || value instanceof Date) {
      return value;
    }
    while (Array.isArray(type)) {
      type = type[0];
    }
    const model = value.constructor === Object ? type : value.constructor;
    if (!this.isUserDefinedClass(model)) {
      return value;
    }
    if (ancestors.has(value)) {
      return undefined;
    }
    ancestors.add(value);

    const documentedValue: Record<string, unknown> = {};
    const prototype = model.prototype;
    this.modelPropertiesAccessor.applyMetadataFactory(prototype);
    for (const key of this.modelPropertiesAccessor.getModelProperties(
      prototype
    )) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) {
        continue;
      }
      const { type: propertyType } =
        Reflect.getMetadata(DECORATORS.API_MODEL_PROPERTIES, prototype, key) ??
        {};
      documentedValue[key] = this.pickDocumentedDefaultKeys(
        value[key],
        this.isLazyTypeFunc(propertyType) ? propertyType() : propertyType,
        ancestors
      );
    }
    ancestors.delete(value);
    return documentedValue;
  }

  /**
   * Applies "pickDocumentedDefaultKeys" to the default of a parameter, declared
   * either on the parameter itself (e.g. with "@ApiQuery()") or on a property
   * of a query, path or header model. Only the type the default was declared
   * with tells which of its keys are hidden, so this has to run while the
   * parameter still carries that type.
   */
  pickDocumentedParamDefault(
    param: ParamWithTypeMetadata
  ): ParamWithTypeMetadata {
    const { default: defaultValue, type } = param as SchemaObjectMetadata;
    if (defaultValue === undefined) {
      return param;
    }
    return {
      ...param,
      default: this.pickDocumentedDefaultKeys(
        defaultValue,
        this.isLazyTypeFunc(type as Function) ? (type as Function)() : type
      )
    } as ParamWithTypeMetadata;
  }

  private isUserDefinedClass(type: unknown): type is Type<unknown> {
    return (
      isFunction(type) &&
      !isBuiltInType(type) &&
      !Function.prototype.toString.call(type).includes('[native code]')
    );
  }

  private getTypeName(type: Type<unknown> | string): string {
    return type && isFunction(type) ? type.name : (type as string);
  }

  private isObjectLiteral(obj: Record<string, any> | undefined) {
    if (typeof obj !== 'object' || !obj) {
      return false;
    }
    const hasOwnProp = Object.prototype.hasOwnProperty;
    let objPrototype = obj;
    while (
      Object.getPrototypeOf(
        (objPrototype = Object.getPrototypeOf(objPrototype))
      ) !== null
    );

    for (const prop in obj) {
      if (!hasOwnProp.call(obj, prop) && !hasOwnProp.call(objPrototype, prop)) {
        return false;
      }
    }
    return Object.getPrototypeOf(obj) === objPrototype;
  }

  private isBigInt(type: Function | Type<unknown> | string): boolean {
    return type === BigInt;
  }

  private isModelBody(param: ParamWithTypeMetadata): boolean {
    return (
      isBodyParameter(param) &&
      !isPrimitiveTypeName(param.type) &&
      !isDateCtor(param.type as Function) &&
      !this.isBigInt(param.type as Function)
    );
  }

  private getEnumParamType(
    param: ParamWithTypeMetadata & BaseParameterObject
  ): string {
    const type = param.isArray
      ? (param.schema?.['items']?.['type'] ?? param.items?.type)
      : (param.schema?.['type'] ?? param.type);
    const name = isFunction(type) ? type.name : type;
    const mapped = isString(name)
      ? this.swaggerTypesMapper.mapTypeToOpenAPIType(name)
      : undefined;
    return mapped ?? 'string';
  }

  /**
   * Determines whether an object is a const-enum-like object (e.g., created with `as const`).
   * Such objects have all values as primitive strings or numbers and no function values.
   * This pattern is used when TypeScript namespaces merge a const object and a type alias:
   *   export const MyEnum = { A: 'a', B: 'b' } as const;
   *   export type MyEnum = (typeof MyEnum)[keyof typeof MyEnum];
   * With SWC, `Reflect.getMetadata('design:type', ...)` may resolve to the const object
   * itself rather than `Object`, causing swagger to misinterpret it as an object literal schema.
   */
  private isConstEnumObject(obj: Record<string, any>): boolean {
    if (typeof obj !== 'object' || !obj || Array.isArray(obj)) {
      return false;
    }
    const values = Object.values(obj);
    if (values.length === 0) {
      return false;
    }
    return values.every(
      (value) => typeof value === 'string' || typeof value === 'number'
    );
  }

  private extractPropertyModifiers(
    metadata: SchemaObjectMetadata
  ): [Partial<SchemaObjectMetadata>, string[]] {
    const modifierKeys = [
      'exclusiveMaximum',
      'exclusiveMinimum',
      'format',
      'maximum',
      'maxLength',
      'minimum',
      'minLength',
      'multipleOf',
      'pattern'
    ];
    return [pick(metadata, modifierKeys), modifierKeys];
  }

  private createSchemaOverrideParam(
    param: ParamWithTypeMetadata,
    schema: SchemaObject | ReferenceObject,
    schemas: Record<string, SchemaObject>
  ):
    | ParamWithTypeMetadata
    | BaseParameterObject
    | Array<ParamWithTypeMetadata | BaseParameterObject>
    | undefined {
    const baseParam = omit(param, [
      'isArray',
      'standardSchema',
      'type'
    ]) as Omit<ParamWithTypeMetadata, 'isArray' | 'standardSchema' | 'type'>;

    if (isBodyParameter(param)) {
      const name =
        param.name || (isFunction(param.type) ? param.type.name : param.type);
      return {
        ...baseParam,
        name,
        schema
      };
    }

    if (param.name) {
      return this.withPromotedSchemaDescription(baseParam, schema);
    }

    const objectSchemas = this.getObjectSchemas(schema, schemas);
    if (objectSchemas.length === 0) {
      return undefined;
    }

    const properties = Object.assign(
      {},
      ...objectSchemas.map((objectSchema) => objectSchema.properties)
    ) as Record<string, SchemaObject | ReferenceObject>;
    const requiredProperties = new Set(
      objectSchemas.flatMap((objectSchema) => objectSchema.required ?? [])
    );
    return Object.entries(properties).map(([name, propertySchema]) =>
      this.withPromotedSchemaDescription(
        {
          ...baseParam,
          name,
          // A path parameter is always required in OpenAPI
          required: baseParam.in === 'path' || requiredProperties.has(name)
        },
        propertySchema
      )
    );
  }

  /**
   * Returns the object schemas that describe the given schema. A named schema
   * is a reference to its component, and a schema derived from a named one,
   * such as Zod's `.optional()` or `.refine()`, is an `allOf` with that
   * reference.
   */
  private getObjectSchemas(
    schema: SchemaObject | ReferenceObject,
    schemas: Record<string, SchemaObject>
  ): SchemaObject[] {
    if ('$ref' in schema) {
      const component = schemas[schema.$ref.replace(getSchemaPath(''), '')];
      return component ? this.getObjectSchemas(component, schemas) : [];
    }
    const nestedSchemas = (schema.allOf ?? []).flatMap((nestedSchema) =>
      this.getObjectSchemas(nestedSchema, schemas)
    );
    return schema.type === 'object' && schema.properties
      ? [...nestedSchemas, schema]
      : nestedSchemas;
  }

  private withPromotedSchemaDescription(
    baseParam: Record<string, unknown>,
    schema: SchemaObject | ReferenceObject
  ): BaseParameterObject {
    const description: string | undefined =
      (baseParam.description as string | undefined) ??
      (schema as SchemaObject).description;
    return description === undefined
      ? { ...baseParam, schema }
      : { ...baseParam, description, schema };
  }

  expandStandardSchemaParam(
    param: ParamWithTypeMetadata,
    schemas: Record<string, SchemaObject>
  ): ParamWithTypeMetadata[] | undefined {
    // Named and body params are never expanded into several parameters, so
    // converting them here would only discard the result and leave
    // `createFromModel` to convert them a second time. A user-supplied
    // converter that is not idempotent would register duplicate components.
    if (!param.standardSchema || param.name || isBodyParameter(param)) {
      return undefined;
    }
    const schema = this.getSchemaOverride(param, schemas);
    if (!schema) {
      return undefined;
    }
    const expanded = this.createSchemaOverrideParam(param, schema, schemas);
    return Array.isArray(expanded)
      ? (expanded as ParamWithTypeMetadata[])
      : undefined;
  }

  private getSchemaOverride(
    param: ParamWithTypeMetadata,
    schemas: Record<string, SchemaObject>
  ): SchemaObject | ReferenceObject | undefined {
    // Parameters describe incoming data, so they always use the input schema.
    return this.standardSchemaOpenApiConverter.convertInto(
      param.standardSchema,
      schemas,
      'input'
    );
  }
}
