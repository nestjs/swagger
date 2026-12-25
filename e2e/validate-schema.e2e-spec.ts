import { Controller, Get, INestApplication, Query } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'fs';
import { OpenAPIV3 } from 'openapi-types';
import { join } from 'path';
import type { BaseIssue, BaseSchema } from 'valibot';
import {
  ApiPropertyOptional,
  DocumentBuilder,
  getSchemaPath,
  OpenAPIObject,
  SwaggerDocumentOptions,
  SwaggerModule
} from '../lib/index.js';
import {
  ParameterObject,
  ReferenceObject,
  ResponseObject,
  SchemaObject
} from '../lib/interfaces/open-api-spec.interface.js';
import { ApplicationModule } from './src/app.module.js';
import { Cat } from './src/cats/classes/cat.class.js';
import { TagDto } from './src/cats/dto/tag.dto.js';
import { ValidationErrorDto } from './src/common/dto/validation-error.dto.js';
import { ExpressController } from './src/express.controller.js';
import { createSchema } from 'zod-openapi';
import { toJsonSchema } from '@valibot/to-json-schema';
import type { ZodType } from 'zod';
import SwaggerParser = require('@apidevtools/swagger-parser');

function asResponseObject(
  response: ResponseObject | { $ref: string } | undefined
) {
  if (!response || '$ref' in response) {
    throw new Error('Expected an inlined response object');
  }
  return response;
}

