import isEmpty from 'es-toolkit/compat/isEmpty';
import isFunction from 'es-toolkit/compat/isFunction';
import omit from 'es-toolkit/compat/omit';
import pick from 'es-toolkit/compat/pick';
import { DECORATORS } from '../constants.js';
import {
  ApiPropertyOptions,
  ApiResponseMetadata,
  ApiResponseSchemaHost
} from '../decorators/index.js';
import { getTypeIsArrayTuple } from '../decorators/helpers.js';
import {
  LinksObject,
  ReferenceObject,
  SchemaObject
} from '../interfaces/open-api-spec.interface.js';
import { StandardSchemaConverter } from '../interfaces/swagger-document-options.interface.js';
import {
  getBuiltInTypeSchema,
  isScalarType
} from '../utils/built-in-type-schema.util.js';
import { MimetypeContentWrapper } from './mimetype-content-wrapper.js';
import { ModelPropertiesAccessor } from './model-properties-accessor.js';
import { ResponseObjectMapper } from './response-object-mapper.js';
import { SchemaObjectFactory } from './schema-object-factory.js';
import { StandardSchemaOpenApiConverter } from './standard-schema-openapi.converter.js';
import { SwaggerTypesMapper } from './swagger-types-mapper.js';

export type FactoriesNeededByResponseFactory = {
  linkName: (
    controllerKey: string,
    methodKey: string,
    fieldKey: string
  ) => string;
  operationId: (
    controllerKey: string,
    methodKey: string,
    version?: string
  ) => string;
  operationVersion?: (
    controller: Function,
    method: Function
  ) => string | undefined;
};

export class ResponseObjectFactory {
  private readonly mimetypeContentWrapper = new MimetypeContentWrapper();
  private readonly modelPropertiesAccessor = new ModelPropertiesAccessor();
  private readonly swaggerTypesMapper = new SwaggerTypesMapper();
  private readonly standardSchemaOpenApiConverter =
    new StandardSchemaOpenApiConverter(this.standardSchemaConverter);
  private readonly schemaObjectFactory = new SchemaObjectFactory(
    this.modelPropertiesAccessor,
    this.swaggerTypesMapper,
    this.standardSchemaConverter
  );
  private readonly responseObjectMapper = new ResponseObjectMapper();

  constructor(
    private readonly standardSchemaConverter?: StandardSchemaConverter
  ) {}

