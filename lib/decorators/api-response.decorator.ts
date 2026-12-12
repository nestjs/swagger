import { HttpStatus, Type } from '@nestjs/common';
import omit from 'es-toolkit/compat/omit';
import { DECORATORS } from '../constants.js';
import {
  ReferenceObject,
  ResponseObject,
  SchemaObject
} from '../interfaces/open-api-spec.interface.js';
import { StandardSchemaObject } from '../interfaces/swagger-document-options.interface.js';
import { getTypeIsArrayTuple } from './helpers.js';

type ApiResponseExampleValue = any;

export interface ApiResponseExamples {
  summary: string;
  value: ApiResponseExampleValue;
}

export interface ApiResponseCommonMetadata extends Omit<
  ResponseObject,
  'description'
> {
  status?: number | 'default' | '1XX' | '2XX' | '3XX' | '4XX' | '5XX';
  type?: Type<unknown> | Function | [Function] | string;
  standardSchema?: StandardSchemaObject;
  isArray?: boolean;
  description?: string;
  nullable?: boolean;
}

export type ApiResponseMetadata =
  | (ApiResponseCommonMetadata & { example?: ApiResponseExampleValue })
  | (ApiResponseCommonMetadata & {
      examples?: { [key: string]: ApiResponseExamples };
    });

export interface ApiResponseSchemaHost extends Omit<
  ResponseObject,
  'description'
> {
  schema: SchemaObject & Partial<ReferenceObject>;
  status?: number | 'default' | '1XX' | '2XX' | '3XX' | '4XX' | '5XX';
  description?: string;
}

export type ApiResponseOptions = ApiResponseMetadata | ApiResponseSchemaHost;

export type ApiResponseNoStatusOptions =
  | (Omit<ApiResponseCommonMetadata, 'status'> & {
      example?: ApiResponseExampleValue;
    })
  | (Omit<ApiResponseCommonMetadata, 'status'> & {
      examples?: { [key: string]: ApiResponseExamples };
    })
  | Omit<ApiResponseSchemaHost, 'status'>;

/**
 * @publicApi
 */
export function ApiResponse(
  options: ApiResponseOptions,
  { overrideExisting } = { overrideExisting: true }
): MethodDecorator & ClassDecorator {
  const apiResponseMetadata = options as ApiResponseMetadata;

  const [type, isArray] = getTypeIsArrayTuple(
    apiResponseMetadata.type,
    apiResponseMetadata.isArray
  );

  apiResponseMetadata.type = type;
  apiResponseMetadata.isArray = isArray;
  options.description = options.description ? options.description : '';

  const statusKey = options.status || 'default';
  const incomingEntry = omit(options, 'status');
  return (
    target: object,
    key?: string | symbol,
    descriptor?: TypedPropertyDescriptor<any>
  ): any => {
    if (descriptor) {
      const responses = Reflect.getMetadata(
        DECORATORS.API_RESPONSE,
        descriptor.value
      );

      if (responses && !overrideExisting) {
        return descriptor;
      }
      Reflect.defineMetadata(
        DECORATORS.API_RESPONSE,
        {
          ...responses,
          [statusKey]: mergeResponseEntry(responses?.[statusKey], incomingEntry)
        },
        descriptor.value
      );
      return descriptor;
    }
    const responses = Reflect.getMetadata(DECORATORS.API_RESPONSE, target);
    if (responses && !overrideExisting) {
      return descriptor;
    }
    const existing = responses?.[statusKey];
    // getMetadata also returns the base's entry, which a subclass replaces
    const inherited = Reflect.getMetadata(
      DECORATORS.API_RESPONSE,
      Object.getPrototypeOf(target)
    )?.[statusKey];
    Reflect.defineMetadata(
      DECORATORS.API_RESPONSE,
      {
        ...responses,
        [statusKey]: mergeResponseEntry(
          existing === inherited ? undefined : existing,
          incomingEntry
        )
      },
      target
    );
    return target;
  };
}

function mergeResponseEntry(
  existing: Record<string, any> | undefined,
  incoming: Record<string, any>
): Record<string, any> {
  if (!existing) {
    return incoming;
  }
  const existingDesc = existing.description || '';
  const incomingDesc = incoming.description || '';
  const mergedDescription =
    existingDesc && incomingDesc
      ? `${existingDesc}\n\n${incomingDesc}`
      : existingDesc || incomingDesc;

  const mergedExamples =
    existing.examples && incoming.examples
      ? { ...existing.examples, ...incoming.examples }
      : (incoming.examples ?? existing.examples);

  return {
    ...existing,
    ...incoming,
    description: mergedDescription,
    ...(mergedExamples !== undefined ? { examples: mergedExamples } : {})
  };
}

interface HttpStatusInfo {
  code: number;
  functionName: string;
}

const decorators: {
  [key: string]: (
    options?: ApiResponseNoStatusOptions
  ) => MethodDecorator & ClassDecorator;
} = {};

const statusList: HttpStatusInfo[] = Object.keys(HttpStatus)
  .filter((key) => !isNaN(Number(HttpStatus[key])))
  .map((key) => {
    const functionName = key
      .split('_')
      .map(
        (strToken) =>
          `${strToken[0].toUpperCase()}${strToken.slice(1).toLowerCase()}`
      )
      .join('');
    return {
      code: Number(HttpStatus[key]),
      functionName: `Api${functionName}Response`
    };
  });

statusList.forEach(({ code, functionName }) => {
  decorators[functionName] = function (
    options: ApiResponseNoStatusOptions = {}
  ) {
    return ApiResponse({
      ...options,
      status: code
    });
  };
});

export const {
  ApiContinueResponse,
  ApiSwitchingProtocolsResponse,
  ApiProcessingResponse,
  ApiEarlyhintsResponse,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiAcceptedResponse,
  ApiNonAuthoritativeInformationResponse,
  ApiNoContentResponse,
  ApiResetContentResponse,
  ApiPartialContentResponse,
  ApiAmbiguousResponse,
  ApiMovedPermanentlyResponse,
  ApiFoundResponse,
  ApiSeeOtherResponse,
  ApiNotModifiedResponse,
  ApiTemporaryRedirectResponse,
  ApiPermanentRedirectResponse,
  ApiBadRequestResponse,
  ApiUnauthorizedResponse,
  ApiPaymentRequiredResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiMethodNotAllowedResponse,
  ApiNotAcceptableResponse,
  ApiProxyAuthenticationRequiredResponse,
  ApiRequestTimeoutResponse,
  ApiConflictResponse,
  ApiGoneResponse,
  ApiLengthRequiredResponse,
  ApiPreconditionFailedResponse,
  ApiPayloadTooLargeResponse,
  ApiUriTooLongResponse,
  ApiUnsupportedMediaTypeResponse,
  ApiRequestedRangeNotSatisfiableResponse,
  ApiExpectationFailedResponse,
  ApiIAmATeapotResponse,
  ApiMisdirectedResponse,
  ApiUnprocessableEntityResponse,
  ApiFailedDependencyResponse,
  ApiPreconditionRequiredResponse,
  ApiTooManyRequestsResponse,
  ApiInternalServerErrorResponse,
  ApiNotImplementedResponse,
  ApiBadGatewayResponse,
  ApiServiceUnavailableResponse,
  ApiGatewayTimeoutResponse,
  ApiHttpVersionNotSupportedResponse
} = decorators;

export const ApiDefaultResponse = (options: ApiResponseNoStatusOptions = {}) =>
  ApiResponse({
    ...options,
    status: 'default'
  });