describe('Validate OpenAPI schema', () => {
  let app: INestApplication;
  let options: Omit<OpenAPIObject, 'paths'>;
  let documentOptions: SwaggerDocumentOptions;

  beforeEach(async () => {
    app = await NestFactory.create(
      {
        module: class {},
        imports: [ApplicationModule],
        controllers: [ExpressController]
      },
      {
        logger: false
      }
    );
    app.setGlobalPrefix('api/');
    app.enableVersioning();

    options = new DocumentBuilder()
      .setTitle('Cats example')
      .setDescription('The cats API description')
      .setVersion('1.0')
      .setBasePath('api')
      .addTag('cats')
      .addBasicAuth()
      .addBearerAuth()
      .addOAuth2()
      .addApiKey()
      .addApiKey({ type: 'apiKey' }, 'key1')
      .addApiKey({ type: 'apiKey' }, 'key2')
      .addCookieAuth()
      .addSecurityRequirements('bearer')
      .addSecurityRequirements({ basic: [], cookie: [] })
      .addGlobalResponse({
        status: 500,
        description: 'Internal server error'
      })
      .addGlobalResponse({
        status: 400,
        description: 'Bad request',
        type: ValidationErrorDto
      })
      .addGlobalParameters({
        name: 'x-tenant-id',
        in: 'header',
        schema: { type: 'string' }
      })
      .addExtension('x-test', { test: 'test' })
      .addExtension('x-logo', { url: 'https://example.com/logo.png' }, 'info')
      .addServer(
        'http://localhost:3000',
        'Local server',
        {
          someVariable: {
            default: 'Variable default value here',
            description: 'A variable description here'
          }
        },
        {
          'x-google-endpoint': {
            allowCors: true
          },
          'x-another-field': 'another value'
        }
      )
      .build();

    documentOptions = {
      standardSchemaConverter: createTestStandardSchemaConverter()
    };
  });

  it('should produce a valid OpenAPI 3.0 schema', async () => {
    await SwaggerModule.loadPluginMetadata(async () => ({
      '@nestjs/swagger': {
        models: [
          [
            import('./src/cats/classes/cat.class'),
            {
              Cat: {
                tags: {
                  description: 'Tags of the cat',
                  example: ['tag1', 'tag2'],
                  required: false
                },
                siblings: {
                  required: false,
                  type: () => ({
                    ids: { required: true, type: () => Number }
                  })
                }
              }
            }
          ],
          [
            import('./src/cats/dto/create-cat.dto'),
            {
              CreateCatDto: {
                enumWithDescription: {
                  enum: await import('./src/cats/dto/pagination-query.dto').then(
                    (f) => f.LettersEnum
                  )
                },
                name: {
                  description: 'Name of the cat'
                }
              }
            }
          ]
        ],
        controllers: [
          [
            import('./src/cats/cats.controller'),
            {
              CatsController: {
                findAllBulk: {
                  type: [
                    await import('./src/cats/classes/cat.class').then(
                      (f) => f.Cat
                    )
                  ],
                  summary: 'Find all cats in bulk'
                }
              }
            }
          ]
        ]
      }
    }));
    const document = SwaggerModule.createDocument(app, options, {
      standardSchemaConverter: createTestStandardSchemaConverter()
    });

    const doc = JSON.stringify(document, null, 2);
    writeFileSync(join(__dirname, 'api-spec.json'), doc);

    try {
      const api = (await SwaggerParser.validate(
        document as any
      )) as OpenAPIV3.Document;
      console.log(
        'API name: %s, Version: %s',
        api.info.title,
        api.info.version
      );
      expect(api.info.title).toEqual('Cats example');
      expect(
        api.components.schemas['Cat']['x-schema-extension']['test']
      ).toEqual('test');
      expect(
        api.components.schemas['Cat']['x-schema-extension-multiple']['test']
      ).toEqual('test*2');
      expect(
        api.paths['/api/cats']['post']['callbacks']['myEvent'][
          '{$request.body#/callbackUrl}'
        ]['post']['requestBody']['content']['application/json']['schema'][
          'properties'
        ]['breed']['type']
      ).toEqual('string');
      expect(
        api.paths['/api/cats']['post']['callbacks']['mySecondEvent'][
          '{$request.body#/callbackUrl}'
        ]['post']['requestBody']['content']['application/json']['schema'][
          'properties'
        ]['breed']['type']
      ).toEqual('string');
      expect(
        api.paths['/api/cats']['post']['callbacks']['catCreated'][
          '{$request.body#/callbackUrl}'
        ]['post']['requestBody']['content']['application/json']['schema'][
          'properties'
        ]['name']['type']
      ).toEqual('string');
      expect(api.paths['/api/cats']['get']['x-codeSamples'][0]['lang']).toEqual(
        'JavaScript'
      );
      expect(api.paths['/api/cats']['get']['x-multiple']['test']).toEqual(
        'test'
      );
      expect(api.paths['/api/cats']['get']['tags']).toContain('tag1');
      expect(api.paths['/api/cats']['get']['tags']).toContain('tag2');
    } catch (err) {
      console.log(doc);
      expect(err).toBeUndefined();
    }
  });

  it('should keep enum values next to an array argument (issue #2179)', () => {
    const document = SwaggerModule.createDocument(app, options, documentOptions);
    const params = document.paths['/api/cats/by-breeds']['get']['parameters'];

    expect(params).toContainEqual({
      name: 'breeds',
      in: 'query',
      required: true,
      schema: {
        type: 'array',
        items: { type: 'string', enum: ['persian', 'siamese', 'maine-coon'] }
      }
    });
  });

  it('should preserve example metadata for named type query params (issue #3335)', () => {
    const document = SwaggerModule.createDocument(app, options, documentOptions);
    const params =
      document.paths['/api/cats/with-named-type-example']['get']['parameters'];
    const filterParam = params.find(
      (p: any) => p.name === 'filter' && p.in === 'query'
    );
    expect(filterParam).toBeDefined();
    expect((filterParam as ParameterObject).schema).toEqual({
      example: 'example-tag',
      allOf: [{ $ref: '#/components/schemas/TagDto' }]
    });
  });

  it('should preserve example/examples for built-in scalar response types', () => {
    const document = SwaggerModule.createDocument(app, options, documentOptions);

    const scalarExample = asResponseObject(
      document.paths['/api/cats/scalar-with-example']['get']['responses']['200']
    );
    expect(scalarExample.content!['application/json'].example).toEqual(42);
    expect((scalarExample as any).example).toBeUndefined();

    const scalarExamples = asResponseObject(
      document.paths['/api/cats/scalar-with-examples']['get']['responses'][
        '200'
      ]
    );
    expect(scalarExamples.content!['application/json'].examples).toEqual({
      adult: { value: 5, summary: 'Adult cat age' },
      kitten: { value: 1, summary: 'Kitten age' }
    });
    expect((scalarExamples as any).examples).toBeUndefined();

    const arrayExample = asResponseObject(
      document.paths['/api/cats/array-of-scalar-with-example']['get'][
        'responses'
      ]['200']
    );
    expect(arrayExample.content!['application/json'].schema).toEqual({
      type: 'array',
      items: { type: 'string' }
    });
    expect(arrayExample.content!['application/json'].example).toEqual([
      'Mau',
      'Persian'
    ]);
    expect((arrayExample as any).example).toBeUndefined();
  });

  it('should map Date responses and bodies to date-time strings', () => {
    const document = SwaggerModule.createDocument(app, options, documentOptions);

    const dateResponse = asResponseObject(
      document.paths['/api/cats/date-response']['get']['responses']['200']
    );
    expect(dateResponse.content!['application/json'].schema).toEqual({
      type: 'string',
      format: 'date-time'
    });
    const dateBody = document.paths['/api/cats/date-body']['post']
      .requestBody as any;
    expect(dateBody.content['application/json'].schema).toEqual({
      type: 'string',
      format: 'date-time'
    });
    expect(document.components!.schemas).not.toHaveProperty('Date');
  });

  it('should map primitive type names to scalar schemas', () => {
    const document = SwaggerModule.createDocument(app, options, documentOptions);

    const operation = document.paths['/api/cats/name-typed']['post'];
    expect(
      asResponseObject(operation.responses['200']).content!['application/json']
        .schema
    ).toEqual({ type: 'array', items: { type: 'integer' } });
    expect(
      (operation.requestBody as any).content['application/json'].schema
    ).toEqual({ type: 'string' });
  });

  it('should move nullable from a schema response into the schema', () => {
    const document = SwaggerModule.createDocument(app, options, documentOptions);

    const response = asResponseObject(
      document.paths['/api/cats/nullable-schema-response']['get']['responses'][
        '200'
      ]
    );
    expect(response).not.toHaveProperty('nullable');
    expect(response.content!['application/json'].schema).toEqual({
      type: 'object',
      properties: { name: { type: 'string' } },
      nullable: true
    });
  });

  it('should fix colons in url', async () => {
    const document = SwaggerModule.createDocument(app, options, documentOptions);
    expect(
      document.paths['/api/v1/express:colon:another/{prop}']
    ).toBeDefined();
  });

  it('should merge custom components passed via config', async () => {
    const components = {
      schemas: {
        Person: {
          oneOf: [
            {
              $ref: getSchemaPath(Cat)
            },
            {
              $ref: getSchemaPath(TagDto)
            }
          ],
          discriminator: {
            propertyName: '_resolveType',
            mapping: {
              cat: getSchemaPath(Cat),
              tag: getSchemaPath(TagDto)
            }
          }
        }
      }
    };

    const document = SwaggerModule.createDocument(app, {
      ...options,
      components: {
        ...options.components,
        ...components
      }
    }, documentOptions);

    const api = (await SwaggerParser.validate(
      document as any
    )) as OpenAPIV3.Document;
    console.log('API name: %s, Version: %s', api.info.title, api.info.version);
    expect(api.components.schemas).toHaveProperty('Person');
    expect(api.components.schemas).toHaveProperty('Cat');
  });

  it('should consider explicit config over auto-detected schema', () => {
    const document = SwaggerModule.createDocument(app, options, documentOptions);
    expect(document.paths['/api/cats/download'].get.responses).toEqual({
      '200': {
        description: 'binary file for download',
        content: {
          'application/pdf': {
            schema: { type: 'string', format: 'binary' }
          },
          'image/jpeg': { schema: { type: 'string', format: 'binary' } }
        }
      }
    });
  });

  it('should include type field when nullable is used with allOf (issue #3274)', () => {
    const document = SwaggerModule.createDocument(app, options, documentOptions);
    const createCatDtoSchema = document.components?.schemas
      ?.CreateCatDto as SchemaObject;
    expect(createCatDtoSchema.properties.nullableTag).toEqual({
      description: 'nullable tag',
      nullable: true,
      type: 'object',
      allOf: [{ $ref: '#/components/schemas/TagDto' }]
    });
  });

  it('should omit inferred type when nullable is used with oneOf (issue #3928)', () => {
    const document = SwaggerModule.createDocument(app, options);
    const createCatDtoSchema = document.components?.schemas
      ?.CreateCatDto as SchemaObject;

    expect(createCatDtoSchema.properties.nullablePrimitiveUnion).toEqual({
      description: 'nullable primitive union',
      nullable: true,
      oneOf: [{ type: 'string' }, { type: 'number' }]
    });
  });

  it('should not add optional properties to required list', () => {
    const document = SwaggerModule.createDocument(app, options, documentOptions);
    const required = (document.components?.schemas?.Cat as SchemaObject)
      ?.required;
    expect(required).not.toContain('optionalRawDefinition');
  });

  it('should fail if extension is not prefixed with x-', () => {
    expect(() =>
      new DocumentBuilder().addExtension('test', { test: 'test' }).build()
    ).toThrow(
      'Extension key is not prefixed. Please ensure you prefix it with `x-`.'
    );
  });

  it('should add extension to root', () => {
    const document = SwaggerModule.createDocument(app, options, documentOptions);
    expect(document['x-test']).toEqual({ test: 'test' });
  });

  it('should add extension to info', () => {
    const document = SwaggerModule.createDocument(app, options, documentOptions);
    expect(document.info['x-logo']).toEqual({
      url: 'https://example.com/logo.png'
    });
  });

  it('should add server to the root', () => {
    const document = SwaggerModule.createDocument(app, options, documentOptions);
    expect(document.servers).toBeDefined();
    expect(document.servers).toHaveLength(1);
    expect(document.servers?.[0]).toEqual({
      url: 'http://localhost:3000',
      description: 'Local server',
      variables: {
        someVariable: {
          default: 'Variable default value here',
          description: 'A variable description here'
        }
      },
      'x-google-endpoint': {
        allowCors: true
      },
      'x-another-field': 'another value'
    });
  });

  describe('hierarchical tags (OpenAPI 3.2)', () => {
    it('should add tag with parent option', async () => {
      const hierarchicalOptions = new DocumentBuilder()
        .setTitle('Hierarchical Tags Test')
        .setVersion('1.0')
        .addTag('Animals', 'All animal operations')
        .addTag('Cats', 'Cat operations', undefined, { parent: 'Animals' })
        .build();

      const document = SwaggerModule.createDocument(
        app,
        hierarchicalOptions,
        documentOptions
      );

      expect(document.tags).toBeDefined();
      expect(document.tags).toHaveLength(2);
      expect(document.tags?.[0]).toEqual({
        name: 'Animals',
        description: 'All animal operations'
      });
      expect(document.tags?.[1]).toEqual({
        name: 'Cats',
        description: 'Cat operations',
        parent: 'Animals'
      });
    });

    it('should add tag with kind option', async () => {
      const hierarchicalOptions = new DocumentBuilder()
        .setTitle('Hierarchical Tags Test')
        .setVersion('1.0')
        .addTag('Internal', 'Internal APIs', undefined, { kind: 'reference' })
        .build();

      const document = SwaggerModule.createDocument(
        app,
        hierarchicalOptions,
        documentOptions
      );

      expect(document.tags).toBeDefined();
      expect(document.tags).toHaveLength(1);
      expect(document.tags?.[0]).toEqual({
        name: 'Internal',
        description: 'Internal APIs',
        kind: 'reference'
      });
    });

    it('should add tag with both parent and kind options', async () => {
      const hierarchicalOptions = new DocumentBuilder()
        .setTitle('Hierarchical Tags Test')
        .setVersion('1.0')
        .addTag('Animals', 'All animal operations')
        .addTag('Cats', 'Cat operations', undefined, {
          parent: 'Animals',
          kind: 'navigation'
        })
        .build();

      const document = SwaggerModule.createDocument(
        app,
        hierarchicalOptions,
        documentOptions
      );

      expect(document.tags).toBeDefined();
      expect(document.tags).toHaveLength(2);
      expect(document.tags?.[1]).toEqual({
        name: 'Cats',
        description: 'Cat operations',
        parent: 'Animals',
        kind: 'navigation'
      });
    });

    it('should keep operation tags as string arrays', async () => {
      const document = SwaggerModule.createDocument(
        app,
        options,
        documentOptions
      );

      // Check that operation-level tags are string arrays (from @ApiTags decorator)
      const createCatOperation = document.paths['/api/cats']?.post;
      expect(createCatOperation?.tags).toBeDefined();
      expect(Array.isArray(createCatOperation?.tags)).toBe(true);
      expect(
        createCatOperation?.tags?.every((tag) => typeof tag === 'string')
      ).toBe(true);
    });
  });

  describe('OpenAPI 3.1 nullability (issue #4063)', () => {
    const createOas31Document = () =>
      SwaggerModule.createDocument(
        app,
        { ...options, openapi: '3.1.0' },
        documentOptions
      );

    const getCreateCatDtoProperties = (document: OpenAPIObject) =>
      (document.components?.schemas?.CreateCatDto as SchemaObject).properties;

    it('should emit a type union for a nullable primitive', () => {
      const properties = getCreateCatDtoProperties(createOas31Document());

      expect(properties.nullablePrimitive).toEqual({
        description: 'nullable primitive',
        type: ['string', 'null']
      });
    });

    it('should add null to the values of a nullable enum', () => {
      const properties = getCreateCatDtoProperties(createOas31Document());

      expect(properties.nullableEnum).toEqual({
        description: 'nullable enum',
        type: ['string', 'null'],
        enum: ['A', 'B', 'C', null]
      });
    });

    it('should emit anyOf for a nullable $ref, without the 3.0 allOf wrapper', () => {
      const properties = getCreateCatDtoProperties(createOas31Document());

      expect(properties.nullableTag).toEqual({
        description: 'nullable tag',
        anyOf: [{ $ref: '#/components/schemas/TagDto' }, { type: 'null' }]
      });
    });

    it('should emit anyOf for a nullable composite schema', () => {
      const properties = getCreateCatDtoProperties(createOas31Document());

      expect(properties.nullablePrimitiveUnion).toEqual({
        description: 'nullable primitive union',
        anyOf: [
          { oneOf: [{ type: 'string' }, { type: 'number' }] },
          { type: 'null' }
        ]
      });
    });

    it('should convert nullable parameter schemas', () => {
      const document = createOas31Document();
      const parameters = document.paths['/api/cats']?.get
        ?.parameters as ParameterObject[];
      const sortBy = parameters.find((parameter) => parameter.name === '_sortBy');

      expect(sortBy?.schema).toEqual({
        example: ['sort1', 'sort2'],
        type: ['array', 'null'],
        items: { type: 'string' }
      });
    });

    it('should emit numeric exclusive bounds in parameter schemas', () => {
      const document = createOas31Document();
      const parameters = document.paths['/api/cats']?.get
        ?.parameters as ParameterObject[];
      const page = parameters.find((parameter) => parameter.name === 'page');

      expect(page?.schema).toEqual({
        exclusiveMaximum: 10000,
        exclusiveMinimum: 0,
        title: 'Page',
        format: 'int32',
        default: 0,
        example: 123,
        type: 'number'
      });
    });

    it('should not leave the 3.0 nullable keyword anywhere in the document', () => {
      const document = createOas31Document();

      expect(JSON.stringify(document)).not.toContain('"nullable"');
    });

    it('should keep the 3.0 spelling in 3.0 documents', () => {
      const properties = getCreateCatDtoProperties(
        SwaggerModule.createDocument(app, options, documentOptions)
      );

      expect(properties.nullablePrimitive).toEqual({
        description: 'nullable primitive',
        type: 'string',
        nullable: true
      });
    });

    it('should produce a valid 3.1 document', async () => {
      // A minimal config on purpose: the shared `options` above exercise
      // server variables and extensions that the validator rejects under 3.1
      // for reasons unrelated to nullability.
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder()
          .setTitle('Cats example')
          .setVersion('1.0')
          .setOpenAPIVersion('3.1.0')
          .build(),
        documentOptions
      );

      await expect(
        SwaggerParser.validate(JSON.parse(JSON.stringify(document)) as any)
      ).resolves.toBeDefined();
    });
  });

  describe('OpenAPI 3.1 parameter examples', () => {
    class SearchQuery {
      @ApiPropertyOptional({ examples: ['cat', 'dog'] })
      term?: string;
    }

    @Controller('search')
    class SearchController {
      @Get()
      find(@Query() query: SearchQuery) {}
    }

    it('should move array `examples` of query parameters into the schema', async () => {
      const searchApp = await NestFactory.create(
        { module: class {}, controllers: [SearchController] },
        { logger: false }
      );
      const document = SwaggerModule.createDocument(
        searchApp,
        new DocumentBuilder().setOpenAPIVersion('3.1.0').build()
      );
      await searchApp.close();

      expect(document.paths['/search'].get.parameters).toEqual([
        {
          name: 'term',
          in: 'query',
          required: false,
          schema: { type: 'string', examples: ['cat', 'dog'] }
        }
      ]);
      await expect(
        SwaggerParser.validate(JSON.parse(JSON.stringify(document)) as any)
      ).resolves.toBeDefined();
    });
  });

});

