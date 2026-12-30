import { Type } from '@nestjs/common';
import { DECORATORS } from '../constants.js';
import { EnumSchemaAttributes } from '../interfaces/enum-schema-attributes.interface.js';
import {
  EnumAllowedTypes,
  SchemaObjectMetadata
} from '../interfaces/schema-object-metadata.interface.js';
import {
  createLazyEnum,
  getEnumType,
  getEnumValues
} from '../utils/enum.utils.js';
import { createPropertyDecorator, getTypeIsArrayTuple } from './helpers.js';

export type ApiPropertyCommonOptions = SchemaObjectMetadata & {
  'x-enumNames'?: string[];
  /**
   * Lazy function returning the type for which the decorated property
   * can be used as an id
   *
   * Use together with @ApiDefaultGetter on the getter route of the type
   * to generate OpenAPI link objects
   *
   * @see [Swagger link objects](https://swagger.io/docs/specification/links/)
   */
  link?: () => Type<unknown> | Function;
  /**
   * Limits the depth of `example` / `examples` values emitted for this single
   * schema entry. Overrides `SwaggerDocumentOptions.exampleMaxDepth` for this
   * property only; sibling and nested schemas are unaffected.
   *
   * The metadata is stripped before the document is returned so it never
   * appears in the generated OpenAPI output.
   */
  exampleMaxDepth?: number;
};

export type ApiPropertyOptions =
  | ApiPropertyCommonOptions
  | (ApiPropertyCommonOptions & {
      enumName: string;
      enumSchema?: EnumSchemaAttributes;
    });

const isEnumArray = (
  opts: ApiPropertyOptions
): opts is {
  isArray: true;
  enum: EnumAllowedTypes;
  type: any;
  items: any;
} => opts.isArray && 'enum' in opts && opts.enum !== undefined;

/**
 * @publicApi
 */
export function ApiProperty(
  options: ApiPropertyOptions = {}
): PropertyDecorator {
  return createApiPropertyDecorator(options);
}

export function createApiPropertyDecorator(
  options: ApiPropertyOptions = {},
  overrideExisting = true
): PropertyDecorator {
  // An array type next to `isArray: true` is a nested array here
  const [type, isArray] = options.isArray
    ? [options.type, options.isArray]
    : getTypeIsArrayTuple(options.type, options.isArray);
  options = {
    ...options,
    type,
    isArray
  } as ApiPropertyOptions;

  if (
    options.enum !== undefined &&
    (options.type === String ||
      options.type === Number ||
      options.type === Boolean)
  ) {
    // The schema factory only reads `enumName` for a type given by name.
    options.type = options.type.name.toLowerCase();
  }

  if (typeof options.enum === 'function') {
    // Called when the document is generated, not now: the values may depend on
    // modules that are not loaded yet when the decorator is evaluated.
    options.enum = createLazyEnum(
      options.enum as () => any[] | Record<string, any>,
      !options.type
    );
  } else if (isEnumArray(options)) {
    const enumValues = getEnumValues(options.enum);
    options.items = {
      type: getEnumType(enumValues, options.type),
      enum: enumValues
    };
    options.type = 'array';
    delete options.enum;
  } else if ('enum' in options && options.enum !== undefined) {
    const enumValues = getEnumValues(options.enum);

    options.enum = enumValues;
    if (!options.type) {
      options.type = getEnumType(enumValues);
    }
  }

  if (
    Array.isArray(options.type) &&
    !isNestedArrayOfSchemaTypes(options.type)
  ) {
    // `getTypeIsArrayTuple` strips one level of array wrapping, so when
    // `options.type` is still an array here the caller provided a nested
    // array type (e.g. `type: [[String]]` or `type: [String], isArray: true`).
    // Capture the inner type before reassignment - reading `options.type[0]`
    // after the assignment below would index into the string `'array'` and
    // produce `items.items.type === 'a'` (the first character of `'array'`).
    const innerType = options.type[0];
    options.type = 'array';
    options.items = {
      type: 'array',
      items: {
        // Normalize built-in constructors (String, Number, Boolean, ...) to
        // their OpenAPI primitive names; `JSON.stringify` would otherwise drop
        // a raw constructor entirely from the emitted document.
        type:
          typeof innerType === 'function'
            ? innerType.name.charAt(0).toLowerCase() + innerType.name.slice(1)
            : innerType
      }
    };
  }

  if (options.pattern instanceof RegExp) {
    options.pattern = options.pattern.source;
  }

  const decorator = createPropertyDecorator(
    DECORATORS.API_MODEL_PROPERTIES,
    options,
    overrideExisting
  );
  if (!overrideExisting) {
    return decorator;
  }
  // Recorded so that the CLI plugin metadata of a subclass re-declaring the
  // property can tell the options set here from the ones the plugin inferred
  const explicitOptions = Object.keys(options).filter(
    (option) => options[option] !== undefined
  );
  return (target: object, propertyKey: string | symbol) => {
    decorator(target, propertyKey);
    Reflect.defineMetadata(
      DECORATORS.API_MODEL_PROPERTY_EXPLICIT_OPTIONS,
      [
        ...new Set([
          ...(Reflect.getOwnMetadata(
            DECORATORS.API_MODEL_PROPERTY_EXPLICIT_OPTIONS,
            target,
            propertyKey
          ) ?? []),
          ...explicitOptions
        ])
      ],
      target,
      propertyKey
    );
  };
}

export function ApiPropertyOptional(
  options: ApiPropertyOptions = {}
): PropertyDecorator {
  return ApiProperty({
    ...options,
    required: false
  } as ApiPropertyOptions);
}

export function ApiResponseProperty(
  options: Pick<
    ApiPropertyOptions,
    'type' | 'example' | 'format' | 'deprecated' | 'enum'
  > = {}
): PropertyDecorator {
  return ApiProperty({
    readOnly: true,
    ...options
  } as ApiPropertyOptions);
}

const PRIMITIVE_CONSTRUCTORS: Function[] = [String, Number, Boolean];

/**
 * Whether the items of a nested array type (e.g. `type: [[Cat]]`) need a
 * schema of their own: a model reference, or a type such as `Date` that is
 * not named after its OpenAPI type. Those are left to the schema object
 * factory, which resolves nested array types.
 */
function isNestedArrayOfSchemaTypes(type: unknown[]): boolean {
  let innerType = type[0];
  while (Array.isArray(innerType)) {
    innerType = innerType[0];
  }
  return (
    typeof innerType === 'function' &&
    !PRIMITIVE_CONSTRUCTORS.includes(innerType)
  );
}