  create(
    response: ApiResponseMetadata,
    produces: string[],
    schemas: Record<string, SchemaObject>,
    factories: FactoriesNeededByResponseFactory
  ) {
    let { type, isArray } = response;
    const schemaOverride = this.getSchemaOverride(response, schemas);
    response = omit(response, ['isArray', 'standardSchema']);

    if (schemaOverride) {
      return this.responseObjectMapper.wrapSchemaWithContent(
        {
          ...omit(response, ['type']),
          schema: isArray
            ? { type: 'array', items: schemaOverride }
            : schemaOverride
        } as ApiResponseSchemaHost & ApiResponseMetadata,
        produces,
        schemas
      );
    }

    if (!type) {
      return this.responseObjectMapper.wrapSchemaWithContent(
        response as ApiResponseSchemaHost,
        produces,
        schemas
      );
    }

    if (this.schemaObjectFactory.isLazyTypeFunc(type as Function)) {
      [type, isArray] = getTypeIsArrayTuple((type as Function)(), isArray);
    }
    if (isScalarType(type)) {
      const itemSchema = getBuiltInTypeSchema(type as Function | string);

      const exampleKeys = ['example', 'examples'];
      const baseSchema: SchemaObject = isArray
        ? { type: 'array', items: itemSchema }
        : itemSchema;
      // Mirror the nullable handling in ResponseObjectMapper so the
      // "nullable" flag does not leak into the response object root. 3.1
      // documents get it rewritten into a union by convertNullableToOas31.
      const schema: SchemaObject = response.nullable
        ? { ...baseSchema, nullable: true }
        : baseSchema;
      const content = this.mimetypeContentWrapper.wrap(produces, {
        schema,
        ...pick(response, exampleKeys)
      });
      return {
        ...omit(response, [...exampleKeys, 'nullable']),
        ...content
      };
    }
    const name = this.schemaObjectFactory.exploreModelSchema(
      type as Function,
      schemas
    );
    if (isFunction(type) && type.prototype) {
      const { prototype } = type;
      const links: LinksObject = {};

      const properties =
        this.modelPropertiesAccessor.getModelProperties(prototype);

      const generateLink = (
        controllerPrototype: { constructor: Function },
        method: Function,
        parameter: string,
        field: string,
        serializedName?: string
      ) => {
        if (!factories) {
          return;
        }
        const linkName = factories.linkName(
          controllerPrototype.constructor.name,
          method.name,
          field
        );

        // The linked operation keeps the ID given with `@ApiOperation`, if any
        const { operationId } =
          Reflect.getMetadata(DECORATORS.API_OPERATION, method) ?? {};
        const pointer = serializedName
          ? serializedName.replace(/~/g, '~0').replace(/\//g, '~1')
          : field;

        links[linkName] = {
          operationId:
            operationId ??
            factories.operationId(
              controllerPrototype.constructor.name,
              method.name,
              factories.operationVersion?.(
                controllerPrototype.constructor,
                method
              )
            ),
          parameters: {
            [parameter]: `$response.body#/${pointer}`
          }
        };
      };

      // links defined by @ApiProperty({link: () => type}) and @ApiDefaultGetter
      for (const key of properties) {
        const metadata: ApiPropertyOptions =
          Reflect.getMetadata(
            DECORATORS.API_MODEL_PROPERTIES,
            prototype,
            key
          ) ?? {};

        if (!metadata.link) {
          continue;
        }

        const linkedType = metadata.link();

        const linkedGetterInfo = Reflect.getMetadata(
          DECORATORS.API_DEFAULT_GETTER,
          linkedType.prototype
        );

        if (!linkedGetterInfo) {
          continue;
        }

        const {
          getter,
          parameter,
          prototype: controllerPrototype
        } = linkedGetterInfo;

        generateLink(
          controllerPrototype,
          getter,
          parameter,
          key,
          metadata.name || key
        );
      }

      // links defind by @ApiLink
      const customLinks = Reflect.getMetadata(DECORATORS.API_LINK, prototype);

      for (const customLink of customLinks ?? []) {
        const {
          method,
          parameter,
          field,
          prototype: controllerPrototype
        } = customLink;

        // The links are inherited from the parent classes, whereas the field
        // may be hidden with @ApiHideProperty in the type of this response
        if (this.modelPropertiesAccessor.isHiddenField(prototype, field)) {
          continue;
        }

        // Explicit nested paths are already JSON Pointer paths.
        const metadata = field.includes('/')
          ? undefined
          : (Reflect.getMetadata(
              DECORATORS.API_MODEL_PROPERTIES,
              prototype,
              field
            ) as ApiPropertyOptions | undefined);
        generateLink(
          controllerPrototype,
          method,
          parameter,
          field,
          metadata?.name
        );
      }

      if (!isEmpty(links)) {
        // merge links into the response links provided by the user - the provided links
        // prevail against the new ones in case of conflict
        response.links = Object.assign(links, response.links);
      }
    }
    if (isArray) {
      return this.responseObjectMapper.toArrayRefObject(
        response,
        name,
        produces
      );
    }
    return this.responseObjectMapper.toRefObject(response, name, produces);
  }

  private getSchemaOverride(
    response: ApiResponseMetadata,
    schemas: Record<string, SchemaObject>
  ): SchemaObject | ReferenceObject | undefined {
    return this.standardSchemaOpenApiConverter.convertInto(
      response.standardSchema,
      schemas,
      'output'
    );
  }
}