function createTestStandardSchemaConverter(): SwaggerDocumentOptions['standardSchemaConverter'] {
  return (schema, { schemaType }) => {
    if (isZodStandardSchema(schema)) {
      const converted = createSchema(schema, {
        io: schemaType,
        openapiVersion: '3.0.0'
      });
      return {
        schema: converted.schema as SchemaObject | ReferenceObject,
        components:
          converted.components as unknown as Record<string, SchemaObject>
      };
    }

    if (isValibotStandardSchema(schema)) {
      return {
        schema: toJsonSchema(schema, {
          target: 'openapi-3.0',
          typeMode: schemaType
        }) as unknown as SchemaObject | ReferenceObject
      };
    }

    return undefined;
  };
}

type ValibotSchema = BaseSchema<unknown, unknown, BaseIssue<unknown>>;

function hasVendor(schema: unknown, vendor: string) {
  return (
    !!schema &&
    typeof schema === 'object' &&
    (schema as { '~standard'?: { vendor?: string } })['~standard']?.vendor ===
      vendor
  );
}

function isZodStandardSchema(schema: unknown): schema is ZodType {
  return hasVendor(schema, 'zod');
}

function isValibotStandardSchema(schema: unknown): schema is ValibotSchema {
  return hasVendor(schema, 'valibot');
}
