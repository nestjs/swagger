import { Body, Headers, Param, Query, Type } from '@nestjs/common';
import 'reflect-metadata';
import { z } from 'zod';
import { createSchema } from 'zod-openapi';
import { ApiBody } from '../../lib/decorators/api-body.decorator';
import { ApiHeader } from '../../lib/decorators/api-header.decorator';
import { ApiHideProperty } from '../../lib/decorators/api-hide-property.decorator';
import { ApiParam } from '../../lib/decorators/api-param.decorator';
import { ApiProperty } from '../../lib/decorators/api-property.decorator';
import { ApiQuery } from '../../lib/decorators/api-query.decorator';
import { exploreApiParametersMetadata } from '../../lib/explorers/api-parameters.explorer';
import { StandardSchemaConverter } from '../../lib/interfaces';
import { ModelPropertiesAccessor } from '../../lib/services/model-properties-accessor';
import { SchemaObjectFactory } from '../../lib/services/schema-object-factory';
import { SwaggerTypesMapper } from '../../lib/services/swagger-types-mapper';

const testStandardSchemaConverter: StandardSchemaConverter = (
  schema,
  { schemaType }
) => {
  if (!(schema instanceof z.ZodType)) {
    return undefined;
  }
  const converted = createSchema(schema, {
    io: schemaType,
    openapiVersion: '3.0.0'
  });
  return {
    schema: converted.schema as any,
    components: converted.components as any
  };
};

