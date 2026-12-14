import isFunction from 'es-toolkit/compat/isFunction';
import isString from 'es-toolkit/compat/isString';
import isUndefined from 'es-toolkit/compat/isUndefined';
import omit from 'es-toolkit/compat/omit';
import omitBy from 'es-toolkit/compat/omitBy';
import pick from 'es-toolkit/compat/pick';
import { ApiPropertyOptions } from '../decorators/index.js';
import {
  BaseParameterObject,
  ReferenceObject,
  SchemaObject
} from '../interfaces/open-api-spec.interface.js';
import { isBodyParameter } from '../utils/is-body-parameter.util.js';
import { wrapRefInAllOf } from '../utils/wrap-ref-in-all-of.util.js';
import { ParamWithTypeMetadata } from './parameter-metadata-accessor.js';

type KeysToRemove =
  | keyof ApiPropertyOptions
  | '$ref'
  | 'properties'
  | 'enumName'
  | 'enumSchema'
  | 'standardSchema'
  | 'selfRequired';

export class SwaggerTypesMapper {
  private readonly arrayItemModifierKeys: Array<keyof SchemaObject> = [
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

  private readonly keysToRemove: Array<KeysToRemove> = [
    'isArray',
    'enum',
    'enumName',
    'enumSchema',
    '$ref',
    'standardSchema',
    'selfRequired',
    'exampleMaxDepth',
    // Only meaningful for properties sent in responses; a request parameter
    // cannot be read-only, so it is dropped rather than moved into the schema.
    'readOnly',
    ...this.getSchemaOptionsKeys()
  ];

  mapParamTypes(
    parameters: Array<ParamWithTypeMetadata | BaseParameterObject>
  ) {
    const mapped = parameters.map((param) => {
      if (
        this.hasSchemaDefinition(param as BaseParameterObject) ||
        this.hasRawContentDefinition(param)
      ) {
        if (Array.isArray(param.required) && 'schema' in param) {
          // The schema may be the object stored by a decorator (e.g. a
          // reused "@ApiHeader()"), so it is copied rather than written to
          param = {
            ...omit(param, 'required'),
            schema: {
              ...(param.schema as SchemaObject),
              required: param.required
            }
          };
        }
        if ('selfRequired' in param) {
          param.required = param.selfRequired;
        }
        if (
          'schema' in param &&
          !isBodyParameter(param as ParamWithTypeMetadata)
        ) {
          return {
            ...this.omitParamKeys(param),
            schema: this.mergeSchemaAnnotations(
              param.schema as SchemaObject | ReferenceObject,
              param
            )
          };
        }
        return this.omitParamKeys(param);
      }
      const { type } = param as ParamWithTypeMetadata;
      const typeName =
        type && isFunction(type)
          ? this.mapTypeToOpenAPIType(type.name)
          : this.mapTypeToOpenAPIType(type);

      const paramWithTypeMetadata = omitBy(
        {
          ...param,
          type: typeName
        },
        isUndefined
      );

      if (this.isEnumArrayType(paramWithTypeMetadata)) {
        return this.mapEnumArrayType(
          paramWithTypeMetadata as ParamWithTypeMetadata,
          this.keysToRemove
        );
      } else if (paramWithTypeMetadata.isArray) {
        return this.mapArrayType(
          paramWithTypeMetadata as ParamWithTypeMetadata,
          this.keysToRemove
        );
      }
      return {
        ...omit(param, this.keysToRemove),
        schema: omitBy(
          {
            ...this.getSchemaOptions(param),
            ...((param as BaseParameterObject).schema || {}),
            enum: paramWithTypeMetadata.enum,
            type: paramWithTypeMetadata.type,
            $ref: (paramWithTypeMetadata as ReferenceObject).$ref
          },
          isUndefined
        )
      };
    });
    mapped.forEach((param) => this.moveArrayExamplesIntoSchema(param));
    return mapped;
  }

  /**
   * An array `examples` is the JSON Schema keyword, which only the schema
   * accepts. A map of Example Objects is the parameter's own and stays.
   */
  private moveArrayExamplesIntoSchema(param: Record<string, any>) {
    if (
      !Array.isArray(param.examples) ||
      !param.schema ||
      isBodyParameter(param as ParamWithTypeMetadata)
    ) {
      return;
    }
    const schema = {
      ...param.schema,
      examples: param.schema.examples ?? param.examples
    };
    param.schema = '$ref' in schema ? wrapRefInAllOf(schema) : schema;
    delete param.examples;
  }

  mapTypeToOpenAPIType(type: string | Function): string {
    if (!(type && (type as string).charAt)) {
      return;
    }
    return (type as string).charAt(0).toLowerCase() + (type as string).slice(1);
  }

  mapEnumArrayType(param: Record<string, any>, keysToRemove: KeysToRemove[]) {
    return {
      ...omit(param, keysToRemove),
      schema: {
        ...this.getSchemaOptions(param),
        type: 'array',
        items: param.items
      }
    };
  }

  mapArrayType(
    param: (ParamWithTypeMetadata & SchemaObject) | BaseParameterObject,
    keysToRemove: KeysToRemove[]
  ) {
    const explicitItems = (param as SchemaObject).items;
    const items = omitBy(
      {
        ...((param as BaseParameterObject).schema || {}),
        enum: (param as ParamWithTypeMetadata).enum,
        type: this.mapTypeToOpenAPIType((param as ParamWithTypeMetadata).type)
      },
      isUndefined
    );
    const modifierProperties = pick(param, this.arrayItemModifierKeys);
    return {
      ...omit(param, keysToRemove),
      schema: {
        ...omit(this.getSchemaOptions(param), this.arrayItemModifierKeys),
        type: 'array',
        items: explicitItems
          ? { ...explicitItems, ...modifierProperties }
          : isString((items as any).type)
            ? { type: (items as any).type, ...modifierProperties }
            : { ...(items as any).type, ...modifierProperties }
      }
    };
  }

  getSchemaOptionsKeys(): Array<keyof SchemaObject> {
    return [
      'properties',
      'patternProperties',
      'additionalProperties',
      'minimum',
      'maximum',
      'maxProperties',
      'minItems',
      'minProperties',
      'maxItems',
      'minLength',
      'maxLength',
      'exclusiveMaximum',
      'exclusiveMinimum',
      'uniqueItems',
      'multipleOf',
      'title',
      'format',
      'pattern',
      'nullable',
      'default',
      'example',
      'oneOf',
      'anyOf',
      'allOf',
      'type',
      'items',
      'writeOnly',
      'xml',
      'not',
      'discriminator',
      'externalDocs',
      'const',
      'contentEncoding',
      'contentMediaType'
    ];
  }

  private getSchemaOptions(param: Record<string, any>): Partial<SchemaObject> {
    const schemaKeys = this.getSchemaOptionsKeys();
    const optionsObject: Partial<SchemaObject> = schemaKeys.reduce(
      (acc, key) => ({
        ...acc,
        [key]: param[key]
      }),
      {}
    );
    return omitBy(optionsObject, isUndefined);
  }

  /**
   * Moves annotation-style schema options (e.g., example, default, minimum)
   * set on the parameter itself (for instance through `@ApiParam()` or
   * `@ApiQuery()`) into its schema, since `omitParamKeys` strips them from
   * the top level. Keys already present in the schema take precedence, and
   * structural keys are never copied so they cannot conflict with the schema.
   * The exception is `allOf`: constraints from both sides all apply, so the
   * parameter's entries are appended to the schema's.
   */
  private mergeSchemaAnnotations(
    schema: SchemaObject | ReferenceObject,
    param: Record<string, any>
  ): SchemaObject | ReferenceObject {
    let options = this.getSchemaOptions(param);
    if (
      'type' in schema &&
      schema.type === 'array' &&
      schema.items &&
      typeof schema.items === 'object'
    ) {
      const { items } = schema;
      const itemOptions = omitBy(
        pick(options, this.arrayItemModifierKeys),
        (_, key) => (items as Record<string, any>)[key] !== undefined
      );
      options = omit(options, this.arrayItemModifierKeys);
      if (Object.keys(itemOptions).length > 0) {
        const annotatedItems = { ...items, ...itemOptions };
        schema = {
          ...schema,
          items:
            '$ref' in annotatedItems
              ? wrapRefInAllOf(annotatedItems)
              : annotatedItems
        };
      }
    }
    const structuralKeys: Array<keyof SchemaObject> = [
      'type',
      'items',
      'properties',
      'patternProperties',
      'additionalProperties',
      'oneOf',
      'anyOf',
      'allOf',
      'not',
      'discriminator'
    ];
    const annotations = omitBy(
      omit(options, structuralKeys),
      (_, key) => (schema as Record<string, any>)[key] !== undefined
    );
    const paramAllOf: Array<SchemaObject | ReferenceObject> = Array.isArray(
      param.allOf
    )
      ? param.allOf
      : [];
    if (Object.keys(annotations).length === 0 && paramAllOf.length === 0) {
      return schema;
    }
    if ('$ref' in schema) {
      return wrapRefInAllOf({ ...schema, ...annotations }, paramAllOf);
    }
    if (paramAllOf.length === 0) {
      return { ...schema, ...annotations };
    }
    return {
      ...schema,
      ...annotations,
      allOf: [...((schema as SchemaObject).allOf || []), ...paramAllOf]
    };
  }

  private isEnumArrayType(param: Record<string, any>): boolean {
    return param.isArray && param.items && param.items.enum;
  }

  private hasSchemaDefinition(
    param: BaseParameterObject
  ): param is BaseParameterObject {
    return !!param.schema;
  }

  private hasRawContentDefinition(param: BaseParameterObject) {
    return 'content' in param;
  }

  private omitParamKeys(param: ParamWithTypeMetadata | BaseParameterObject) {
    return omit(param, this.keysToRemove);
  }
}
