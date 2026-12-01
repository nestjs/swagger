import clone from 'es-toolkit/compat/clone';
import isNil from 'es-toolkit/compat/isNil';
import isUndefined from 'es-toolkit/compat/isUndefined';
import negate from 'es-toolkit/compat/negate';
import pickBy from 'es-toolkit/compat/pickBy';
import { DECORATORS } from '../constants.js';
import {
  ParameterLocation,
  ParameterObject,
  SchemaObject
} from '../interfaces/open-api-spec.interface.js';
import { SwaggerEnumType } from '../types/swagger-enum.type.js';
import { getEnumType, getEnumValues } from '../utils/enum.utils.js';
import { createClassDecorator, createParamDecorator } from './helpers.js';

export interface ApiHeaderOptions extends Omit<ParameterObject, 'in'> {
  enum?: SwaggerEnumType;
  // Allow passing custom OpenAPI extensions for parameters
  extensions?: Record<string, any>;
}

const defaultHeaderOptions: Partial<ApiHeaderOptions> = {
  name: ''
};

/**
 * @publicApi
 */
export function ApiHeader(
  options: ApiHeaderOptions
): MethodDecorator & ClassDecorator {
  // `schema` and `content` are mutually exclusive per the OpenAPI spec for a
  // single parameter object, so only provide a default string schema when the
  // caller has not opted in to `content`.
  const paramSchema = options.content
    ? undefined
    : {
        type: 'string',
        ...(options.example !== undefined ? { example: options.example } : {}),
        ...(options.schema || {})
      };

  const param = pickBy<ApiHeaderOptions & { in: ParameterLocation }>(
    {
      name: isNil(options.name) ? defaultHeaderOptions.name : options.name,
      in: 'header',
      description: options.description,
      required: options.required,
      deprecated: options.deprecated,
      allowEmptyValue: options.allowEmptyValue,
      style: options.style,
      explode: options.explode,
      allowReserved: options.allowReserved,
      content: options.content,
      examples: options.examples,
      schema: paramSchema
    },
    negate(isUndefined)
  );

  if (options.enum) {
    const enumValues = getEnumValues(options.enum);
    param.schema = {
      ...param.schema,
      enum: enumValues,
      type: getEnumType(enumValues, (options.schema as SchemaObject)?.type)
    };
  }

  // Merge custom OpenAPI extensions into parameter metadata.
  // Accept an `extensions` bag on the options similar to how `@ApiExtension` works
  // (and consistent with `@ApiParam` and `@ApiQuery`).
  const extensions = options.extensions;
  if (extensions && typeof extensions === 'object') {
    const cloned = clone(extensions);
    for (const [key, value] of Object.entries(cloned)) {
      // Ensure extension keys are prefixed with 'x-'
      const extKey = key.startsWith('x-') ? key : `x-${key}`;
      (param as Record<string, any>)[extKey] = value;
    }
  }

  return (
    target: object | Function,
    key?: string | symbol,
    descriptor?: TypedPropertyDescriptor<any>
  ): any => {
    if (descriptor) {
      return createParamDecorator(param, defaultHeaderOptions)(
        target,
        key,
        descriptor
      );
    }
    return createClassDecorator(DECORATORS.API_HEADERS, [param])(
      target as Function
    );
  };
}

export const ApiHeaders = (
  headers: ApiHeaderOptions[]
): MethodDecorator & ClassDecorator => {
  return (
    target: object | Function,
    key?: string | symbol,
    descriptor?: TypedPropertyDescriptor<any>
  ): any => {
    headers.forEach((options) => ApiHeader(options)(target, key, descriptor));
  };
};