describe('exploreApiParametersMetadata', () => {
  let schemaObjectFactory: SchemaObjectFactory;

  beforeEach(() => {
    schemaObjectFactory = new SchemaObjectFactory(
      new ModelPropertiesAccessor(),
      new SwaggerTypesMapper(),
      testStandardSchemaConverter
    );
  });

  const explore = (instance: object, method: Function) =>
    exploreApiParametersMetadata(
      {},
      schemaObjectFactory,
      [],
      instance,
      Object.getPrototypeOf(instance) as Type<unknown>,
      method
    );

  describe('standard schema query params combined with @ApiQuery', () => {
    it('should merge @ApiQuery metadata into the standard schema parameter instead of duplicating it', () => {
      class ItemsController {
        @ApiQuery({
          name: 'limit',
          required: false,
          type: Number,
          description: 'Max results'
        })
        list(
          @Query({
            schema: z.strictObject({
              limit: z.coerce.number().int().min(1).max(100).optional()
            })
          })
          query: unknown
        ) {
          return query;
        }
      }

      const instance = new ItemsController();
      const result = explore(instance, instance.list);
      const limitParams = result!.parameters.filter(
        (param: any) => param.name === 'limit'
      );

      expect(limitParams).toHaveLength(1);
      expect(limitParams[0]).toEqual(
        expect.objectContaining({
          name: 'limit',
          in: 'query',
          required: false,
          description: 'Max results',
          schema: { type: 'integer', minimum: 1, maximum: 100 }
        })
      );
    });

    it('should keep standard schema query params that have no matching @ApiQuery', () => {
      class SearchController {
        @ApiQuery({
          name: 'term',
          required: true,
          type: String,
          description: 'Search term'
        })
        search(
          @Query({
            schema: z.strictObject({
              term: z.string(),
              page: z.coerce.number().int().optional()
            })
          })
          query: unknown
        ) {
          return query;
        }
      }

      const instance = new SearchController();
      const result = explore(instance, instance.search);
      const names = result!.parameters.map((param: any) => param.name).sort();

      expect(names).toEqual(['page', 'term']);
      expect(
        result!.parameters.find((param: any) => param.name === 'term')
      ).toEqual(
        expect.objectContaining({
          required: true,
          description: 'Search term',
          schema: { type: 'string' }
        })
      );
    });

    it("should let @ApiQuery's required default override the schema-derived required flag", () => {
      // `@ApiQuery` defaults `required` to true, and the explicit metadata wins
      // the merge, so an optional schema field decorated without an explicit
      // `required` comes out required. Class DTOs behave the same way.
      class RequiredController {
        @ApiQuery({ name: 'decorated', description: 'Decorated field' })
        list(
          @Query({
            schema: z.strictObject({
              decorated: z.string().optional(),
              untouched: z.string().optional()
            })
          })
          query: unknown
        ) {
          return query;
        }
      }

      const instance = new RequiredController();
      const result = explore(instance, instance.list);

      expect(
        result!.parameters.find((param: any) => param.name === 'decorated')
      ).toEqual(
        expect.objectContaining({
          required: true,
          description: 'Decorated field'
        })
      );
      // Untouched by @ApiQuery, so the schema still decides.
      expect(
        result!.parameters.find((param: any) => param.name === 'untouched')
      ).toEqual(expect.objectContaining({ required: false }));
    });

    it('should keep a schema-derived required flag when @ApiQuery sets it explicitly', () => {
      class ExplicitController {
        @ApiQuery({ name: 'optional', required: false })
        list(
          @Query({ schema: z.strictObject({ optional: z.string() }) })
          query: unknown
        ) {
          return query;
        }
      }

      const instance = new ExplicitController();
      const result = explore(instance, instance.list);

      expect(result!.parameters).toHaveLength(1);
      expect(result!.parameters[0]).toEqual(
        expect.objectContaining({ name: 'optional', required: false })
      );
    });
  });

  describe('multiple standard schema params on one handler', () => {
    it('should expand two @Query({ schema }) params instead of collapsing them', () => {
      // Before the params are expanded they are both unnamed, so
      // `hasSameParameterIdentity` matched them on `undefined === undefined`
      // and only one survived.
      class MultiQueryController {
        @ApiQuery({ name: 'page', required: false })
        list(
          @Query({ schema: z.strictObject({ page: z.coerce.number().int() }) })
          pagination: unknown,
          @Query({ schema: z.strictObject({ sort: z.string() }) })
          sorting: unknown
        ) {
          return [pagination, sorting];
        }
      }

      const instance = new MultiQueryController();
      const result = explore(instance, instance.list);
      const names = result!.parameters.map((param: any) => param.name).sort();

      expect(names).toEqual(['page', 'sort']);
      expect(
        result!.parameters.find((param: any) => param.name === 'sort')
      ).toEqual(
        expect.objectContaining({ in: 'query', schema: { type: 'string' } })
      );
    });

    it('should leave standard schema body params untouched', () => {
      class BodyController {
        create(
          @Body({
            schema: z.strictObject({ title: z.string(), count: z.number() })
          })
          body: unknown
        ) {
          return body;
        }
      }

      const instance = new BodyController();
      const result = explore(instance, instance.create);
      const bodyParams = (result?.parameters ?? []).filter(
        (param: any) => param.in === 'body'
      );

      expect(bodyParams).toHaveLength(1);
    });
  });
  describe('schema options set alongside a parameter schema', () => {
    it('should keep the @ApiParam example for a standard schema path param', () => {
      class ItemsController {
        @ApiParam({ name: 'id', example: 'abc-123', description: 'Item id' })
        findOne(@Param('id', { schema: z.string() }) id: string) {
          return id;
        }
      }

      const instance = new ItemsController();
      const result = explore(instance, instance.findOne);

      expect(result!.parameters).toEqual([
        {
          name: 'id',
          in: 'path',
          required: true,
          description: 'Item id',
          schema: { type: 'string', example: 'abc-123' }
        }
      ]);
    });

    it('should keep the @ApiQuery example for an expanded standard schema query param', () => {
      class ItemsController {
        @ApiQuery({ name: 'limit', example: 10 })
        list(
          @Query({ schema: z.strictObject({ limit: z.coerce.number() }) })
          query: unknown
        ) {
          return query;
        }
      }

      const instance = new ItemsController();
      const result = explore(instance, instance.list);

      expect(result!.parameters).toEqual([
        expect.objectContaining({
          name: 'limit',
          in: 'query',
          schema: { type: 'number', example: 10 }
        })
      ]);
    });

    it('should keep the example when @ApiParam defines an explicit schema', () => {
      class ItemsController {
        @ApiParam({
          name: 'id',
          example: 'abc-123',
          default: 'abc',
          schema: { type: 'string' }
        })
        findOne(@Param('id') id: string) {
          return id;
        }
      }

      const instance = new ItemsController();
      const result = explore(instance, instance.findOne);

      expect(result!.parameters[0].schema).toEqual({
        type: 'string',
        example: 'abc-123',
        default: 'abc'
      });
    });

    it('should let options already present in the schema take precedence', () => {
      class ItemsController {
        @ApiParam({ name: 'id', example: 'from-decorator' })
        findOne(
          @Param('id', { schema: z.string().meta({ example: 'from-schema' }) })
          id: string
        ) {
          return id;
        }
      }

      const instance = new ItemsController();
      const result = explore(instance, instance.findOne);

      expect(result!.parameters[0].schema).toEqual({
        type: 'string',
        example: 'from-schema'
      });
    });

    it('should wrap a $ref schema in allOf when adding schema options', () => {
      class ItemsController {
        @ApiParam({
          name: 'id',
          example: 'abc-123',
          schema: { $ref: '#/components/schemas/ItemId' }
        })
        findOne(@Param('id') id: string) {
          return id;
        }
      }

      const instance = new ItemsController();
      const result = explore(instance, instance.findOne);

      expect(result!.parameters[0].schema).toEqual({
        example: 'abc-123',
        allOf: [{ $ref: '#/components/schemas/ItemId' }]
      });
    });
  });

  describe('model $ref with sibling keys', () => {
    class FilterDto {
      @ApiProperty()
      code: string;
    }

    it('should wrap the $ref when the schema adds keywords next to it', () => {
      class ItemsController {
        @ApiQuery({
          name: 'filter',
          type: FilterDto,
          schema: { allOf: [{ minProperties: 1 }] }
        })
        list() {}
      }

      const instance = new ItemsController();
      const [parameter] = explore(instance, instance.list)!.parameters;

      expect(parameter.schema).toEqual({
        allOf: [
          { minProperties: 1 },
          { $ref: '#/components/schemas/FilterDto' }
        ]
      });
    });

    it('should wrap the items $ref of an array param', () => {
      class ItemsController {
        @ApiQuery({
          name: 'filters',
          type: [FilterDto],
          schema: { allOf: [{ required: ['code'] }] }
        })
        list() {}
      }

      const instance = new ItemsController();
      const [parameter] = explore(instance, instance.list)!.parameters;

      expect(parameter.schema).toEqual({
        type: 'array',
        items: {
          allOf: [
            { required: ['code'] },
            { $ref: '#/components/schemas/FilterDto' }
          ]
        }
      });
    });

    it('should keep a bare $ref unwrapped', () => {
      class ItemsController {
        @ApiQuery({ name: 'filter', type: FilterDto })
        list() {}
      }

      const instance = new ItemsController();
      const [parameter] = explore(instance, instance.list)!.parameters;

      expect(parameter.schema).toEqual({
        $ref: '#/components/schemas/FilterDto'
      });
    });

    it('should add type object when wrapping a nullable model param', () => {
      class ItemsController {
        @ApiQuery({ name: 'filter', type: FilterDto, nullable: true })
        list() {}
      }

      const instance = new ItemsController();
      const [parameter] = explore(instance, instance.list)!.parameters;

      expect(parameter.schema).toEqual({
        nullable: true,
        type: 'object',
        allOf: [{ $ref: '#/components/schemas/FilterDto' }]
      });
    });
  });

  describe('@ApiQuery with a DTO type and no name', () => {
    enum Color {
      Red = 'red',
      Blue = 'blue'
    }

    it('should keep a scalar enum in the schema', () => {
      class ColorQueryDto {
        @ApiProperty({ enum: Color })
        color: Color;

        @ApiProperty({ enum: Color, isArray: true })
        colors: Color[];
      }
      class ItemsController {
        @ApiQuery({ type: ColorQueryDto })
        list() {}
      }

      const instance = new ItemsController();
      const parameters = explore(instance, instance.list)!.parameters;

      expect(parameters.find((p) => p.name === 'color').schema).toEqual({
        type: 'string',
        enum: ['red', 'blue']
      });
      expect(parameters.find((p) => p.name === 'colors').schema).toEqual({
        type: 'array',
        items: { type: 'string', enum: ['red', 'blue'] }
      });
    });

    it('should move the required fields of an inline object type into its schema', () => {
      class RawQueryDto {
        raw: unknown;

        static _OPENAPI_METADATA_FACTORY() {
          return {
            raw: {
              required: true,
              type: () => ({ foo: { required: true, type: () => String } })
            }
          };
        }
      }
      class ItemsController {
        @ApiQuery({ type: RawQueryDto })
        list() {}
      }

      const instance = new ItemsController();
      const [parameter] = explore(instance, instance.list)!.parameters;

      expect(parameter.required).toBe(true);
      expect(parameter.schema).toEqual({
        type: 'object',
        properties: { foo: { type: 'string' } },
        required: ['foo']
      });
    });
  });

  describe('headers inferred by the CLI plugin', () => {
    it('should apply the header options of the readonly metadata', () => {
      class ItemsController {
        list(
          @Headers('x-page') page?: number,
          @Headers('x-tenant') tenant?: string,
          @Headers('x-region') region?: string
        ) {
          return [page, tenant, region];
        }

        static _OPENAPI_METADATA_FACTORY() {
          return {
            list: {
              parameters: [
                {
                  in: 'header',
                  name: 'x-page',
                  required: false,
                  schema: { type: 'number' }
                },
                { in: 'header', name: 'x-tenant', required: false }
              ]
            }
          };
        }
      }
      // The handler documents this header itself, in another letter case
      ApiHeader({ name: 'X-Tenant', description: 'Tenant', required: true })(
        ItemsController.prototype,
        'list',
        Object.getOwnPropertyDescriptor(ItemsController.prototype, 'list')!
      );

      const instance = new ItemsController();
      const parameters = explore(instance, instance.list)!.parameters;

      expect(parameters).toHaveLength(3);
      expect(parameters).toEqual(
        expect.arrayContaining([
          {
            name: 'x-page',
            in: 'header',
            required: false,
            schema: { type: 'number' }
          },
          {
            name: 'X-Tenant',
            in: 'header',
            description: 'Tenant',
            required: true,
            schema: { type: 'string' }
          },
          {
            name: 'x-region',
            in: 'header',
            required: true,
            schema: { type: 'string' }
          }
        ])
      );
    });
  });

  describe('schema keys left undefined', () => {
    it('should let the parameter value through when the schema key is undefined', () => {
      class ItemsController {
        @ApiQuery({
          name: 'q',
          example: 'abc',
          schema: { type: 'string', example: undefined }
        })
        list() {}
      }

      const instance = new ItemsController();
      const [parameter] = explore(instance, instance.list)!.parameters;

      expect(parameter.schema).toEqual({ type: 'string', example: 'abc' });
    });
  });

  describe('parameter-level allOf', () => {
    it('should move allOf into the schema of a primitive query param', () => {
      class ItemsController {
        @ApiQuery({ name: 'q', type: String, allOf: [{ minLength: 3 }] })
        list() {}
      }

      const instance = new ItemsController();
      const [parameter] = explore(instance, instance.list)!.parameters;

      expect(parameter).not.toHaveProperty('allOf');
      expect(parameter.schema).toEqual({
        type: 'string',
        allOf: [{ minLength: 3 }]
      });
    });

    it('should keep allOf on the array schema of a primitive array query param', () => {
      class ItemsController {
        @ApiQuery({
          name: 'tags',
          type: String,
          isArray: true,
          allOf: [{ minItems: 1 }]
        })
        list() {}
      }

      const instance = new ItemsController();
      const [parameter] = explore(instance, instance.list)!.parameters;

      expect(parameter).not.toHaveProperty('allOf');
      expect(parameter.schema).toEqual({
        type: 'array',
        items: { type: 'string' },
        allOf: [{ minItems: 1 }]
      });
    });

    it('should append allOf to the allOf of an explicit schema', () => {
      class ItemsController {
        @ApiQuery({
          name: 'q',
          schema: { type: 'string', allOf: [{ maxLength: 10 }] },
          allOf: [{ minLength: 3 }]
        })
        list() {}
      }

      const instance = new ItemsController();
      const [parameter] = explore(instance, instance.list)!.parameters;

      expect(parameter).not.toHaveProperty('allOf');
      expect(parameter.schema).toEqual({
        type: 'string',
        allOf: [{ maxLength: 10 }, { minLength: 3 }]
      });
    });

    it('should wrap an explicit $ref schema when only allOf is added', () => {
      class ItemsController {
        @ApiQuery({
          name: 'filter',
          schema: { $ref: '#/components/schemas/Filter' },
          allOf: [{ minProperties: 1 }]
        })
        list() {}
      }

      const instance = new ItemsController();
      const [parameter] = explore(instance, instance.list)!.parameters;

      expect(parameter).not.toHaveProperty('allOf');
      expect(parameter.schema).toEqual({
        allOf: [{ minProperties: 1 }, { $ref: '#/components/schemas/Filter' }]
      });
    });
  });

  describe('when the path parameters come from a model', () => {
    it('should document the optional properties of a path model as required', () => {
      class ArticleParamsDto {
        @ApiProperty()
        id: string;

        @ApiProperty({ required: false })
        slug?: string;
      }

      class ArticlesController {
        byParam(@Param() params: ArticleParamsDto) {}
        byQuery(@Query() query: ArticleParamsDto) {}
        byHeaders(@Headers() headers: ArticleParamsDto) {}

        @ApiParam({ name: 'slug', required: false })
        byExplicitParam(@Param() params: ArticleParamsDto) {}
      }

      const instance = new ArticlesController();
      const requiredFlags = (method: (...args: any[]) => unknown) =>
        explore(instance, method)!.parameters.map((parameter) => [
          parameter.in,
          parameter.name,
          parameter.required
        ]);

      // OpenAPI: "If the parameter location is "path", this property is
      // REQUIRED and its value MUST be true"
      expect(requiredFlags(instance.byParam)).toEqual([
        ['path', 'id', true],
        ['path', 'slug', true]
      ]);
      expect(requiredFlags(instance.byQuery)).toEqual([
        ['query', 'id', true],
        ['query', 'slug', false]
      ]);
      expect(requiredFlags(instance.byHeaders)).toEqual([
        ['header', 'id', true],
        ['header', 'slug', false]
      ]);
      // An explicit @ApiParam() is left as it is
      expect(requiredFlags(instance.byExplicitParam)).toEqual([
        ['path', 'id', true],
        ['path', 'slug', false]
      ]);
    });

    it('should document the optional properties of a path standard schema as required', () => {
      class ArticlesController {
        byParam(
          @Param({
            schema: z.strictObject({
              id: z.string(),
              slug: z.string().optional()
            })
          })
          params: unknown
        ) {}

        byQuery(
          @Query({
            schema: z.strictObject({
              id: z.string(),
              slug: z.string().optional()
            })
          })
          query: unknown
        ) {}
      }

      const instance = new ArticlesController();
      const requiredFlags = (method: (...args: any[]) => unknown) =>
        explore(instance, method)!.parameters.map((parameter) => [
          parameter.in,
          parameter.name,
          parameter.required
        ]);

      expect(requiredFlags(instance.byParam)).toEqual([
        ['path', 'id', true],
        ['path', 'slug', true]
      ]);
      expect(requiredFlags(instance.byQuery)).toEqual([
        ['query', 'id', true],
        ['query', 'slug', false]
      ]);
    });
  });

  describe('when a model property default holds a model with hidden properties', () => {
    class SearchOptionsDto {
      @ApiProperty()
      fuzzy: boolean;

      @ApiHideProperty()
      boostKey: string;
    }

    const defaultOptions = { fuzzy: true, boostKey: 'internal' };

    class SearchDto {
      @ApiProperty({ required: false, default: defaultOptions })
      options: SearchOptionsDto;

      @ApiProperty({
        required: false,
        type: () => [SearchOptionsDto],
        default: [defaultOptions]
      })
      optionsList: SearchOptionsDto[];
    }

    it('should omit hidden keys from the default of a query, path or header model property', () => {
      class SearchController {
        byQuery(@Query() search: SearchDto) {}
        byParam(@Param() search: SearchDto) {}
        byHeaders(@Headers() search: SearchDto) {}
      }

      const instance = new SearchController();
      for (const method of [
        instance.byQuery,
        instance.byParam,
        instance.byHeaders
      ]) {
        const parameters = explore(instance, method)!.parameters;

        expect(parameters.map((parameter) => parameter.name)).toEqual([
          'options',
          'optionsList'
        ]);
        expect(parameters[0].schema.default).toEqual({ fuzzy: true });
        expect(parameters[1].schema.default).toEqual([{ fuzzy: true }]);
      }
      expect(defaultOptions).toEqual({ fuzzy: true, boostKey: 'internal' });
    });

    it.each([{ type: String }, { type: 'string' }, { type: () => String }])(
      'should omit hidden keys from the default when @ApiQuery sets $type as the type',
      (options) => {
        class SearchController {
          @ApiQuery({ name: 'options', required: false, ...options })
          @ApiQuery({ name: 'optionsList', required: false, ...options })
          search(@Query() search: SearchDto) {}
        }

        const instance = new SearchController();
        const parameters = explore(instance, instance.search)!.parameters;

        expect(parameters[0].schema.default).toEqual({ fuzzy: true });
        expect(parameters[1].schema.default).toEqual([{ fuzzy: true }]);
      }
    );

    it('should omit hidden keys from a default declared with @ApiQuery and a model type', () => {
      class SearchController {
        @ApiQuery({
          name: 'other',
          type: SearchOptionsDto,
          default: defaultOptions
        })
        search() {}
      }

      const instance = new SearchController();
      const [parameter] = explore(instance, instance.search)!.parameters;

      expect(parameter.schema.default).toEqual({ fuzzy: true });
    });

    it('should let the default of @ApiQuery replace the one of the property', () => {
      class SearchController {
        @ApiQuery({ name: 'options', type: String, default: '{}' })
        search(@Query() search: SearchDto) {}
      }

      const instance = new SearchController();
      const [parameter] = explore(instance, instance.search)!.parameters;

      expect(parameter.schema.default).toEqual('{}');
    });
  });

  describe('when a lazy type is declared next to "isArray: true"', () => {
    class TagDto {
      @ApiProperty()
      name: string;
    }

    class SearchDto {
      @ApiProperty({ type: () => String, isArray: true })
      ids: string[];

      @ApiProperty({ type: () => TagDto, isArray: true })
      tags: TagDto[];

      @ApiProperty({ type: () => [String] })
      names: string[];

      @ApiProperty({ type: () => TagDto })
      tag: TagDto;
    }

    const arrayOfStrings = { type: 'array', items: { type: 'string' } };
    const arrayOfTags = {
      type: 'array',
      items: { $ref: '#/components/schemas/TagDto' }
    };

    it('should document the properties of a query, path or header model as arrays', () => {
      class SearchController {
        byQuery(@Query() search: SearchDto) {}
        byParam(@Param() search: SearchDto) {}
        byHeaders(@Headers() search: SearchDto) {}
      }

      const instance = new SearchController();
      const schemas = (method: (...args: any[]) => unknown) =>
        Object.fromEntries(
          explore(instance, method)!.parameters.map((parameter) => [
            parameter.name,
            parameter.schema
          ])
        );
      const expected = {
        ids: arrayOfStrings,
        tags: arrayOfTags,
        names: arrayOfStrings,
        tag: { $ref: '#/components/schemas/TagDto' }
      };

      expect(schemas(instance.byQuery)).toEqual(expected);
      expect(schemas(instance.byParam)).toEqual(expected);
      expect(schemas(instance.byHeaders)).toEqual(expected);
    });

    it('should document the same schema as the model does in a body', () => {
      class SearchController {
        search(@Query() search: SearchDto) {}
      }

      const instance = new SearchController();
      const schemas = {};
      schemaObjectFactory.exploreModelSchema(SearchDto, schemas);

      for (const parameter of explore(instance, instance.search)!.parameters) {
        expect(parameter.schema).toEqual(
          schemas['SearchDto'].properties[parameter.name]
        );
      }
    });

    it('should document an array for @ApiQuery and @ApiBody', () => {
      class SearchController {
        @ApiQuery({ name: 'ids', type: () => String, isArray: true })
        @ApiQuery({ name: 'tags', type: () => TagDto, isArray: true })
        byQuery() {}

        @ApiBody({ type: () => TagDto, isArray: true })
        byBody() {}
      }

      const instance = new SearchController();
      const [tags, ids] = explore(instance, instance.byQuery)!.parameters;
      const [body] = explore(instance, instance.byBody)!.parameters;

      expect(ids.schema).toEqual(arrayOfStrings);
      expect(tags.schema).toEqual(arrayOfTags);
      expect(body.schema).toEqual(arrayOfTags);
    });
  });

  describe('when @ApiBody() is declared without a type', () => {
    class CreateTagDto {
      @ApiProperty()
      name: string;
    }

    it('should keep the type of the @Body() parameter', () => {
      class TagsController {
        @ApiBody({ description: 'The tag to create' })
        create(@Body() _dto: CreateTagDto) {}

        @ApiBody({ required: false })
        update(@Body() _dto: CreateTagDto) {}

        @ApiBody({ description: 'The tags to create', isArray: true })
        createMany(@Body() _dtos: CreateTagDto) {}
      }

      const instance = new TagsController();
      const [create] = explore(instance, instance.create)!.parameters;
      const [update] = explore(instance, instance.update)!.parameters;
      const [createMany] = explore(instance, instance.createMany)!.parameters;

      expect(create).toEqual({
        in: 'body',
        name: 'CreateTagDto',
        required: true,
        description: 'The tag to create',
        schema: { $ref: '#/components/schemas/CreateTagDto' }
      });
      expect(update.required).toBe(false);
      expect(update.schema).toEqual({
        $ref: '#/components/schemas/CreateTagDto'
      });
      expect(createMany.schema).toEqual({
        type: 'array',
        items: { $ref: '#/components/schemas/CreateTagDto' }
      });
    });

    it('should document a string when the type of the body is not known', () => {
      class TagsController {
        @ApiBody({ description: 'Raw content' })
        withoutParameter() {}

        @ApiBody({ description: 'Raw content' })
        withUnknownType(@Body() _content: unknown) {}
      }

      const instance = new TagsController();
      for (const method of [
        instance.withoutParameter,
        instance.withUnknownType
      ]) {
        const [body] = explore(instance, method)!.parameters;
        expect(body.description).toBe('Raw content');
        expect(body.schema).toEqual({ type: 'string' });
      }
    });

    it('should prefer a type, schema or enum of @ApiBody()', () => {
      class RawTagDto {
        @ApiProperty()
        raw: string;
      }
      class TagsController {
        @ApiBody({ type: RawTagDto })
        byType(@Body() _dto: CreateTagDto) {}

        @ApiBody({ type: String })
        byString(@Body() _dto: CreateTagDto) {}

        @ApiBody({ schema: { type: 'number' } })
        bySchema(@Body() _dto: CreateTagDto) {}

        @ApiBody({ enum: ['a', 'b'] })
        byEnum(@Body() _dto: CreateTagDto) {}
      }

      const instance = new TagsController();
      const schemaOf = (method: Function) =>
        explore(instance, method)!.parameters[0].schema;

      expect(schemaOf(instance.byType)).toEqual({
        $ref: '#/components/schemas/RawTagDto'
      });
      expect(schemaOf(instance.byString)).toEqual({ type: 'string' });
      expect(schemaOf(instance.bySchema)).toEqual({ type: 'number' });
      expect(schemaOf(instance.byEnum)).toEqual({
        type: 'string',
        enum: ['a', 'b']
      });
    });
  });

  describe('when an array type is declared next to "isArray: true"', () => {
    class TagDto {
      @ApiProperty()
      name: string;
    }

    it('should document an array of the type', () => {
      class SearchController {
        @ApiQuery({ name: 'ids', type: [Number], isArray: true })
        @ApiParam({ name: 'names', type: [String], isArray: true })
        search() {}

        @ApiBody({ type: [TagDto], isArray: true })
        create() {}
      }

      const instance = new SearchController();
      const [names, ids] = explore(instance, instance.search)!.parameters;
      const [body] = explore(instance, instance.create)!.parameters;

      expect(names.schema).toEqual({
        type: 'array',
        items: { type: 'string' }
      });
      expect(ids.schema).toEqual({ type: 'array', items: { type: 'number' } });
      expect(body.schema).toEqual({
        type: 'array',
        items: { $ref: '#/components/schemas/TagDto' }
      });
    });
  });

  describe('when the handler argument is typed as an array', () => {
    enum Role {
      Admin = 'admin',
      User = 'user'
    }

    it('should keep the enum values of @ApiQuery', () => {
      class UsersController {
        @ApiQuery({ name: 'roles', enum: Role, isArray: true })
        find(@Query('roles') roles: Role[]) {}
      }

      const instance = new UsersController();
      const [parameter] = explore(instance, instance.find)!.parameters;

      expect(parameter).toEqual({
        name: 'roles',
        in: 'query',
        required: true,
        schema: {
          type: 'array',
          items: { type: 'string', enum: ['admin', 'user'] }
        }
      });
    });

    it('should keep the explicit schema of @ApiQuery', () => {
      const schema = {
        type: 'array',
        items: { type: 'integer' },
        maxItems: 10
      };
      class UsersController {
        @ApiQuery({ name: 'ids', schema })
        find(@Query('ids') ids: number[]) {}
      }

      const instance = new UsersController();
      const [parameter] = explore(instance, instance.find)!.parameters;

      expect(parameter.schema).toEqual(schema);
    });

    describe('and the decorator does not describe an array', () => {
      const arrayOfStrings = { type: 'array', items: { type: 'string' } };

      it('should document @ApiHeader as an array of strings', () => {
        class UsersController {
          @ApiHeader({ name: 'x-tags' })
          find(@Headers('x-tags') tags: string[]) {}
        }

        const instance = new UsersController();
        const [parameter] = explore(instance, instance.find)!.parameters;

        expect(parameter.schema).toEqual(arrayOfStrings);
      });

      it('should document @ApiQuery with a scalar enum as an array of strings', () => {
        class UsersController {
          @ApiQuery({ name: 'roles', enum: Role })
          find(@Query('roles') roles: Role[]) {}
        }

        const instance = new UsersController();
        const [parameter] = explore(instance, instance.find)!.parameters;

        expect(parameter.schema).toEqual(arrayOfStrings);
      });

      it('should document @ApiParam with a scalar enum as an array of strings', () => {
        class UsersController {
          @ApiParam({ name: 'ids', enum: Role })
          find(@Param('ids') ids: Role[]) {}
        }

        const instance = new UsersController();
        const [parameter] = explore(instance, instance.find)!.parameters;

        expect(parameter.schema).toEqual(arrayOfStrings);
      });
    });

    it('should document an array of strings without a schema', () => {
      class UsersController {
        find(@Query('names') names: string[]) {}
      }

      const instance = new UsersController();
      const [parameter] = explore(instance, instance.find)!.parameters;

      expect(parameter.schema).toEqual({
        type: 'array',
        items: { type: 'string' }
      });
    });
  });
});
