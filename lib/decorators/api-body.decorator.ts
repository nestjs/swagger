import { Type } from '@nestjs/common';
import omit from 'es-toolkit/compat/omit';
import {
  EncodingObject,
  ExamplesObject,
  ReferenceObject,
  RequestBodyObject,
  SchemaObject
} from '../interfaces/open-api-spec.interface.js';
import { SwaggerEnumType } from '../types/swagger-enum.type.js';
import {
  addEnumArraySchema,
  addEnumSchema,
  isEnumDefined
} from '../utils/enum.utils.js';
import { createParamDecorator, getTypeIsArrayTuple } from './helpers.js';

type RequestBodyOptions = Omit<RequestBodyObject, 'content'>;

interface ApiBodyMetadata extends RequestBodyOptions {
  type?: Type<unknown> | Function | [Function] | string;
  isArray?: boolean;
  enum?: SwaggerEnumType;
  encoding?: EncodingObject;
}

interface ApiBodySchemaHost extends RequestBodyOptions {
  schema: SchemaObject | ReferenceObject;
  examples?: ExamplesObject;
  encoding?: EncodingObject;
}

export type ApiBodyOptions = ApiBodyMetadata | ApiBodySchemaHost;

const defaultBodyMetadata: ApiBodyMetadata = {
  required: true
};

/**
 * @publicApi
 */
export function ApiBody(options: ApiBodyOptions): MethodDecorator {
  const [type, isArray] = getTypeIsArrayTuple(
    (options as ApiBodyMetadata).type,
    (options as ApiBodyMetadata).isArray
  );
  const param: ApiBodyMetadata & Record<string, any> = {
    in: 'body',
    ...omit(options, 'enum'),
    type,
    isArray
  };

  if (isArray && isEnumDefined(options)) {
    addEnumArraySchema(param, options);
  } else if (isEnumDefined(options)) {
    addEnumSchema(param, options);
  }
  // Without a schema of its own, the body keeps the type of the `@Body()`
  // parameter, see `exploreApiParametersMetadata()`
  return createParamDecorator(
    param,
    param.schema
      ? { ...defaultBodyMetadata, type: String }
      : defaultBodyMetadata
  );
}
