import {
  All,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Redirect,
  RequestMapping,
  RequestMethod,
  Type,
  Version,
  VERSION_NEUTRAL,
  VersioningOptions,
  VersioningType
} from '@nestjs/common';
import { VersionValue } from '@nestjs/common/internal';
import { ApplicationConfig } from '@nestjs/core';
import { InstanceWrapper } from '@nestjs/core/injector/instance-wrapper';
import upperFirst from 'es-toolkit/compat/upperFirst';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiCallbacks,
  ApiConsumes,
  ApiCreatedResponse,
  ApiDefaultGetter,
  ApiDefaultResponse,
  ApiExcludeController,
  ApiExcludeEndpoint,
  ApiExtension,
  ApiExtraModels,
  ApiHeader,
  ApiHideProperty,
  ApiIncludeEndpoint,
  ApiLink,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiProperty,
  ApiPropertyOptional,
  ApiQuery,
  ApiResponse,
  ApiResponseProperty,
  ApiSchema,
  ApiTags,
  ApiWebhook
} from '../../lib/decorators';
import { DenormalizedDoc } from '../../lib/interfaces/denormalized-doc.interface';
import {
  ReferenceObject,
  ResponseObject,
  SchemaObject
} from '../../lib/interfaces/open-api-spec.interface';
import { METADATA_FACTORY_NAME } from '../../lib/plugin/plugin-constants';
import { ModelPropertiesAccessor } from '../../lib/services/model-properties-accessor';
import { SchemaObjectFactory } from '../../lib/services/schema-object-factory';
import { SwaggerTypesMapper } from '../../lib/services/swagger-types-mapper';
import { SwaggerExplorer } from '../../lib/swagger-explorer';
import { PartialType } from '../../lib/type-helpers';

describe('SwaggerExplorer', () => {
  const schemaObjectFactory = new SchemaObjectFactory(
    new ModelPropertiesAccessor(),
    new SwaggerTypesMapper()
  );
  const methodKeyOperationIdFactory = (_, methodKey: string) => methodKey;
  const controllerKeyMethodKeyOperationIdFactory = (
    controllerKey: string,
    methodKey: string
  ) => `${controllerKey}.${methodKey}`;
  const controllerKeyMethodKeyVersionKeyOperationIdFactory = (
    controllerKey: string,
    methodKey: string,
    versionKey?: string
  ) =>
    versionKey
      ? `${controllerKey}.${methodKey}.${versionKey}`
      : `${controllerKey}.${methodKey}`;

  describe('when module only uses metadata', () => {
    class Foo {}

    class CreateFoo {}

    enum LettersEnum {
      A = 'A',
      B = 'B',
      C = 'C'
    }

    class ListEntitiesDto {
      @ApiProperty({ minimum: 0 })
      page: number;

      @ApiProperty()
      order: string;

      @ApiProperty({ type: [String], minItems: 3 })
      sortBy: string[];

      @ApiProperty({
        enum: LettersEnum,
        enumName: 'LettersEnum',
        enumSchema: {
          description: 'This is a description for the LettersEnum schema',
          deprecated: true
        },
        description: "This is a description for 'enum' property",
        deprecated: false,
        default: LettersEnum.B
      })
      enum: LettersEnum;

      @ApiProperty({
        enum: LettersEnum,
        enumName: 'LettersEnum',
        description: "This is a description for 'enumArr' property",
        deprecated: false,
        default: [LettersEnum.A],
        isArray: true
      })
      enumArr: LettersEnum[];

      @ApiProperty({
        enum: () => LettersEnum,
        enumName: 'LettersEnum'
      })
      enumFunction: LettersEnum;

      @ApiProperty({ type: [String], format: 'uuid' })
      formatArray: string[];
    }

    class ErrorEntitiesDto {
      @ApiProperty()
      isError: boolean;

      @ApiProperty()
      reason: string;
    }

    @Controller('')
    class FooController {
      @Post('foos')
      @ApiOperation({ summary: 'Create foo' })
      @ApiCreatedResponse({
        type: Foo,
        description: 'Newly created Foo object',
        example: {
          id: 'foo',
          name: 'Foo'
        }
      })
      @ApiBadRequestResponse({
        type: Foo,
        description: 'Invalid parameter error',
        examples: {
          ParameterInvalidName: {
            summary: 'failure create foo object (invalid name)',
            value: {
              isError: true,
              reason: 'Foo parameter name is invalid'
            }
          },
          ParameterInvalidEmail: {
            summary: 'failure create foo object (invalid email)',
            value: {
              isError: true,
              reason: 'Foo parameter email is invalid'
            }
          }
        }
      })
      create(
        @Body() createFoo: CreateFoo,
        @Query() listEntities: ListEntitiesDto
      ): Promise<Foo> {
        return Promise.resolve({});
      }

      @Get(['foos/:objectId', 'foo/:objectId'])
      @ApiOperation({ summary: 'List all Foos' })
      @ApiOkResponse({ type: [Foo] })
      find(
        @Param('objectId') objectId: string,
        @Query('page') q: string
      ): Promise<Foo[]> {
        return Promise.resolve([]);
      }
    }

    it('sees two examples for error responses by same response code', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );

      expect(
        (routes[0].responses['400'] as ResponseObject).content[
          'application/json'
        ].examples.ParameterInvalidName
      ).toBeDefined();
      expect(
        (routes[0].responses['400'] as ResponseObject).content[
          'application/json'
        ].examples.ParameterInvalidEmail
      ).toBeDefined();
    });

    it('sees two controller operations and their responses', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );
      const operationPrefix = 'FooController_';

      validateRoutes(routes, operationPrefix);
    });

    @Controller('')
    class FooWithMetadataController {
      @Post('foos')
      @ApiCreatedResponse({
        type: Foo,
        description: 'Newly created Foo object',
        example: {
          id: 'foo',
          name: 'Foo'
        }
      })
      create(
        @Body() createFoo: CreateFoo,
        @Query() listEntities: ListEntitiesDto
      ): Promise<Foo> {
        return Promise.resolve({});
      }

      @Get(['foos/:objectId', 'foo/:objectId'])
      find(
        @Param('objectId') objectId: string,
        @Query('page') q: string
      ): Promise<Foo[]> {
        return Promise.resolve([]);
      }

      static [METADATA_FACTORY_NAME]() {
        return {
          create: {
            summary: 'Create foo',
            example: {
              id: 'foo',
              name: 'Foo'
            }
          },
          find: {
            summary: 'List all Foos',
            type: [Foo]
          }
        };
      }
    }

    it('sees two controller operations and their responses (metadata cache)', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooWithMetadataController(),
          metatype: FooWithMetadataController
        } as unknown as InstanceWrapper<FooWithMetadataController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );
      const operationPrefix = 'FooWithMetadataController_';

      validateRoutes(routes, operationPrefix);
    });

    it('sees two controller operations and their responses with custom operationIdFactory to return methodKey', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix',
          operationIdFactory: methodKeyOperationIdFactory
        }
      );
      const operationPrefix = '';

      validateRoutes(routes, operationPrefix);
    });

    it('sees two controller operations and their responses with custom operationIdFactory to return controllerKey.methodKey', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix',
          operationIdFactory: controllerKeyMethodKeyOperationIdFactory
        }
      );
      const operationPrefix = 'FooController.';

      validateRoutes(routes, operationPrefix);
    });

    const validateRoutes = (
      routes: DenormalizedDoc[],
      operationPrefix: string
    ) => {
      expect(routes.length).toEqual(3);

      // POST
      expect(routes[0].root.operationId).toEqual(operationPrefix + 'create');
      expect(routes[0].root.method).toEqual('post');
      expect(routes[0].root.path).toEqual('/globalPrefix/modulePath/foos');
      expect(routes[0].root.summary).toEqual('Create foo');
      expect(routes[0].root.parameters.length).toEqual(7);
      expect(routes[0].root.parameters).toEqual([
        {
          in: 'query',
          name: 'page',
          required: true,
          schema: {
            minimum: 0,
            type: 'number'
          }
        },
        {
          in: 'query',
          name: 'order',
          required: true,
          schema: {
            type: 'string'
          }
        },
        {
          in: 'query',
          name: 'sortBy',
          required: true,
          schema: {
            minItems: 3,
            items: {
              type: 'string'
            },
            type: 'array'
          }
        },
        {
          in: 'query',
          name: 'enum',
          required: true,
          deprecated: false,
          description: "This is a description for 'enum' property",
          schema: {
            default: 'B',
            allOf: [{ $ref: '#/components/schemas/LettersEnum' }]
          }
        },
        {
          in: 'query',
          name: 'enumArr',
          required: true,
          deprecated: false,
          description: "This is a description for 'enumArr' property",
          schema: {
            default: ['A'],
            items: {
              $ref: '#/components/schemas/LettersEnum'
            },
            type: 'array'
          }
        },
        {
          in: 'query',
          name: 'enumFunction',
          required: true,
          schema: {
            $ref: '#/components/schemas/LettersEnum'
          }
        },
        {
          in: 'query',
          name: 'formatArray',
          required: true,
          schema: {
            type: 'array',
            items: {
              type: 'string',
              format: 'uuid'
            }
          }
        }
      ]);
      expect(routes[0].root.requestBody).toEqual({
        required: true,
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/CreateFoo'
            }
          }
        }
      });

      const createdResponse = routes[0].responses['201'] as ResponseObject;
      expect(createdResponse.description).toEqual('Newly created Foo object');
      expect(createdResponse.content['application/json']).toEqual({
        schema: {
          $ref: '#/components/schemas/Foo'
        },
        example: { id: 'foo', name: 'Foo' }
      });
      expect(createdResponse).not.toHaveProperty('example');
      expect(createdResponse).not.toHaveProperty('examples');

      // GET
      expect(routes[1].root.operationId).toEqual(operationPrefix + 'find[0]');
      expect(routes[1].root.method).toEqual('get');
      expect(routes[1].root.path).toEqual(
        '/globalPrefix/modulePath/foos/{objectId}'
      );
      expect(routes[1].root.summary).toEqual('List all Foos');
      expect(routes[1].root.parameters.length).toEqual(2);
      expect(routes[1].root.parameters).toEqual([
        {
          in: 'path',
          name: 'objectId',
          required: true,
          schema: {
            type: 'string'
          }
        },
        {
          in: 'query',
          name: 'page',
          required: true,
          schema: {
            type: 'string'
          }
        }
      ]);
      expect(
        (routes[1].responses['200'] as ResponseObject).description
      ).toEqual('');
      expect(
        (routes[1].responses['200'] as ResponseObject).content[
          'application/json'
        ]
      ).toEqual({
        schema: {
          type: 'array',
          items: {
            $ref: '#/components/schemas/Foo'
          }
        }
      });

      // GET alias
      expect(routes[2].root.operationId).toEqual(operationPrefix + 'find[1]');
      expect(routes[2].root.method).toEqual('get');
      expect(routes[2].root.path).toEqual(
        '/globalPrefix/modulePath/foo/{objectId}'
      );
      expect(routes[2].root.summary).toEqual('List all Foos');
      expect(routes[2].root.parameters.length).toEqual(2);
      expect(routes[2].root.parameters).toEqual([
        {
          in: 'path',
          name: 'objectId',
          required: true,
          schema: {
            type: 'string'
          }
        },
        {
          in: 'query',
          name: 'page',
          required: true,
          schema: {
            type: 'string'
          }
        }
      ]);
      expect(
        (routes[2].responses['200'] as ResponseObject).description
      ).toEqual('');
      expect(
        (routes[2].responses['200'] as ResponseObject).content[
          'application/json'
        ]
      ).toEqual({
        schema: {
          type: 'array',
          items: {
            $ref: '#/components/schemas/Foo'
          }
        }
      });
    };
  });

  describe('when metadata has error responses', () => {
    class Foo {}

    @Controller('foos')
    class FooController {
      @Get(':id')
      find(): Promise<Foo> {
        return Promise.resolve(new Foo());
      }

      @Delete(':id')
      remove(): void {}

      @Post()
      @ApiNotFoundResponse({ description: 'Parent foo not found' })
      create(): Promise<Foo> {
        return Promise.resolve(new Foo());
      }

      @Get()
      @ApiDefaultResponse({ description: 'Latest foo' })
      findLatest(): Promise<Foo> {
        return Promise.resolve(new Foo());
      }

      @Get(':id/details')
      @ApiOkResponse({ type: Foo })
      findDetails(): Promise<Foo> {
        return Promise.resolve(new Foo());
      }

      static [METADATA_FACTORY_NAME]() {
        return {
          find: {
            summary: 'Find foo',
            description: 'Finds a foo by id',
            responses: [
              { status: 404, description: 'Foo not found' },
              { status: 403, description: 'Forbidden' }
            ],
            type: Foo
          },
          remove: {
            responses: [{ status: 404, description: 'Foo not found' }]
          },
          create: {
            responses: [
              { status: 404, description: 'Foo not found' },
              { status: 409, description: 'Foo already exists' }
            ],
            type: Foo
          },
          findLatest: { type: Foo },
          findDetails: {
            responses: [{ status: 404, description: 'Foo not found' }],
            type: Foo
          }
        };
      }
    }

    const exploreFooController = () =>
      new SwaggerExplorer(schemaObjectFactory).exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {}
      );

    it('should keep the summary and success response next to @throws responses', () => {
      const routes = exploreFooController();

      expect(routes[0].root.summary).toEqual('Find foo');
      expect(routes[0].root.description).toEqual('Finds a foo by id');
      expect(routes[0].responses).toEqual({
        '200': {
          description: '',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/Foo' }
            }
          }
        },
        '403': { description: 'Forbidden' },
        '404': { description: 'Foo not found' }
      });
    });

    it('should add the success response when there are only @throws responses', () => {
      const routes = exploreFooController();

      expect(routes[1].responses).toEqual({
        '200': { description: '' },
        '404': { description: 'Foo not found' }
      });
    });

    it('should keep the success response next to an error response decorator', () => {
      const routes = exploreFooController();

      expect(routes[2].responses).toEqual({
        '201': {
          description: '',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/Foo' }
            }
          }
        },
        '404': { description: 'Parent foo not found' },
        '409': { description: 'Foo already exists' }
      });
    });

    it('should not add the success response next to an explicit one', () => {
      const routes = exploreFooController();

      expect(routes[3].responses).toEqual({
        default: { description: 'Latest foo' }
      });
    });

    it('should keep @throws responses next to an explicit success response', () => {
      const routes = exploreFooController();

      expect(Object.keys(routes[4].responses)).toEqual(['200', '404']);
      expect(routes[4].responses['404']).toEqual({
        description: 'Foo not found'
      });
    });

    it.each(['4XX', '5XX', '2XX'] as const)(
      'should classify an explicit %s response range',
      (status) => {
        @Controller('foos')
        class RangeController {
          @Get()
          @ApiResponse({ status, description: 'Response range' })
          find(): Foo {
            return new Foo();
          }

          static [METADATA_FACTORY_NAME]() {
            return { find: { type: Foo } };
          }
        }

        const [route] = new SwaggerExplorer(
          schemaObjectFactory
        ).exploreController(
          {
            instance: new RangeController(),
            metatype: RangeController
          } as InstanceWrapper<RangeController>,
          new ApplicationConfig(),
          {}
        );

        expect(route.responses[status]).toEqual({
          description: 'Response range'
        });
        if (status === '2XX') {
          expect(route.responses['200']).toBeUndefined();
        } else {
          expect(route.responses['200']).toEqual({
            description: '',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Foo' }
              }
            }
          });
        }
      }
    );
  });

  describe('when metadata has comments next to an explicit @ApiOperation', () => {
    @Controller('foos')
    class FooController {
      @Get()
      @ApiOperation({ operationId: 'listFoos' })
      findAll(): void {}

      @Get(':id')
      @ApiOperation({ summary: 'Find foo', deprecated: false })
      find(): void {}

      static [METADATA_FACTORY_NAME]() {
        return {
          findAll: {
            summary: 'List foos',
            description: 'Returns every foo',
            deprecated: true
          },
          find: {
            summary: 'Find foo by id',
            description: 'Finds a foo by id',
            deprecated: true
          }
        };
      }
    }

    const exploreFooController = () =>
      new SwaggerExplorer(schemaObjectFactory).exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {}
      );

    it('should add the comment metadata to an explicit @ApiOperation', () => {
      const routes = exploreFooController();

      expect(routes[0].root).toEqual({
        method: 'get',
        path: '/foos',
        operationId: 'listFoos',
        summary: 'List foos',
        description: 'Returns every foo',
        deprecated: true,
        parameters: []
      });
    });

    it('should keep the keys an explicit @ApiOperation sets', () => {
      const routes = exploreFooController();

      expect(routes[1].root).toEqual({
        method: 'get',
        path: '/foos/{id}',
        operationId: 'FooController_find',
        summary: 'Find foo',
        description: 'Finds a foo by id',
        deprecated: false,
        parameters: []
      });
    });
  });

  describe('when explicit decorators and metadata are used', () => {
    class Foo {}

    class CreateFoo {}

    @Controller('')
    @ApiBadRequestResponse({ description: 'Bad request' })
    class FooController {
      @Post('foos')
      @ApiBody({ type: CreateFoo })
      @ApiOperation({ summary: 'Create foo' })
      @ApiCreatedResponse({
        type: Foo,
        description: 'Newly created Foo object'
      })
      create(@Body() createFoo: CreateFoo): Promise<Foo> {
        return Promise.resolve({});
      }

      @Get('foos/:objectId')
      @ApiParam({ name: 'objectId', type: 'string', format: 'uuid' })
      @ApiQuery({ name: 'page', type: 'string' })
      @ApiOperation({ summary: 'List all Foos' })
      @ApiOkResponse({ type: [Foo] })
      @ApiDefaultResponse({ type: [Foo] })
      find(
        @Param('objectId') objectId: string,
        @Query('page') q: string
      ): Promise<Foo[]> {
        return Promise.resolve([]);
      }
    }

    it('sees two controller operations and their responses', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        { modulePath: undefined, globalPrefix: 'globalPrefix' }
      );
      const prefix = 'FooController_';

      validateRoutes(routes, prefix);
    });

    it('sees two controller operations and their responses with custom operationIdFactory to return methodKey', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: undefined,
          globalPrefix: 'globalPrefix',
          operationIdFactory: methodKeyOperationIdFactory
        }
      );
      const prefix = '';

      validateRoutes(routes, prefix);
    });

    it('sees two controller operations and their responses with custom operationIdFactory to return controllerKey.methodKey', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: undefined,
          globalPrefix: 'globalPrefix',
          operationIdFactory: controllerKeyMethodKeyOperationIdFactory
        }
      );
      const prefix = 'FooController.';

      validateRoutes(routes, prefix);
    });

    const validateRoutes = (
      routes: DenormalizedDoc[],
      operationPrefix: string
    ) => {
      expect(routes.length).toEqual(2);

      // POST
      expect(routes[0].root.operationId).toEqual(operationPrefix + 'create');
      expect(routes[0].root.method).toEqual('post');
      expect(routes[0].root.path).toEqual('/globalPrefix/foos');
      expect(routes[0].root.summary).toEqual('Create foo');
      expect(routes[0].root.parameters.length).toEqual(0);
      expect(routes[0].root.requestBody).toEqual({
        required: true,
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/CreateFoo'
            }
          }
        }
      });

      expect(
        (routes[0].responses['400'] as ResponseObject).description
      ).toEqual('Bad request');
      expect(
        (routes[0].responses['201'] as ResponseObject).description
      ).toEqual('Newly created Foo object');
      expect(
        (routes[0].responses['201'] as ResponseObject).content[
          'application/json'
        ]
      ).toEqual({
        schema: {
          $ref: '#/components/schemas/Foo'
        }
      });

      // GET
      expect(routes[1].root.operationId).toEqual(operationPrefix + 'find');
      expect(routes[1].root.method).toEqual('get');
      expect(routes[1].root.path).toEqual('/globalPrefix/foos/{objectId}');
      expect(routes[1].root.summary).toEqual('List all Foos');
      expect(routes[1].root.parameters.length).toEqual(2);
      expect(routes[1].root.parameters).toEqual([
        {
          in: 'path',
          name: 'objectId',
          required: true,
          schema: {
            type: 'string',
            format: 'uuid'
          }
        },
        {
          in: 'query',
          name: 'page',
          required: true,
          schema: {
            type: 'string'
          }
        }
      ]);
      expect(
        (routes[1].responses['200'] as ResponseObject).description
      ).toEqual('');
      expect(
        (routes[1].responses['200'] as ResponseObject).content[
          'application/json'
        ]
      ).toEqual({
        schema: {
          type: 'array',
          items: {
            $ref: '#/components/schemas/Foo'
          }
        }
      });
      expect(
        (routes[1].responses.default as ResponseObject).content[
          'application/json'
        ]
      ).toEqual({
        schema: {
          type: 'array',
          items: {
            $ref: '#/components/schemas/Foo'
          }
        }
      });
    };
  });
  describe('when only explicit decorators are used', () => {
    class Foo {}

    class CreateFoo {}

    class ErrorEntitiesDto {
      @ApiProperty()
      isError: boolean;

      @ApiProperty()
      reason: string;
    }

    @Controller('')
    class FooController {
      @ApiConsumes('application/xml')
      @ApiProduces('application/xml')
      @Post('foos')
      @ApiBody({ type: CreateFoo })
      @ApiOperation({ summary: 'Create foo' })
      @ApiCreatedResponse({
        type: Foo,
        description: 'Newly created Foo object'
      })
      @ApiBadRequestResponse({
        type: Foo,
        description: 'Invalid parameter error',
        examples: {
          ParameterInvalidName: {
            summary: 'failure create foo object (invalid name)',
            value: {
              isError: true,
              reason: 'Foo parameter name is invalid'
            }
          },
          ParameterInvalidEmail: {
            summary: 'failure create foo object (invalid email)',
            value: {
              isError: true,
              reason: 'Foo parameter email is invalid'
            }
          }
        }
      })
      create(): Promise<Foo> {
        return Promise.resolve({});
      }

      @Get('foos/:objectId')
      @ApiParam({ name: 'objectId', type: 'string' })
      @ApiQuery({ name: 'page', type: 'string' })
      @ApiOperation({ summary: 'List all Foos' })
      @ApiOkResponse({ type: [Foo] })
      find(): Promise<Foo[]> {
        return Promise.resolve([]);
      }
    }

    it('sees two controller operations and their responses', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath'
        }
      );
      const operationPrefix = 'FooController_';

      validateRoutes(routes, operationPrefix);
    });

    it('sees two examples for error responses for the same response code', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );

      const badRequestResponse = routes[0].responses['400'] as ResponseObject;
      expect(
        badRequestResponse.content['application/xml'].examples
          .ParameterInvalidName
      ).toBeDefined();
      expect(
        badRequestResponse.content['application/xml'].examples
          .ParameterInvalidEmail
      ).toBeDefined();
      expect(badRequestResponse).not.toHaveProperty('example');
      expect(badRequestResponse).not.toHaveProperty('examples');
    });

    it('sees two controller operations and their responses with custom operationIdFactory to return methodKey', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          operationIdFactory: methodKeyOperationIdFactory
        }
      );
      const operationPrefix = '';

      validateRoutes(routes, operationPrefix);
    });

    it('sees two controller operations and their responses with custom operationIdFactory to return controllerKey.methodKey', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          operationIdFactory: controllerKeyMethodKeyOperationIdFactory
        }
      );
      const operationPrefix = 'FooController.';

      validateRoutes(routes, operationPrefix);
    });

    const validateRoutes = (
      routes: DenormalizedDoc[],
      operationPrefix: string
    ) => {
      expect(routes.length).toEqual(2);

      // POST
      expect(routes[0].root.operationId).toEqual(operationPrefix + 'create');
      expect(routes[0].root.method).toEqual('post');
      expect(routes[0].root.path).toEqual('/modulePath/foos');
      expect(routes[0].root.summary).toEqual('Create foo');
      expect(routes[0].root.parameters.length).toEqual(0);
      expect(routes[0].root.requestBody).toEqual({
        required: true,
        content: {
          'application/xml': {
            schema: {
              $ref: '#/components/schemas/CreateFoo'
            }
          }
        }
      });

      expect(
        (routes[0].responses['201'] as ResponseObject).description
      ).toEqual('Newly created Foo object');
      expect(
        (routes[0].responses['201'] as ResponseObject).content[
          'application/xml'
        ]
      ).toEqual({
        schema: {
          $ref: '#/components/schemas/Foo'
        }
      });

      // GET
      expect(routes[1].root.operationId).toEqual(operationPrefix + 'find');
      expect(routes[1].root.method).toEqual('get');
      expect(routes[1].root.path).toEqual('/modulePath/foos/{objectId}');
      expect(routes[1].root.summary).toEqual('List all Foos');
      expect(routes[1].root.parameters.length).toEqual(2);
      expect(routes[1].root.parameters).toEqual([
        {
          in: 'query',
          name: 'page',
          required: true,
          schema: {
            type: 'string'
          }
        },
        {
          in: 'path',
          name: 'objectId',
          required: true,
          schema: {
            type: 'string'
          }
        }
      ]);

      expect(
        (routes[1].responses['200'] as ResponseObject).description
      ).toEqual('');
      expect(
        (routes[1].responses['200'] as ResponseObject).content[
          'application/json'
        ]
      ).toEqual({
        schema: {
          type: 'array',
          items: {
            $ref: '#/components/schemas/Foo'
          }
        }
      });
    };
  });
  describe('when custom properties are passed', () => {
    class Foo {}

    class CreateFoo {}

    @Controller('')
    class FooController {
      @ApiConsumes('application/xml')
      @Post('foos')
      @ApiBody({ type: CreateFoo })
      @ApiOperation({
        summary: 'Create foo',
        operationId: 'FooController_create2',
        description: 'Allows creating Foo item',
        tags: ['foo']
      })
      @ApiCreatedResponse({
        description: 'Newly created Foo object',
        schema: {
          type: 'object',
          additionalProperties: {
            type: 'integer',
            format: 'int32'
          }
        }
      })
      create(): Promise<Foo> {
        return Promise.resolve({});
      }

      @Version('2')
      @Get('foos/:objectId')
      @ApiParam({
        name: 'objectId',
        schema: { type: 'integer', format: 'int64', maximum: 10, minimum: 0 }
      })
      @ApiQuery({ name: 'page', type: String })
      @ApiOperation({
        summary: 'List all Foos',
        operationId: 'FooController_find2'
      })
      @ApiBody({
        schema: {
          type: 'array',
          items: {
            type: 'string',
            default: 'available',
            enum: ['available', 'pending', 'sold']
          }
        }
      })
      @ApiOkResponse({ type: [Foo] })
      find(): Promise<Foo[]> {
        return Promise.resolve([]);
      }
    }

    it('should merge implicit metadata with explicit options', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const config = new ApplicationConfig();
      config.enableVersioning({
        type: VersioningType.URI
      });
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        config,
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );

      validateRoutes(routes);
    });

    it('should merge implicit metadata with explicit options and use default operationIdFactory', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const config = new ApplicationConfig();
      config.enableVersioning({
        type: VersioningType.URI
      });
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        config,
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );

      validateRoutes(routes);
    });

    const validateRoutes = (routes: DenormalizedDoc[]) => {
      expect(routes.length).toEqual(2);

      // POST
      expect(routes[0].root.description).toEqual('Allows creating Foo item');
      expect(routes[0].root.tags).toEqual(['foo']);
      expect(routes[0].root.operationId).toEqual('FooController_create2');
      expect(routes[0].root.parameters.length).toEqual(0);
      expect(routes[0].root.requestBody).toEqual({
        required: true,
        content: {
          'application/xml': {
            schema: {
              $ref: '#/components/schemas/CreateFoo'
            }
          }
        }
      });

      expect(
        (routes[0].responses['201'] as ResponseObject).description
      ).toEqual('Newly created Foo object');
      expect(
        (routes[0].responses['201'] as ResponseObject).content[
          'application/json'
        ]
      ).toEqual({
        schema: {
          type: 'object',
          additionalProperties: {
            type: 'integer',
            format: 'int32'
          }
        }
      });

      // GET
      expect(routes[1].root.path).toEqual(
        '/globalPrefix/v2/modulePath/foos/{objectId}'
      );
      expect(routes[1].root.operationId).toEqual('FooController_find2');
      expect(routes[1].root.parameters.length).toEqual(2);
      expect(routes[1].root.parameters).toEqual([
        {
          in: 'query',
          name: 'page',
          required: true,
          schema: {
            type: 'string'
          }
        },
        {
          in: 'path',
          name: 'objectId',
          required: true,
          schema: {
            type: 'integer',
            format: 'int64',
            maximum: 10,
            minimum: 0
          }
        }
      ]);
      expect(routes[1].root.requestBody).toEqual({
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'array',
              items: {
                type: 'string',
                default: 'available',
                enum: ['available', 'pending', 'sold']
              }
            }
          }
        }
      });
      expect(
        (routes[1].responses['200'] as ResponseObject).description
      ).toEqual('');
      expect(
        (routes[1].responses['200'] as ResponseObject).content[
          'application/json'
        ]
      ).toEqual({
        schema: {
          type: 'array',
          items: {
            $ref: '#/components/schemas/Foo'
          }
        }
      });
    };
  });
  describe('when request body encoding is provided', () => {
    @Controller('')
    class FooController {
      @ApiConsumes('multipart/form-data')
      @Post('foos')
      @ApiBody({
        schema: {
          type: 'object',
          properties: {
            tags: {
              type: 'array',
              items: { type: 'string' }
            },
            payload: { type: 'string' }
          }
        },
        encoding: {
          tags: { style: 'form', explode: true },
          payload: { contentType: 'text/plain' }
        }
      })
      create(): void {}
    }

    it('should include encoding in the requestBody content', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: undefined,
          globalPrefix: undefined
        }
      );

      expect(routes.length).toEqual(1);
      expect(routes[0].root.requestBody).toEqual({
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              properties: {
                tags: {
                  type: 'array',
                  items: { type: 'string' }
                },
                payload: { type: 'string' }
              }
            },
            encoding: {
              tags: { style: 'form', explode: true },
              payload: { contentType: 'text/plain' }
            }
          }
        }
      });
    });
  });
  describe('when form-urlencoded request body encoding is provided', () => {
    @Controller('')
    class FooController {
      @ApiConsumes('application/x-www-form-urlencoded')
      @Post('foos')
      @ApiBody({
        schema: {
          type: 'object',
          properties: {
            filters: {
              type: 'array',
              items: { type: 'string' }
            },
            payload: { type: 'string' }
          }
        },
        encoding: {
          filters: { style: 'form', explode: true },
          payload: {
            contentType: 'application/json',
            headers: {
              'x-payload-type': {
                schema: { type: 'string' }
              }
            }
          }
        }
      })
      create(): void {}
    }

    it('should include encoding for x-www-form-urlencoded content', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: undefined,
          globalPrefix: undefined
        }
      );

      expect(routes.length).toEqual(1);
      expect(routes[0].root.requestBody).toEqual({
        required: true,
        content: {
          'application/x-www-form-urlencoded': {
            schema: {
              type: 'object',
              properties: {
                filters: {
                  type: 'array',
                  items: { type: 'string' }
                },
                payload: { type: 'string' }
              }
            },
            encoding: {
              filters: { style: 'form', explode: true },
              payload: {
                contentType: 'application/json',
                headers: {
                  'x-payload-type': {
                    schema: { type: 'string' }
                  }
                }
              }
            }
          }
        }
      });
    });
  });
  describe('when enum is used', () => {
    enum ParamEnum {
      A = 'a',
      B = 'b',
      C = 'c'
    }

    enum QueryEnum {
      D = 1,
      E,
      F = (() => 3)()
    }

    class Foo {}

    @Controller({ path: '', version: '3' })
    class FooController {
      @Get('foos/:objectId')
      @ApiParam({
        name: 'objectId',
        enum: ParamEnum
      })
      @ApiQuery({ name: 'order', enum: QueryEnum })
      @ApiQuery({ name: 'page', enum: ['d', 'e', 'f'], isArray: true })
      find(@Param('objectId') objectId: ParamEnum): Promise<Foo[]> {
        return Promise.resolve([]);
      }
    }

    @Controller('')
    class Foo2Controller {
      @Get('foos/:objectId')
      @ApiParam({
        name: 'objectId',
        enum: ParamEnum
      })
      @ApiQuery({ name: 'order', enum: QueryEnum })
      @ApiQuery({ name: 'page', enum: ['d', 'e', 'f'] })
      find(
        @Param('objectId') objectId: ParamEnum,
        @Query('order') order: QueryEnum,
        @Query('page') page: 'd' | 'e' | 'f'
      ): Promise<Foo[]> {
        return Promise.resolve([]);
      }
    }

    @Controller('')
    class BarController {
      @Get('bars/:objectId')
      @ApiParam({
        name: 'objectId',
        enum: ParamEnum,
        enumName: 'ParamEnum'
      })
      @ApiQuery({ name: 'order', enum: QueryEnum, enumName: 'QueryEnum' })
      @ApiQuery({
        name: 'page',
        enum: QueryEnum,
        enumName: 'QueryEnum',
        isArray: true
      })
      findBar(
        @Param('objectId') objectId: ParamEnum,
        @Query('order') order: QueryEnum,
        @Query('page') page: QueryEnum[]
      ): Promise<Foo> {
        return Promise.resolve(null);
      }
    }

    @Controller('')
    class Bar2Controller {
      @Get('bars/:objectId')
      @ApiParam({
        name: 'objectId',
        enum: [1, 2, 3],
        enumName: 'NumberEnum'
      })
      findBar(@Param('objectId') objectId: number): Promise<Foo> {
        return Promise.resolve(null);
      }
    }

    it('should properly define enums', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const config = new ApplicationConfig();
      config.enableVersioning({
        type: VersioningType.URI
      });
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        config,
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );

      expect(routes[0].root.path).toEqual(
        '/globalPrefix/v3/modulePath/foos/{objectId}'
      );
      expect(routes[0].root.parameters).toEqual([
        {
          in: 'path',
          name: 'objectId',
          required: true,
          schema: {
            type: 'string',
            enum: ['a', 'b', 'c']
          }
        },
        {
          in: 'query',
          name: 'page',
          required: true,
          schema: {
            items: {
              type: 'string',
              enum: ['d', 'e', 'f']
            },
            type: 'array'
          }
        },
        {
          in: 'query',
          name: 'order',
          required: true,
          schema: {
            type: 'number',
            enum: [1, 2, 3]
          }
        }
      ]);
    });

    it('should properly define enum and not add isArray prop to params', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new Foo2Controller(),
          metatype: Foo2Controller
        } as InstanceWrapper<Foo2Controller>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes[0].root.parameters).toEqual([
        {
          in: 'path',
          name: 'objectId',
          required: true,
          schema: {
            type: 'string',
            enum: ['a', 'b', 'c']
          }
        },
        {
          in: 'query',
          name: 'page',
          required: true,
          schema: {
            type: 'string',
            enum: ['d', 'e', 'f']
          }
        },
        {
          in: 'query',
          name: 'order',
          required: true,
          schema: {
            type: 'number',
            enum: [1, 2, 3]
          }
        }
      ]);
    });

    it('should properly define enum as schema with lazy function', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new BarController(),
          metatype: BarController
        } as InstanceWrapper<BarController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );

      expect(routes[0].root.parameters).toEqual([
        {
          in: 'path',
          name: 'objectId',
          required: true,
          schema: {
            $ref: '#/components/schemas/ParamEnum'
          }
        },
        {
          in: 'query',
          name: 'page',
          required: true,
          schema: {
            type: 'array',
            items: {
              $ref: '#/components/schemas/QueryEnum'
            }
          }
        },
        {
          in: 'query',
          name: 'order',
          required: true,
          schema: {
            $ref: '#/components/schemas/QueryEnum'
          }
        }
      ]);
    });

    it('should properly define number enum as schema', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);

      const schema = explorer.getSchemas();
      const routes = explorer.exploreController(
        {
          instance: new Bar2Controller(),
          metatype: Bar2Controller
        } as InstanceWrapper<Bar2Controller>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );

      expect(schema.NumberEnum).toEqual({ type: 'number', enum: [1, 2, 3] });
      expect(routes[0].root.parameters).toEqual([
        {
          in: 'path',
          name: 'objectId',
          required: true,
          schema: {
            $ref: '#/components/schemas/NumberEnum'
          }
        }
      ]);
    });

    it('should generate enum schema on second document generation (multi-doc regression)', () => {
      // Reproduce issue #2182: enum schema missing in second specification.
      // The bug was that createEnumParam mutated the Reflect metadata object
      // by overwriting param.schema with { $ref }, so on the second call the
      // original enum values (stored in param.schema.enum) were gone.

      @Controller('')
      class MultiDocController {
        @Get('items')
        @ApiQuery({ name: 'color', enum: QueryEnum, enumName: 'QueryEnum' })
        findItems(): Promise<void> {
          return Promise.resolve();
        }
      }

      const config = new ApplicationConfig();

      // First document generation
      const explorer1 = new SwaggerExplorer(schemaObjectFactory);
      explorer1.exploreController(
        {
          instance: new MultiDocController(),
          metatype: MultiDocController
        } as InstanceWrapper<MultiDocController>,
        config,
        { modulePath: '', globalPrefix: '' }
      );
      const schemas1 = explorer1.getSchemas();

      // Second document generation — must produce the same enum schema
      const explorer2 = new SwaggerExplorer(schemaObjectFactory);
      explorer2.exploreController(
        {
          instance: new MultiDocController(),
          metatype: MultiDocController
        } as InstanceWrapper<MultiDocController>,
        config,
        { modulePath: '', globalPrefix: '' }
      );
      const schemas2 = explorer2.getSchemas();

      // Both documents must contain a fully-populated enum schema
      expect(schemas1['QueryEnum']).toBeDefined();
      expect(schemas1['QueryEnum'].enum).toEqual([1, 2, 3]);

      expect(schemas2['QueryEnum']).toBeDefined();
      expect(schemas2['QueryEnum'].enum).toEqual([1, 2, 3]);
    });

    it('should keep a declared integer type of numeric enum values', () => {
      class CreateTicketDto {
        @ApiProperty({ enum: [1, 2, 3], type: 'integer', isArray: true })
        priorities: number[];

        @ApiProperty({ enum: () => [1, 2], type: 'integer', isArray: true })
        levels: number[];
      }

      @Controller('')
      class TicketsController {
        @Post('tickets/:level')
        @ApiParam({ name: 'level', enum: [1, 2, 3], type: 'integer' })
        @ApiQuery({ name: 'page', enum: [1, 2, 3], type: 'integer' })
        @ApiQuery({
          name: 'pages',
          enum: [1, 2, 3],
          type: 'integer',
          isArray: true
        })
        @ApiHeader({
          name: 'x-version',
          enum: [1, 2],
          schema: { type: 'integer' }
        })
        create(@Body() dto: CreateTicketDto): Promise<void> {
          return Promise.resolve();
        }
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new TicketsController(),
          metatype: TicketsController
        } as InstanceWrapper<TicketsController>,
        new ApplicationConfig(),
        { modulePath: '', globalPrefix: '' }
      );
      const schemas = Object.fromEntries(
        (routes[0].root.parameters as any[])
          .filter((param) => param.in !== 'body')
          .map((param) => [param.name, param.schema])
      );

      expect(schemas.level).toEqual({ type: 'integer', enum: [1, 2, 3] });
      expect(schemas.page).toEqual({ type: 'integer', enum: [1, 2, 3] });
      expect(schemas.pages).toEqual({
        type: 'array',
        items: { type: 'integer', enum: [1, 2, 3] }
      });
      expect(schemas['x-version']).toEqual({ type: 'integer', enum: [1, 2] });
      expect(
        (explorer.getSchemas().CreateTicketDto.properties as any).priorities
      ).toEqual({
        type: 'array',
        items: { type: 'integer', enum: [1, 2, 3] }
      });
      expect(
        (explorer.getSchemas().CreateTicketDto.properties as any).levels
      ).toEqual({
        type: 'array',
        items: { type: 'integer', enum: [1, 2] }
      });
    });
  });

  describe('when headers are defined', () => {
    class Foo {}

    @ApiHeader({
      name: 'Authorization',
      description: 'auth token',
      schema: {
        default: 'default token'
      }
    })
    @Controller('')
    class FooController {
      @ApiHeader({
        name: 'X-Rate-Limit',
        description: 'calls per hour allowed by the user'
      })
      @Get('foos/:objectId')
      find(): Promise<Foo[]> {
        return Promise.resolve([]);
      }

      @Post('foos')
      create(): Promise<any> {
        return Promise.resolve();
      }

      @ApiHeader({
        name: 'X-API-Version',
        description: 'API version',
        example: '2025-05-16'
      })
      @Get('foos')
      find2(): Promise<Foo[]> {
        return Promise.resolve([]);
      }
    }

    it('should properly define headers', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );

      expect(routes[0].root.parameters).toEqual([
        {
          description: 'auth token',
          name: 'Authorization',
          in: 'header',
          schema: {
            default: 'default token',
            type: 'string'
          }
        },
        {
          description: 'calls per hour allowed by the user',
          name: 'X-Rate-Limit',
          in: 'header',
          schema: {
            type: 'string'
          }
        }
      ]);
      expect(routes[1].root.parameters).toEqual([
        {
          description: 'auth token',
          name: 'Authorization',
          in: 'header',
          schema: {
            default: 'default token',
            type: 'string'
          }
        }
      ]);
      expect(routes[2].root.parameters).toEqual([
        {
          description: 'auth token',
          name: 'Authorization',
          in: 'header',
          schema: {
            default: 'default token',
            type: 'string'
          }
        },
        {
          description: 'API version',
          name: 'X-API-Version',
          in: 'header',
          schema: {
            type: 'string',
            example: '2025-05-16'
          }
        }
      ]);
    });
  });

  describe('should include extra models', () => {
    class ExtraModel {
      @ApiProperty()
      p1: string;
    }

    class ExtraModel2 {
      @ApiProperty()
      p2: string;
    }

    it('when multiple decorators is used on controller', () => {
      @Controller()
      @ApiExtraModels(ExtraModel)
      @ApiExtraModels(ExtraModel2)
      class FooController {
        @Get()
        find() {
          return true;
        }
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      const schemas = explorer.getSchemas();

      expect(schemas.ExtraModel2).toBeDefined();
      expect(schemas.ExtraModel).toBeDefined();
    });

    it('when multiple decorators is used on controller`s method', () => {
      @Controller()
      class FooController {
        @Get()
        @ApiExtraModels(ExtraModel)
        @ApiExtraModels(ExtraModel2)
        find() {
          return true;
        }
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      const schemas = explorer.getSchemas();

      expect(schemas.ExtraModel2).toBeDefined();
      expect(schemas.ExtraModel).toBeDefined();
    });
  });

  describe('when callbacks have a request body', () => {
    class OrderEvent {
      @ApiProperty()
      orderId: string;
    }

    it('should add the callback request body model to the schemas', () => {
      @Controller('orders')
      class OrdersController {
        @ApiCallbacks({
          name: 'orderCreated',
          callbackUrl: '{$request.body#/callbackUrl}',
          method: 'post',
          requestBody: { type: OrderEvent },
          expectedResponse: { status: 200 }
        })
        @Post()
        create() {}
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new OrdersController(),
          metatype: OrdersController
        } as InstanceWrapper<OrdersController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(explorer.getSchemas().OrderEvent).toEqual({
        type: 'object',
        properties: { orderId: { type: 'string' } },
        required: ['orderId']
      });
      expect(
        routes[0].callbacks.orderCreated['{$request.body#/callbackUrl}'].post
          .requestBody
      ).toEqual({
        required: true,
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/OrderEvent' }
          }
        }
      });
    });

    it('should not add a schema for a built-in callback request body type', () => {
      @Controller('orders')
      class OrdersController {
        @ApiCallbacks({
          name: 'orderCreated',
          callbackUrl: '{$request.body#/callbackUrl}',
          method: 'post',
          requestBody: { type: String },
          expectedResponse: { status: 200 }
        })
        @Post()
        create() {}
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      explorer.exploreController(
        {
          instance: new OrdersController(),
          metatype: OrdersController
        } as InstanceWrapper<OrdersController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(explorer.getSchemas()).toEqual({});
    });

    it('should document a built-in callback request body type inline', () => {
      @Controller('orders')
      class OrdersController {
        @ApiCallbacks(
          {
            name: 'orderCreated',
            callbackUrl: '{$request.body#/callbackUrl}',
            method: 'post',
            requestBody: { type: String },
            expectedResponse: { status: 200 }
          },
          {
            name: 'ordersCreated',
            callbackUrl: '{$request.body#/callbackUrl}',
            method: 'post',
            requestBody: { type: [String] },
            expectedResponse: { status: 200 }
          },
          {
            name: 'orderDue',
            callbackUrl: '{$request.body#/callbackUrl}',
            method: 'post',
            requestBody: { type: Date },
            expectedResponse: { status: 200 }
          },
          {
            name: 'orderEvent',
            callbackUrl: '{$request.body#/callbackUrl}',
            method: 'post',
            requestBody: { type: 'OrderEvent' },
            expectedResponse: { status: 200 }
          },
          {
            name: 'orderEvents',
            callbackUrl: '{$request.body#/callbackUrl}',
            method: 'post',
            requestBody: { type: [OrderEvent] },
            expectedResponse: { status: 200 }
          }
        )
        @Post()
        create() {}
      }

      const routes = new SwaggerExplorer(schemaObjectFactory).exploreController(
        {
          instance: new OrdersController(),
          metatype: OrdersController
        } as InstanceWrapper<OrdersController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      const callback = (schema: SchemaObject | ReferenceObject) => ({
        '{$request.body#/callbackUrl}': {
          post: {
            requestBody: {
              required: true,
              content: { 'application/json': { schema } }
            },
            responses: {
              200: {
                description:
                  'Your server returns this code if it accepts the callback'
              }
            }
          }
        }
      });

      expect(routes[0].callbacks).toEqual({
        orderCreated: callback({ type: 'string' }),
        ordersCreated: callback({
          type: 'array',
          items: { type: 'string' }
        }),
        orderDue: callback({ type: 'string', format: 'date-time' }),
        orderEvent: callback({ $ref: '#/components/schemas/OrderEvent' }),
        orderEvents: callback({
          type: 'array',
          items: { $ref: '#/components/schemas/OrderEvent' }
        })
      });
    });

    it('should keep distinct paths and methods in one named callback', () => {
      const successUrl = '{$request.body#/successUrl}';
      const failureUrl = '{$request.body#/failureUrl}';

      @Controller('subscriptions')
      class SubscriptionsController {
        @ApiCallbacks(
          {
            name: 'orderChanged',
            callbackUrl: successUrl,
            method: 'post',
            requestBody: { type: OrderEvent },
            expectedResponse: { status: 201 }
          },
          {
            name: 'orderChanged',
            callbackUrl: failureUrl,
            method: 'post',
            requestBody: { type: String },
            expectedResponse: { status: 202 }
          },
          {
            name: 'orderChanged',
            callbackUrl: successUrl,
            method: 'put',
            requestBody: { type: OrderEvent },
            expectedResponse: { status: 204 }
          }
        )
        @Post()
        subscribe() {}
      }

      const [route] = new SwaggerExplorer(
        schemaObjectFactory
      ).exploreController(
        {
          instance: new SubscriptionsController(),
          metatype: SubscriptionsController
        } as InstanceWrapper<SubscriptionsController>,
        new ApplicationConfig(),
        {}
      );

      expect(route.callbacks.orderChanged).toMatchObject({
        [successUrl]: {
          post: { responses: { 201: { description: expect.any(String) } } },
          put: { responses: { 204: { description: expect.any(String) } } }
        },
        [failureUrl]: {
          post: { responses: { 202: { description: expect.any(String) } } }
        }
      });
    });

    it('should explore class-level callbacks and merge with method-level callbacks', () => {
      class ClassCallbackEvent {
        @ApiProperty()
        id: string;
      }

      class MethodCallbackEvent {
        @ApiProperty()
        status: string;
      }

      @ApiCallbacks({
        name: 'orderUpdated',
        callbackUrl: '{$request.body#/callbackUrl}',
        method: 'post',
        requestBody: { type: ClassCallbackEvent },
        expectedResponse: { status: 200 }
      })
      @Controller('orders')
      class OrdersController {
        @Get()
        findAll() {}

        @ApiCallbacks({
          name: 'orderCreated',
          callbackUrl: '{$request.body#/createdUrl}',
          method: 'post',
          requestBody: { type: MethodCallbackEvent },
          expectedResponse: { status: 201 }
        })
        @Post()
        create() {}
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new OrdersController(),
          metatype: OrdersController
        } as InstanceWrapper<OrdersController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(explorer.getSchemas().ClassCallbackEvent).toEqual({
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id']
      });
      expect(explorer.getSchemas().MethodCallbackEvent).toEqual({
        type: 'object',
        properties: { status: { type: 'string' } },
        required: ['status']
      });

      const getRoute = routes.find((r) => r.root.method === 'get');
      const postRoute = routes.find((r) => r.root.method === 'post');

      expect(Object.keys(getRoute.callbacks)).toEqual(['orderUpdated']);
      expect(Object.keys(postRoute.callbacks).sort()).toEqual([
        'orderCreated',
        'orderUpdated'
      ]);
    });
  });

  describe('when a controller is excluded', () => {
    class Foo {}

    @ApiExcludeController()
    @Controller('')
    class FooController {
      @Get('foos/:objectId')
      find(): Promise<Foo[]> {
        return Promise.resolve([]);
      }

      @Post('foos')
      create(): Promise<any> {
        return Promise.resolve();
      }
    }

    it('should correctly define controller exclusion', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes).toHaveLength(0);
    });

    it('should exclude a derived controller when the base is not excluded', () => {
      @ApiExcludeController(false)
      @Controller('')
      class BaseController {
        @Get('base')
        findBase(): Promise<Foo[]> {
          return Promise.resolve([]);
        }
      }

      @ApiExcludeController()
      @Controller('')
      class DerivedController extends BaseController {
        @Get('derived')
        findDerived(): Promise<Foo[]> {
          return Promise.resolve([]);
        }
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new DerivedController(),
          metatype: DerivedController
        } as InstanceWrapper<DerivedController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes).toHaveLength(0);
    });

    it('should include a derived controller that opts out of an inherited exclusion', () => {
      @ApiExcludeController()
      @Controller('')
      class BaseController {
        @Get('base')
        findBase(): Promise<Foo[]> {
          return Promise.resolve([]);
        }
      }

      @ApiExcludeController(false)
      @Controller('')
      class DerivedController extends BaseController {
        @Get('derived')
        findDerived(): Promise<Foo[]> {
          return Promise.resolve([]);
        }
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new DerivedController(),
          metatype: DerivedController
        } as InstanceWrapper<DerivedController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes).toHaveLength(2);
    });
  });

  describe('when defaultVersion is defined', () => {
    let explorer: SwaggerExplorer;
    let config: ApplicationConfig;

    describe('and controller/route versions are defined', () => {
      const CONTROLLER_VERSION: VersionValue = '1';
      const METHOD_VERSION: VersionValue = '2';
      const CONTROLLER_MULTIPLE_VERSIONS: VersionValue = ['3', '4'];
      const CONTROLLER_MULTIPLE_VERSIONS_NEUTRAL: VersionValue = [
        '5',
        VERSION_NEUTRAL
      ];

      @Controller({ path: 'with-version', version: CONTROLLER_VERSION })
      class WithVersionController {
        @Get()
        foo(): void {}

        @Version(METHOD_VERSION)
        @Get()
        bar(): void {}
      }

      @Controller({
        path: 'with-multiple-version',
        version: CONTROLLER_MULTIPLE_VERSIONS
      })
      class WithMultipleVersionsController {
        @Get()
        foo(): void {}
      }

      @Controller({
        path: 'with-multiple-version-neutral',
        version: CONTROLLER_MULTIPLE_VERSIONS_NEUTRAL
      })
      class WithMultipleVersionsNeutralController {
        @Get()
        foo(): void {}
      }

      beforeAll(() => {
        explorer = new SwaggerExplorer(schemaObjectFactory);

        config = new ApplicationConfig();
        config.enableVersioning({
          type: VersioningType.URI,
          defaultVersion: 'THIS_SHOULD_NOT_APPEAR_ANYWHERE'
        });
      });

      describe('and using the default operationIdFactory', () => {
        it('should use controller version defined', () => {
          const routes = explorer.exploreController(
            {
              instance: new WithVersionController(),
              metatype: WithVersionController
            } as InstanceWrapper<WithVersionController>,
            config,
            {
              modulePath: 'modulePath',
              globalPrefix: 'globalPrefix'
            }
          );

          expect(routes[0].root.path).toEqual(
            `/globalPrefix/v${CONTROLLER_VERSION}/modulePath/with-version`
          );
          expect(routes[0].root.operationId).toEqual(
            `WithVersionController_foo_v1`
          );
        });

        it('should use route version defined', () => {
          const routes = explorer.exploreController(
            {
              instance: new WithVersionController(),
              metatype: WithVersionController
            } as InstanceWrapper<WithVersionController>,
            config,
            {
              modulePath: 'modulePath',
              globalPrefix: 'globalPrefix'
            }
          );

          expect(routes[1].root.path).toEqual(
            `/globalPrefix/v${METHOD_VERSION}/modulePath/with-version`
          );
          expect(routes[1].root.operationId).toEqual(
            `WithVersionController_bar_v2`
          );
        });

        it('should use multiple versions defined', () => {
          const routes = explorer.exploreController(
            {
              instance: new WithMultipleVersionsController(),
              metatype: WithMultipleVersionsController
            } as InstanceWrapper<WithMultipleVersionsController>,
            config,
            {
              modulePath: 'modulePath',
              globalPrefix: 'globalPrefix'
            }
          );

          expect(routes[0].root.path).toEqual(
            `/globalPrefix/v${
              CONTROLLER_MULTIPLE_VERSIONS[0] as string
            }/modulePath/with-multiple-version`
          );
          expect(routes[0].root.operationId).toEqual(
            `WithMultipleVersionsController_foo_v3`
          );
          expect(routes[1].root.path).toEqual(
            `/globalPrefix/v${
              CONTROLLER_MULTIPLE_VERSIONS[1] as string
            }/modulePath/with-multiple-version`
          );
          expect(routes[1].root.operationId).toEqual(
            `WithMultipleVersionsController_foo_v4`
          );
        });

        it('should use multiple versions with neutral defined', () => {
          const routes = explorer.exploreController(
            {
              instance: new WithMultipleVersionsNeutralController(),
              metatype: WithMultipleVersionsNeutralController
            } as InstanceWrapper<WithMultipleVersionsNeutralController>,
            config,
            { modulePath: 'modulePath', globalPrefix: 'globalPrefix' }
          );

          expect(routes[0].root.path).toEqual(
            `/globalPrefix/v${
              CONTROLLER_MULTIPLE_VERSIONS_NEUTRAL[0] as string
            }/modulePath/with-multiple-version-neutral`
          );
          expect(routes[0].root.operationId).toEqual(
            `WithMultipleVersionsNeutralController_foo[0]_v5`
          );

          expect(routes[1].root.path).toEqual(
            `/globalPrefix/modulePath/with-multiple-version-neutral`
          );
          expect(routes[1].root.operationId).toEqual(
            `WithMultipleVersionsNeutralController_foo[1]`
          );
        });
      });

      describe('and has an operationIdFactory that uses the method version', () => {
        it('should use controller version defined', () => {
          const routes = explorer.exploreController(
            {
              instance: new WithVersionController(),
              metatype: WithVersionController
            } as InstanceWrapper<WithVersionController>,
            config,
            {
              modulePath: 'modulePath',
              globalPrefix: 'globalPrefix',
              operationIdFactory:
                controllerKeyMethodKeyVersionKeyOperationIdFactory
            }
          );

          expect(routes[0].root.path).toEqual(
            `/globalPrefix/v${CONTROLLER_VERSION}/modulePath/with-version`
          );
          expect(routes[0].root.operationId).toEqual(
            `WithVersionController.foo.v${CONTROLLER_VERSION}`
          );
        });

        it('should use route version defined', () => {
          const routes = explorer.exploreController(
            {
              instance: new WithVersionController(),
              metatype: WithVersionController
            } as InstanceWrapper<WithVersionController>,
            config,
            {
              modulePath: 'modulePath',
              globalPrefix: 'globalPrefix',
              operationIdFactory:
                controllerKeyMethodKeyVersionKeyOperationIdFactory
            }
          );

          expect(routes[1].root.path).toEqual(
            `/globalPrefix/v${METHOD_VERSION}/modulePath/with-version`
          );
          expect(routes[1].root.operationId).toEqual(
            `WithVersionController.bar.v${METHOD_VERSION}`
          );
        });

        it('should use multiple versions defined', () => {
          const routes = explorer.exploreController(
            {
              instance: new WithMultipleVersionsController(),
              metatype: WithMultipleVersionsController
            } as InstanceWrapper<WithMultipleVersionsController>,
            config,
            {
              modulePath: 'modulePath',
              globalPrefix: 'globalPrefix',
              operationIdFactory:
                controllerKeyMethodKeyVersionKeyOperationIdFactory
            }
          );

          expect(routes[0].root.path).toEqual(
            `/globalPrefix/v${
              CONTROLLER_MULTIPLE_VERSIONS[0] as string
            }/modulePath/with-multiple-version`
          );
          expect(routes[0].root.operationId).toEqual(
            `WithMultipleVersionsController.foo.v${
              CONTROLLER_MULTIPLE_VERSIONS[0] as string
            }`
          );
          expect(routes[1].root.path).toEqual(
            `/globalPrefix/v${
              CONTROLLER_MULTIPLE_VERSIONS[1] as string
            }/modulePath/with-multiple-version`
          );
          expect(routes[1].root.operationId).toEqual(
            `WithMultipleVersionsController.foo.v${
              CONTROLLER_MULTIPLE_VERSIONS[1] as string
            }`
          );
        });

        it('should use multiple versions with neutral defined', () => {
          const routes = explorer.exploreController(
            {
              instance: new WithMultipleVersionsNeutralController(),
              metatype: WithMultipleVersionsNeutralController
            } as InstanceWrapper<WithMultipleVersionsNeutralController>,
            config,
            {
              modulePath: 'modulePath',
              globalPrefix: 'globalPrefix',
              operationIdFactory:
                controllerKeyMethodKeyVersionKeyOperationIdFactory
            }
          );

          expect(routes[0].root.path).toEqual(
            `/globalPrefix/v${
              CONTROLLER_MULTIPLE_VERSIONS_NEUTRAL[0] as string
            }/modulePath/with-multiple-version-neutral`
          );
          expect(routes[0].root.operationId).toEqual(
            `WithMultipleVersionsNeutralController.foo[0].v${
              CONTROLLER_MULTIPLE_VERSIONS_NEUTRAL[0] as string
            }`
          );
          expect(routes[1].root.path).toEqual(
            `/globalPrefix/modulePath/with-multiple-version-neutral`
          );
          expect(routes[1].root.operationId).toEqual(
            `WithMultipleVersionsNeutralController.foo[1]`
          );
        });
      });

      it('should use controller version defined', () => {
        const routes = explorer.exploreController(
          {
            instance: new WithVersionController(),
            metatype: WithVersionController
          } as InstanceWrapper<WithVersionController>,
          config,
          { modulePath: 'modulePath', globalPrefix: 'globalPrefix' }
        );

        expect(routes[0].root.path).toEqual(
          `/globalPrefix/v${CONTROLLER_VERSION}/modulePath/with-version`
        );
      });

      it('should use route version defined', () => {
        const routes = explorer.exploreController(
          {
            instance: new WithVersionController(),
            metatype: WithVersionController
          } as InstanceWrapper<WithVersionController>,
          config,
          {
            modulePath: 'modulePath',
            globalPrefix: 'globalPrefix'
          }
        );

        expect(routes[1].root.path).toEqual(
          `/globalPrefix/v${METHOD_VERSION}/modulePath/with-version`
        );
      });

      it('should use multiple versions defined', () => {
        const routes = explorer.exploreController(
          {
            instance: new WithMultipleVersionsController(),
            metatype: WithMultipleVersionsController
          } as InstanceWrapper<WithMultipleVersionsController>,
          config,
          { modulePath: 'modulePath', globalPrefix: 'globalPrefix' }
        );

        expect(routes[0].root.path).toEqual(
          `/globalPrefix/v${
            CONTROLLER_MULTIPLE_VERSIONS[0] as string
          }/modulePath/with-multiple-version`
        );
        expect(routes[1].root.path).toEqual(
          `/globalPrefix/v${
            CONTROLLER_MULTIPLE_VERSIONS[1] as string
          }/modulePath/with-multiple-version`
        );
      });
    });

    describe('and controller/route versions are not defined', () => {
      const DEFAULT_VERSION: VersionValue = '1';

      @Controller('with-multiple-version')
      class WithoutVersionsController {
        @Get()
        foo(): void {}
      }

      it('should use the global default version ', () => {
        const explorer = new SwaggerExplorer(schemaObjectFactory);
        const config = new ApplicationConfig();
        config.enableVersioning({
          type: VersioningType.URI,
          defaultVersion: DEFAULT_VERSION
        });
        const routes = explorer.exploreController(
          {
            instance: new WithoutVersionsController(),
            metatype: WithoutVersionsController
          } as InstanceWrapper<WithoutVersionsController>,
          config,
          { modulePath: 'modulePath', globalPrefix: 'globalPrefix' }
        );

        expect(routes[0].root.path).toEqual(
          `/globalPrefix/v${DEFAULT_VERSION}/modulePath/with-multiple-version`
        );
      });
    });
  });

  describe('when multiple versions are defined', () => {
    let explorer: SwaggerExplorer;
    let config: ApplicationConfig;

    describe('and controller versions are defined', () => {
      const CONTROLLER_MULTIPLE_VERSIONS: VersionValue = ['2', VERSION_NEUTRAL];

      class BarBodyDto {
        name: string;
      }
      @Controller({
        path: 'with-multiple-version',
        version: CONTROLLER_MULTIPLE_VERSIONS
      })
      class WithMultipleVersionsController {
        @Get()
        foo(): void {}

        @Post()
        bar(@Body() body: BarBodyDto): BarBodyDto {
          return body;
        }
      }

      beforeAll(() => {
        explorer = new SwaggerExplorer(schemaObjectFactory);

        config = new ApplicationConfig();
        config.enableVersioning({
          type: VersioningType.URI,
          defaultVersion: VERSION_NEUTRAL
        });
      });

      it('should use multiple versions', () => {
        const routes = explorer.exploreController(
          {
            instance: new WithMultipleVersionsController(),
            metatype: WithMultipleVersionsController
          } as InstanceWrapper<WithMultipleVersionsController>,
          config,
          { modulePath: 'modulePath', globalPrefix: 'globalPrefix' }
        );

        expect(routes[0].root.path).toEqual(
          `/globalPrefix/v${
            CONTROLLER_MULTIPLE_VERSIONS[0] as string
          }/modulePath/with-multiple-version`
        );
        expect(routes[1].root.path).toEqual(
          `/globalPrefix/modulePath/with-multiple-version`
        );
      });

      it('should have the requestBody in each version of POST route', () => {
        const routes = explorer.exploreController(
          {
            instance: new WithMultipleVersionsController(),
            metatype: WithMultipleVersionsController
          } as InstanceWrapper<WithMultipleVersionsController>,
          config,
          { modulePath: 'modulePath', globalPrefix: 'globalPrefix' }
        );
        const postRoutes = routes.filter(
          (route) => route.root?.method === 'post'
        );

        expect(postRoutes[0].root.requestBody).toBeDefined();
        expect(postRoutes[1].root.requestBody).toBeDefined();
      });
    });
  });

  describe('when @All(...) is used', () => {
    @Controller('')
    class AllController {
      @All('*')
      all(): Promise<void> {
        return Promise.resolve();
      }
    }

    it('should create route for every method', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new AllController(),
          metatype: AllController
        } as InstanceWrapper<AllController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );

      expect(routes.length).toEqual(9);
      expect(
        [
          'get',
          'post',
          'put',
          'delete',
          'patch',
          'options',
          'head',
          'search',
          'query'
        ].every((method) =>
          routes.find((route) => route.root.method === method)
        )
      ).toBe(true);
      expect(routes.find((route) => route.root.method === 'all')).toBe(
        undefined
      );
      // check if all routes are equal except for method
      expect(
        routes.filter(
          (v, i, a) =>
            a.findIndex((v2) =>
              ['path', 'parameter'].every((k) => v2[k] === v[k])
            ) === i
        ).length
      ).toEqual(1);
    });

    it('should give every path and version its own operation ids', () => {
      @Controller('proxy')
      class AllAliasesController {
        @All(['a', 'b'])
        forward(): void {}

        @Version(['1', '2'])
        @All('versioned')
        forwardVersioned(): void {}
      }

      const config = new ApplicationConfig();
      config.enableVersioning({ type: VersioningType.URI });
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new AllAliasesController(),
          metatype: AllAliasesController
        } as InstanceWrapper<AllAliasesController>,
        config,
        { modulePath: undefined, globalPrefix: undefined }
      );

      const operationIds = routes
        .filter((route) => route.root.method === 'get')
        .map((route) => [route.root.path, route.root.operationId]);
      expect(operationIds).toEqual([
        ['/proxy/a', 'AllAliasesController_forward[0]_get'],
        ['/proxy/b', 'AllAliasesController_forward[1]_get'],
        ['/v1/proxy/versioned', 'AllAliasesController_forwardVersioned_v1_get'],
        ['/v2/proxy/versioned', 'AllAliasesController_forwardVersioned_v2_get']
      ]);
    });

    it('should keep the operation ids of routes that do not collide', () => {
      @Controller('proxy')
      class AllSingleRouteController {
        @Version('1')
        @All('versioned')
        forwardVersioned(): void {}

        @All('default')
        forwardDefault(): void {}
      }

      const exploreGetOperationIds = (versioning: VersioningOptions) => {
        const config = new ApplicationConfig();
        config.enableVersioning(versioning);
        const explorer = new SwaggerExplorer(schemaObjectFactory);
        return explorer
          .exploreController(
            {
              instance: new AllSingleRouteController(),
              metatype: AllSingleRouteController
            } as InstanceWrapper<AllSingleRouteController>,
            config,
            { modulePath: undefined, globalPrefix: undefined }
          )
          .filter((route) => route.root.method === 'get')
          .map((route) => [route.root.path, route.root.operationId]);
      };

      expect(
        exploreGetOperationIds({
          type: VersioningType.URI,
          defaultVersion: '1'
        })
      ).toEqual([
        [
          '/v1/proxy/versioned',
          'AllSingleRouteController_forwardVersioned_get'
        ],
        ['/v1/proxy/default', 'AllSingleRouteController_forwardDefault_get']
      ]);
      expect(
        exploreGetOperationIds({
          type: VersioningType.HEADER,
          header: 'version',
          defaultVersion: '1'
        })
      ).toEqual([
        ['/proxy/versioned', 'AllSingleRouteController_forwardVersioned_get'],
        ['/proxy/default', 'AllSingleRouteController_forwardDefault_get']
      ]);
    });
  });

  describe('when the HTTP QUERY method is used', () => {
    class FooFilterDto {
      @ApiProperty()
      name: string;
    }

    class FilteredFoo {}

    @Controller('foos')
    class QueryMethodController {
      @RequestMapping({ path: 'filtered', method: RequestMethod.QUERY })
      @ApiOkResponse({ type: [FilteredFoo] })
      getFiltered(@Body() filters: FooFilterDto): Promise<FilteredFoo[]> {
        return Promise.resolve([]);
      }
    }

    it('should expose the operation under the "query" method with a requestBody', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new QueryMethodController(),
          metatype: QueryMethodController
        } as InstanceWrapper<QueryMethodController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );

      expect(routes.length).toEqual(1);
      expect(routes[0].root.method).toEqual('query');
      expect(routes[0].root.path).toEqual(
        '/globalPrefix/modulePath/foos/filtered'
      );
      expect(routes[0].root.requestBody).toEqual({
        required: true,
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/FooFilterDto'
            }
          }
        }
      });
      expect(routes[0].responses['200']).toBeDefined();
    });
  });

  describe('when @Redirect() is used', () => {
    @Controller('links')
    class RedirectController {
      @Get('docs')
      @Redirect('https://docs.nestjs.com')
      docs() {}

      @Get('moved')
      @Redirect('/new', HttpStatus.MOVED_PERMANENTLY)
      moved() {}

      @Post('login')
      @HttpCode(HttpStatus.OK)
      @Redirect('/home', HttpStatus.SEE_OTHER)
      login() {}
    }

    it('should document the status code of the redirect', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new RedirectController(),
          metatype: RedirectController
        } as InstanceWrapper<RedirectController>,
        new ApplicationConfig(),
        { modulePath: 'modulePath', globalPrefix: 'globalPrefix' }
      );

      expect(routes.map((route) => Object.keys(route.responses))).toEqual([
        ['302'],
        ['301'],
        ['303']
      ]);
    });
  });

  describe('when custom schema names are used', () => {
    @ApiSchema({
      name: 'Foo'
    })
    class FooDto {}

    @ApiSchema({
      name: 'CreateFoo'
    })
    class CreateFooDto {}

    @Controller('')
    class FooController {
      @Post('foos')
      @ApiBody({ type: CreateFooDto })
      @ApiOperation({ summary: 'Create foo' })
      @ApiCreatedResponse({
        type: FooDto,
        description: 'Newly created Foo object'
      })
      create(@Body() createFoo: CreateFooDto): Promise<FooDto> {
        return Promise.resolve({});
      }

      @Get('foos/:objectId')
      @ApiParam({ name: 'objectId', type: 'string' })
      @ApiQuery({ name: 'page', type: 'string' })
      @ApiOperation({ summary: 'List all Foos' })
      @ApiOkResponse({ type: [FooDto] })
      @ApiDefaultResponse({ type: [FooDto] })
      find(
        @Param('objectId') objectId: string,
        @Query('page') q: string
      ): Promise<FooDto[]> {
        return Promise.resolve([]);
      }
    }

    it('sees two controller operations and their responses', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes.length).toEqual(2);

      // POST
      expect(routes[0].root.operationId).toEqual('FooController_create');
      expect(routes[0].root.method).toEqual('post');
      expect(routes[0].root.path).toEqual('/path/foos');
      expect(routes[0].root.summary).toEqual('Create foo');
      expect(routes[0].root.parameters.length).toEqual(0);
      expect(routes[0].root.requestBody).toEqual({
        required: true,
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/CreateFoo'
            }
          }
        }
      });

      expect(
        (routes[0].responses['201'] as ResponseObject).description
      ).toEqual('Newly created Foo object');
      expect(
        (routes[0].responses['201'] as ResponseObject).content[
          'application/json'
        ]
      ).toEqual({
        schema: {
          $ref: '#/components/schemas/Foo'
        }
      });

      // GET
      expect(routes[1].root.operationId).toEqual('FooController_find');
      expect(routes[1].root.method).toEqual('get');
      expect(routes[1].root.path).toEqual('/path/foos/{objectId}');
      expect(routes[1].root.summary).toEqual('List all Foos');
      expect(routes[1].root.parameters.length).toEqual(2);
      expect(routes[1].root.parameters).toEqual([
        {
          in: 'path',
          name: 'objectId',
          required: true,
          schema: {
            type: 'string'
          }
        },
        {
          in: 'query',
          name: 'page',
          required: true,
          schema: {
            type: 'string'
          }
        }
      ]);
      expect(
        (routes[1].responses['200'] as ResponseObject).description
      ).toEqual('');
      expect(
        (routes[1].responses['200'] as ResponseObject).content[
          'application/json'
        ]
      ).toEqual({
        schema: {
          type: 'array',
          items: {
            $ref: '#/components/schemas/Foo'
          }
        }
      });
      expect(
        (routes[1].responses.default as ResponseObject).content[
          'application/json'
        ]
      ).toEqual({
        schema: {
          type: 'array',
          items: {
            $ref: '#/components/schemas/Foo'
          }
        }
      });
    });
  });

  describe('when global parameters are defined', () => {
    class Foo {}

    @Controller('')
    class FooController {
      @Get('foos')
      find(): Promise<Foo[]> {
        return Promise.resolve([]);
      }
    }

    it('should properly define global parameters', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory, {
        globalParameters: [
          {
            name: 'x-tenant-id',
            in: 'header',
            schema: { type: 'string' }
          },
          {
            name: 'x-tenant-id-2',
            in: 'header',
            schema: { type: 'string' }
          }
        ]
      });
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );

      expect(routes[0].root.parameters).toEqual([
        {
          name: 'x-tenant-id',
          in: 'header',
          schema: { type: 'string' }
        },
        {
          name: 'x-tenant-id-2',
          in: 'header',
          schema: { type: 'string' }
        }
      ]);
    });
  });

  describe('when links are defined', () => {
    class Human {
      @ApiProperty()
      id: string;

      @ApiProperty({
        link: () => Human,
        example: ['a33d0f4b-aec2-4b07-b407-45d8e70332b2']
      })
      @ApiPropertyOptional()
      spouseId?: string;

      @ApiProperty({
        link: () => Human,
        example: [
          '5593519b-b830-4c5a-b5f6-3cbbfbecbd1b',
          '8044bf32-5485-42c4-b481-d6ef1ae89163'
        ]
      })
      parentIds: string[];
    }

    @Controller('')
    class HumanController {
      @ApiDefaultGetter(Human, 'id')
      @Get(':id')
      @ApiOkResponse({
        type: Human,
        description: 'Human corresponding to `id`'
      })
      getHuman(@Param('id') id: string): Promise<Human> {
        const human = new Human();
        human.id = id;
        return Promise.resolve(human);
      }

      @Get(':id/children')
      @ApiLink({ from: Human, routeParam: 'id' })
      @ApiOkResponse({
        type: [Human],
        description: 'Children of human with id `id`'
      })
      getChildren(@Param('id') id: string): Promise<Human[]> {
        return Promise.resolve([]);
      }
    }

    it('should generate open api link objects', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);

      const routes = explorer.exploreController(
        {
          instance: new HumanController(),
          metatype: HumanController
        } as InstanceWrapper<HumanController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect((routes[0].responses['200'] as ResponseObject).links).toEqual({
        HumanController_getHuman_from_spouseId: {
          operationId: 'HumanController_getHuman',
          parameters: {
            id: '$response.body#/spouseId'
          }
        },
        HumanController_getHuman_from_parentIds: {
          operationId: 'HumanController_getHuman',
          parameters: {
            id: '$response.body#/parentIds'
          }
        },
        HumanController_getChildren_from_id: {
          operationId: 'HumanController_getChildren',
          parameters: {
            id: '$response.body#/id'
          }
        }
      });

      expect((routes[1].responses['200'] as ResponseObject).links).toEqual(
        (routes[0].responses['200'] as ResponseObject).links
      );
    });

    it('should generate open api link objects with custom linkNameFactory', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);

      const routes = explorer.exploreController(
        {
          instance: new HumanController(),
          metatype: HumanController
        } as InstanceWrapper<HumanController>,
        new ApplicationConfig(),
        {
          modulePath: 'path',
          linkNameFactory: (controllerKey, methodKey, paramKey) =>
            paramKey === 'id'
              ? methodKey.replace(/^get/, '')
              : upperFirst(paramKey.replace(/Id(s)?$/, '$1'))
        }
      );

      expect((routes[0].responses['200'] as ResponseObject).links).toEqual({
        Spouse: {
          operationId: 'HumanController_getHuman',
          parameters: {
            id: '$response.body#/spouseId'
          }
        },
        Parents: {
          operationId: 'HumanController_getHuman',
          parameters: {
            id: '$response.body#/parentIds'
          }
        },
        Children: {
          operationId: 'HumanController_getChildren',
          parameters: {
            id: '$response.body#/id'
          }
        }
      });
    });

    it('should link to the operation ID set with @ApiOperation', () => {
      class Pet {
        @ApiProperty()
        id: string;

        @ApiProperty({ link: () => Pet })
        motherId: string;
      }

      @Controller('pets')
      class PetController {
        @ApiDefaultGetter(Pet, 'id')
        @ApiOperation({ operationId: 'getPet' })
        @Get(':id')
        @ApiOkResponse({ type: Pet })
        getPet(@Param('id') id: string) {}

        @Get(':id/toys')
        @ApiOperation({ operationId: 'listPetToys' })
        @ApiLink({ from: Pet, routeParam: 'id' })
        getToys(@Param('id') id: string) {}
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new PetController(),
          metatype: PetController
        } as InstanceWrapper<PetController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes.map((route) => route.root.operationId)).toEqual([
        'getPet',
        'listPetToys'
      ]);
      expect((routes[0].responses['200'] as ResponseObject).links).toEqual({
        PetController_getPet_from_motherId: {
          operationId: 'getPet',
          parameters: {
            id: '$response.body#/motherId'
          }
        },
        PetController_getToys_from_id: {
          operationId: 'listPetToys',
          parameters: {
            id: '$response.body#/id'
          }
        }
      });
    });

    it('should use serialized property names in response link pointers', () => {
      class Document {
        @ApiProperty({ name: 'parent_id', link: () => Document })
        parentId: string;

        @ApiProperty({ name: 'external/id~ref', link: () => Document })
        externalId: string;
      }

      @Controller('documents')
      class DocumentController {
        @ApiDefaultGetter(Document, 'id')
        @Get(':id')
        @ApiOkResponse({ type: Document })
        getDocument() {}

        @ApiLink({
          from: Document,
          fromField: 'address/zip',
          routeParam: 'zip'
        })
        @Get('by-zip/:zip')
        findByZip() {}
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new DocumentController(),
          metatype: DocumentController
        } as InstanceWrapper<DocumentController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      const links = (routes[0].responses['200'] as ResponseObject).links;
      expect(
        links.DocumentController_getDocument_from_parentId.parameters
      ).toEqual({ id: '$response.body#/parent_id' });
      expect(
        links.DocumentController_getDocument_from_externalId.parameters
      ).toEqual({ id: '$response.body#/external~1id~0ref' });
      expect(
        links['DocumentController_findByZip_from_address/zip'].parameters
      ).toEqual({ zip: '$response.body#/address/zip' });
    });

    it('should link to the operation ID of a versioned route', () => {
      class Owner {
        @ApiProperty()
        id: string;

        @ApiProperty({ link: () => Owner })
        partnerId: string;
      }

      @Controller({ path: 'owners', version: '1' })
      class OwnerController {
        @ApiDefaultGetter(Owner, 'id')
        @Get(':id')
        @ApiOkResponse({ type: Owner })
        getOwner(@Param('id') id: string) {}

        @Version('2')
        @Get(':id/pets')
        @ApiLink({ from: Owner, routeParam: 'id' })
        getPets(@Param('id') id: string) {}
      }

      const exploreOwnerController = (config: ApplicationConfig) =>
        new SwaggerExplorer(schemaObjectFactory).exploreController(
          {
            instance: new OwnerController(),
            metatype: OwnerController
          } as InstanceWrapper<OwnerController>,
          config,
          { modulePath: 'path' }
        );

      const uriConfig = new ApplicationConfig();
      uriConfig.enableVersioning({ type: VersioningType.URI });
      const uriRoutes = exploreOwnerController(uriConfig);
      expect(uriRoutes.map((route) => route.root.operationId)).toEqual([
        'OwnerController_getOwner_v1',
        'OwnerController_getPets_v2'
      ]);
      expect(
        Object.values(
          (uriRoutes[0].responses['200'] as ResponseObject).links
        ).map((link) => link.operationId)
      ).toEqual(['OwnerController_getOwner_v1', 'OwnerController_getPets_v2']);

      const headerConfig = new ApplicationConfig();
      headerConfig.enableVersioning({
        type: VersioningType.HEADER,
        header: 'X-Version'
      });
      const headerRoutes = exploreOwnerController(headerConfig);
      expect(headerRoutes.map((route) => route.root.operationId)).toEqual([
        'OwnerController_getOwner_1',
        'OwnerController_getPets_2'
      ]);
      expect(
        Object.values(
          (headerRoutes[0].responses['200'] as ResponseObject).links
        ).map((link) => link.operationId)
      ).toEqual(['OwnerController_getOwner_1', 'OwnerController_getPets_2']);
    });

    it('should not link from a field hidden with @ApiHideProperty', () => {
      class Account {
        @ApiProperty()
        id: string;

        @ApiProperty()
        customerId: string;

        @ApiProperty({ name: 'tax_id' })
        taxId: string;

        // not documented, still a valid source for a link
        ownerId: string;
      }

      class PublicAccount extends Account {
        @ApiHideProperty()
        declare customerId: string;

        @ApiHideProperty()
        declare taxId: string;
      }

      class RestoredAccount extends PublicAccount {
        @ApiProperty()
        declare customerId: string;

        @ApiProperty()
        declare taxId: string;
      }

      @Controller('accounts')
      class AccountController {
        @Get(':id')
        @ApiOkResponse({ type: Account })
        getAccount(@Param('id') id: string) {}

        @Get('public/:id')
        @ApiOkResponse({ type: PublicAccount })
        getPublicAccount(@Param('id') id: string) {}

        @Get('restored/:id')
        @ApiOkResponse({ type: RestoredAccount })
        getRestoredAccount(@Param('id') id: string) {}

        @Get('invoices/:customer')
        @ApiLink({
          from: Account,
          fromField: 'customerId',
          routeParam: 'customer'
        })
        getInvoices(@Param('customer') customer: string) {}

        @Get('returns/:tax')
        @ApiLink({ from: Account, fromField: 'tax_id', routeParam: 'tax' })
        getTaxReturns(@Param('tax') tax: string) {}

        @Get('owners/:owner')
        @ApiLink({ from: Account, fromField: 'ownerId', routeParam: 'owner' })
        getOwner(@Param('owner') owner: string) {}
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new AccountController(),
          metatype: AccountController
        } as InstanceWrapper<AccountController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      const ownerLink = {
        AccountController_getOwner_from_ownerId: {
          operationId: 'AccountController_getOwner',
          parameters: { owner: '$response.body#/ownerId' }
        }
      };
      const allLinks = {
        AccountController_getInvoices_from_customerId: {
          operationId: 'AccountController_getInvoices',
          parameters: { customer: '$response.body#/customerId' }
        },
        AccountController_getTaxReturns_from_tax_id: {
          operationId: 'AccountController_getTaxReturns',
          parameters: { tax: '$response.body#/tax_id' }
        },
        ...ownerLink
      };

      expect((routes[0].responses['200'] as ResponseObject).links).toEqual(
        allLinks
      );
      expect((routes[1].responses['200'] as ResponseObject).links).toEqual(
        ownerLink
      );
      expect((routes[2].responses['200'] as ResponseObject).links).toEqual(
        allLinks
      );
    });

    it('should add links to controller-level and global responses', () => {
      class User {
        @ApiProperty()
        id: string;
      }

      @Controller({ path: 'users', version: '1' })
      @ApiResponse({ status: 202, type: User })
      class UserController {
        @Get(':id')
        getUser(@Param('id') id: string) {}

        @Get(':userId/posts')
        @ApiLink({ from: User, routeParam: 'userId' })
        getPosts(@Param('userId') userId: string) {}
      }

      const config = new ApplicationConfig();
      config.enableVersioning({ type: VersioningType.URI });
      const explorer = new SwaggerExplorer(schemaObjectFactory, {
        globalResponses: { 203: { description: '', type: User } }
      });
      const routes = explorer.exploreController(
        {
          instance: new UserController(),
          metatype: UserController
        } as InstanceWrapper<UserController>,
        config,
        { modulePath: 'path' }
      );

      const links = {
        UserController_getPosts_from_id: {
          operationId: 'UserController_getPosts_v1',
          parameters: { userId: '$response.body#/id' }
        }
      };
      expect((routes[0].responses['202'] as ResponseObject).links).toEqual(
        links
      );
      expect((routes[0].responses['203'] as ResponseObject).links).toEqual(
        links
      );
    });
  });

  describe('when params are defined', () => {
    class Foo {}

    @ApiParam({ name: 'parentId', type: 'number' })
    @Controller(':parentId')
    class FooController {
      @ApiParam({ name: 'objectId', type: 'number' })
      @Get('foos/:objectId')
      find(): Promise<Foo[]> {
        return Promise.resolve([]);
      }

      @Post('foos')
      create(): Promise<any> {
        return Promise.resolve();
      }
    }

    it('should properly define params', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes[0].root.parameters).toEqual([
        {
          in: 'path',
          name: 'objectId',
          required: true,
          schema: {
            type: 'number'
          }
        },
        {
          in: 'path',
          name: 'parentId',
          required: true,
          schema: {
            type: 'number'
          }
        }
      ]);
      expect(routes[1].root.parameters).toEqual([
        {
          in: 'path',
          name: 'parentId',
          required: true,
          schema: {
            type: 'number'
          }
        }
      ]);
    });
  });

  describe('when a route has several paths with different params', () => {
    class ReportParams {
      @ApiProperty()
      year: string;

      @ApiProperty()
      month: string;
    }

    @Controller('')
    class ReportsController {
      @Get(['reports/:id', 'reports'])
      find(@Param('id') id?: string, @Query('page') page?: string) {}

      @ApiParam({ name: 'year', description: 'Four digits' })
      @ApiParam({ name: 'unknown' })
      @Get(['archive/:year/:month', 'archive/:year', 'archive'])
      findArchived(@Param() params: ReportParams) {}

      @All(['any/:id', 'any'])
      any(@Param('id') id?: string) {}
    }

    @Controller(['teams/:teamId/users', 'users'])
    class UsersController {
      @Get(':id')
      findOne(@Param('teamId') teamId: string, @Param('id') id: string) {}
    }

    const exploreParams = (metatype: Type<unknown>, globalPrefix?: string) => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        { instance: new metatype(), metatype } as InstanceWrapper,
        new ApplicationConfig(),
        { globalPrefix }
      );
      return routes.map(({ root }: any) => ({
        method: root.method,
        path: root.path,
        params: root.parameters.map((param) => `${param.in}:${param.name}`)
      }));
    };

    it('should document a path param only on the paths that contain it', () => {
      const routes = exploreParams(ReportsController);

      expect(routes.filter(({ path }) => !path.startsWith('/any'))).toEqual([
        {
          method: 'get',
          path: '/reports/{id}',
          params: ['path:id', 'query:page']
        },
        { method: 'get', path: '/reports', params: ['query:page'] },
        {
          method: 'get',
          path: '/archive/{year}/{month}',
          params: ['path:year', 'path:month', 'path:unknown']
        },
        {
          method: 'get',
          path: '/archive/{year}',
          params: ['path:year', 'path:unknown']
        },
        // No path contains "unknown", so it is not a param of another path
        { method: 'get', path: '/archive', params: ['path:unknown'] }
      ]);
    });

    it('should document a path param of @All() only on the paths that contain it', () => {
      const routes = exploreParams(ReportsController).filter(({ path }) =>
        path.startsWith('/any')
      );

      expect(routes).toHaveLength(18);
      for (const { path, params } of routes) {
        expect(params).toEqual(path === '/any/{id}' ? ['path:id'] : []);
      }
    });

    it('should follow the paths of the controller', () => {
      expect(exploreParams(UsersController, 'api')).toEqual([
        {
          method: 'get',
          path: '/api/teams/{teamId}/users/{id}',
          params: ['path:teamId', 'path:id']
        },
        { method: 'get', path: '/api/users/{id}', params: ['path:id'] }
      ]);
    });
  });

  describe('when queries are defined', () => {
    class Foo {}

    @ApiQuery({ name: 'parentId', type: 'number' })
    @Controller('')
    class FooController {
      @ApiQuery({ name: 'objectId', type: 'number' })
      @Get('foos')
      find(): Promise<Foo[]> {
        return Promise.resolve([]);
      }

      @Post('foos')
      create(): Promise<any> {
        return Promise.resolve();
      }
    }

    it('should properly define params', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes[0].root.parameters).toEqual([
        {
          in: 'query',
          name: 'objectId',
          required: true,
          schema: {
            type: 'number'
          }
        },
        {
          in: 'query',
          name: 'parentId',
          required: true,
          schema: {
            type: 'number'
          }
        }
      ]);
      expect(routes[1].root.parameters).toEqual([
        {
          in: 'query',
          name: 'parentId',
          required: true,
          schema: {
            type: 'number'
          }
        }
      ]);
    });
  });

  describe('when a controller with class-level params inherits its routes', () => {
    const explore = (controller: Type<unknown>) =>
      new SwaggerExplorer(schemaObjectFactory).exploreController(
        {
          instance: new (controller as any)(),
          metatype: controller
        } as InstanceWrapper<any>,
        new ApplicationConfig(),
        {}
      );

    abstract class BaseController {
      @Get(':id')
      findOne(@Param('id') id: string) {
        return id;
      }
    }

    it('should add the class-level params to the inherited routes', () => {
      @ApiParam({ name: 'tenantId', type: String })
      @ApiQuery({ name: 'locale', type: String, required: false })
      @Controller(':tenantId/items')
      class ItemsController extends BaseController {}

      expect(explore(ItemsController)[0].root.parameters).toEqual([
        {
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'string' }
        },
        {
          name: 'locale',
          in: 'query',
          required: false,
          schema: { type: 'string' }
        },
        {
          name: 'tenantId',
          in: 'path',
          required: true,
          schema: { type: 'string' }
        }
      ]);
    });

    it("should add a base controller's class-level params to the subclass routes", () => {
      @ApiParam({ name: 'tenantId', type: String })
      abstract class TenantController {}

      @Controller(':tenantId/items')
      class ItemsController extends TenantController {
        @Get()
        findAll() {
          return [];
        }
      }

      expect(explore(ItemsController)[0].root.parameters).toEqual([
        {
          name: 'tenantId',
          in: 'path',
          required: true,
          schema: { type: 'string' }
        }
      ]);
    });

    it("should not add a subclass's class-level params to its sibling's routes", () => {
      @ApiParam({ name: 'tenantId', type: String })
      @Controller(':tenantId/items')
      class ItemsController extends BaseController {}

      @Controller('items')
      class PublicItemsController extends BaseController {}

      expect(explore(ItemsController)[0].root.parameters).toHaveLength(2);
      expect(explore(PublicItemsController)[0].root.parameters).toEqual([
        {
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'string' }
        }
      ]);
    });

    it('should document the param the same way on own and inherited routes', () => {
      @ApiQuery({
        name: 'lang',
        type: String,
        required: true,
        description: 'base'
      })
      abstract class BaseController {
        @Get()
        findAll() {
          return [];
        }
      }

      @ApiQuery({
        name: 'lang',
        type: String,
        required: false,
        description: 'subclass'
      })
      @Controller('items')
      class ItemsController extends BaseController {
        @Get('v2')
        findAllV2() {
          return [];
        }
      }

      const routes = explore(ItemsController);
      const parametersAt = (path: string) =>
        routes.find((route) => route.root.path === path).root.parameters;
      const overriddenParam = {
        name: 'lang',
        in: 'query',
        required: false,
        description: 'subclass',
        schema: { type: 'string' }
      };

      expect(parametersAt('/items')).toEqual([overriddenParam]);
      expect(parametersAt('/items/v2')).toEqual([overriddenParam]);
    });

    it('should use an intermediate redeclaration when the subclass has none', () => {
      @ApiQuery({
        name: 'lang',
        type: String,
        required: true,
        description: 'base'
      })
      abstract class BaseController {
        @Get()
        findAll() {
          return [];
        }
      }

      @ApiQuery({
        name: 'lang',
        type: String,
        required: false,
        description: 'middle'
      })
      abstract class MiddleController extends BaseController {}

      @Controller('items')
      class ItemsController extends MiddleController {
        @Get('v2')
        findAllV2() {
          return [];
        }
      }

      const routes = explore(ItemsController);
      const parametersAt = (path: string) =>
        routes.find((route) => route.root.path === path).root.parameters;
      const middleParam = {
        name: 'lang',
        in: 'query',
        required: false,
        description: 'middle',
        schema: { type: 'string' }
      };

      expect(parametersAt('/items')).toEqual([middleParam]);
      expect(parametersAt('/items/v2')).toEqual([middleParam]);
    });

    it('should keep both params when the subclass redeclares the name elsewhere', () => {
      @ApiQuery({ name: 'lang', type: String })
      abstract class BaseController {
        @Get()
        findAll() {
          return [];
        }
      }

      @ApiParam({ name: 'lang', type: Number })
      @Controller(':lang/items')
      class ItemsController extends BaseController {}

      expect(explore(ItemsController)[0].root.parameters).toEqual([
        {
          name: 'lang',
          in: 'query',
          required: true,
          schema: { type: 'string' }
        },
        {
          name: 'lang',
          in: 'path',
          required: true,
          schema: { type: 'number' }
        }
      ]);
    });

    it('should keep the base class-level params the subclass does not redeclare', () => {
      @ApiParam({ name: 'tenantId', type: String })
      @ApiQuery({ name: 'lang', type: String, description: 'base' })
      abstract class BaseController {
        @Get(':id')
        findOne(@Param('id') id: string) {
          return id;
        }
      }

      @ApiQuery({ name: 'lang', type: String, description: 'subclass' })
      @Controller(':tenantId/items')
      class ItemsController extends BaseController {}

      expect(explore(ItemsController)[0].root.parameters).toEqual([
        {
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'string' }
        },
        {
          name: 'tenantId',
          in: 'path',
          required: true,
          schema: { type: 'string' }
        },
        {
          name: 'lang',
          in: 'query',
          required: true,
          description: 'subclass',
          schema: { type: 'string' }
        }
      ]);
    });

    it("should keep a base method's own param over the subclass's class-level one", () => {
      abstract class BaseController {
        @ApiQuery({
          name: 'lang',
          type: String,
          required: true,
          description: 'base method'
        })
        @Get()
        findAll() {
          return [];
        }
      }

      @ApiQuery({
        name: 'lang',
        type: String,
        required: false,
        description: 'subclass'
      })
      @Controller('items')
      class ItemsController extends BaseController {}

      expect(explore(ItemsController)[0].root.parameters).toEqual([
        {
          name: 'lang',
          in: 'query',
          required: true,
          description: 'base method',
          schema: { type: 'string' }
        }
      ]);
    });

    it('should not change the precedence of two params declared on one class', () => {
      @ApiQuery({ name: 'lang', type: String, description: 'first' })
      @ApiQuery({ name: 'lang', type: String, description: 'second' })
      abstract class BaseController {
        @Get()
        findAll() {
          return [];
        }
      }

      @Controller('items')
      class ItemsController extends BaseController {}

      expect(explore(ItemsController)[0].root.parameters).toEqual([
        {
          name: 'lang',
          in: 'query',
          required: true,
          description: 'second',
          schema: { type: 'string' }
        }
      ]);
    });
  });

  describe('when a controller re-declares a class-level header of its base', () => {
    const explore = (controller: Type<unknown>) =>
      new SwaggerExplorer(schemaObjectFactory).exploreController(
        {
          instance: new (controller as any)(),
          metatype: controller
        } as InstanceWrapper<any>,
        new ApplicationConfig(),
        {}
      );

    @ApiHeader({ name: 'X-Trace' })
    @ApiHeader({ name: 'X-Scope', enum: ['internal'], description: 'base' })
    @Controller('admin/items')
    class AdminItemsController {
      @Get()
      findAll() {
        return [];
      }

      @ApiHeader({ name: 'X-Scope', description: 'method' })
      @Get('search')
      search() {
        return [];
      }
    }

    @ApiHeader({ name: 'x-scope', enum: ['public'], description: 'subclass' })
    @Controller('items')
    class ItemsController extends AdminItemsController {
      @Get('featured')
      featured() {
        return [];
      }
    }

    const parametersAt = (controller: Type<unknown>, path: string) =>
      explore(controller).find((route) => route.root.path === path).root
        .parameters;
    const trace = {
      name: 'X-Trace',
      in: 'header',
      schema: { type: 'string' }
    };
    const scopeOf = (name: string, value: string, description: string) => ({
      name,
      in: 'header',
      description,
      schema: { type: 'string', enum: [value] }
    });

    it('should document the header once, with its own values, on inherited and own routes', () => {
      const expected = [trace, scopeOf('x-scope', 'public', 'subclass')];

      expect(parametersAt(ItemsController, '/items')).toEqual(expected);
      expect(parametersAt(ItemsController, '/items/featured')).toEqual(
        expected
      );
    });

    it('should still let a method-level header win', () => {
      expect(parametersAt(ItemsController, '/items/search')).toEqual([
        trace,
        {
          name: 'X-Scope',
          in: 'header',
          description: 'method',
          schema: { type: 'string', enum: ['public'] }
        }
      ]);
    });

    it('should pass the re-declared header on to its subclasses', () => {
      @Controller('archived-items')
      class ArchivedItemsController extends ItemsController {}

      expect(parametersAt(ArchivedItemsController, '/archived-items')).toEqual([
        trace,
        scopeOf('x-scope', 'public', 'subclass')
      ]);
    });

    it('should not change the headers of the base', () => {
      expect(parametersAt(AdminItemsController, '/admin/items')).toEqual([
        scopeOf('X-Scope', 'internal', 'base'),
        trace
      ]);
    });
  });

  describe('when a controller with a class-level extension inherits its routes', () => {
    const explore = (controller: Type<unknown>) =>
      new SwaggerExplorer(schemaObjectFactory).exploreController(
        {
          instance: new (controller as any)(),
          metatype: controller
        } as InstanceWrapper<any>,
        new ApplicationConfig(),
        {}
      );

    abstract class BaseController {
      @Get(':id')
      findOne(@Param('id') id: string) {
        return id;
      }
    }

    it('should add the extension to the inherited routes', () => {
      @ApiExtension('x-tenant', true)
      @Controller('items')
      class ItemsController extends BaseController {
        @Get()
        findAll() {
          return [];
        }
      }

      const routes = explore(ItemsController);
      expect(routes[0].root['x-tenant']).toBe(true);
      expect(routes[1].root['x-tenant']).toBe(true);
    });

    it("should add a base controller's extension to the subclass routes", () => {
      @ApiExtension('x-tenant', true)
      abstract class TenantController {}

      @Controller('items')
      class ItemsController extends TenantController {
        @Get()
        findAll() {
          return [];
        }
      }

      expect(explore(ItemsController)[0].root['x-tenant']).toBe(true);
    });

    it("should not add a subclass's extension to its sibling's routes", () => {
      @ApiExtension('x-tenant', true)
      @Controller('items')
      class ItemsController extends BaseController {}

      @Controller('public-items')
      class PublicItemsController extends BaseController {}

      expect(explore(ItemsController)[0].root['x-tenant']).toBe(true);
      expect(explore(PublicItemsController)[0].root).not.toHaveProperty(
        'x-tenant'
      );
    });

    it('should keep the method-level value over the class-level one', () => {
      @ApiExtension('x-tenant', true)
      @Controller('items')
      class ItemsController extends BaseController {
        @Get()
        @ApiExtension('x-tenant', false)
        findAll() {
          return [];
        }
      }

      const routes = explore(ItemsController);
      expect(routes[0].root['x-tenant']).toBe(false);
      expect(routes[1].root['x-tenant']).toBe(true);
    });

    describe('and the subclass declares the extension of its base again', () => {
      @ApiExtension('x-tenant', 'base')
      @ApiExtension('x-region', 'eu')
      @Controller('base')
      class TenantBaseController {
        @Get(':id')
        findOne(@Param('id') id: string) {
          return id;
        }

        @Get('stats')
        @ApiExtension('x-tenant', 'method')
        stats() {
          return {};
        }
      }

      @ApiExtension('x-tenant', 'subclass')
      @Controller('items')
      class ItemsController extends TenantBaseController {
        @Get()
        findAll() {
          return [];
        }

        @Post()
        @ApiExtension('x-tenant', 'own-method')
        create() {
          return {};
        }
      }

      const byOperationId = (controller: Type<unknown>) =>
        Object.fromEntries(
          explore(controller).map((route) => [
            route.root.operationId,
            route.root
          ])
        );

      it("should use the subclass's value on the inherited routes", () => {
        const routes = byOperationId(ItemsController);
        expect(routes['ItemsController_findOne']['x-tenant']).toBe('subclass');
      });

      it("should use the subclass's value on its own routes", () => {
        const routes = byOperationId(ItemsController);
        expect(routes['ItemsController_findAll']['x-tenant']).toBe('subclass');
      });

      it('should keep the method-level values over the class-level ones', () => {
        const routes = byOperationId(ItemsController);
        expect(routes['ItemsController_stats']['x-tenant']).toBe('method');
        expect(routes['ItemsController_create']['x-tenant']).toBe('own-method');
      });

      it('should keep the base extensions the subclass does not declare', () => {
        const routes = byOperationId(ItemsController);
        for (const route of Object.values(routes)) {
          expect(route['x-region']).toBe('eu');
        }
      });

      it('should leave the base controller explored on its own unchanged', () => {
        const routes = byOperationId(TenantBaseController);
        expect(routes['TenantBaseController_findOne']).toMatchObject({
          'x-tenant': 'base',
          'x-region': 'eu'
        });
        expect(routes['TenantBaseController_stats']).toMatchObject({
          'x-tenant': 'method',
          'x-region': 'eu'
        });
      });
    });
  });

  describe('when a controller re-declares a class-level response of its base', () => {
    const explore = (controller: Type<unknown>) =>
      new SwaggerExplorer(schemaObjectFactory).exploreController(
        {
          instance: new (controller as any)(),
          metatype: controller
        } as InstanceWrapper<any>,
        new ApplicationConfig(),
        {}
      );

    class ErrorDto {
      @ApiProperty()
      message: string;
    }

    class ItemErrorDto {
      @ApiProperty()
      code: number;
    }

    @ApiNotFoundResponse({
      type: ErrorDto,
      description: 'Not found',
      example: { message: 'nope' }
    })
    @ApiBadRequestResponse({ description: 'Bad request' })
    @Controller('admin/items')
    class AdminItemsController {
      @Get()
      findAll() {
        return [];
      }
    }

    @ApiNotFoundResponse({
      type: ItemErrorDto,
      description: 'Item not found',
      examples: { missing: { summary: 'Missing', value: { code: 404 } } }
    })
    @Controller('items')
    class ItemsController extends AdminItemsController {
      @Get('featured')
      featured() {
        return [];
      }
    }

    const responsesAt = (controller: Type<unknown>, path: string) =>
      explore(controller).find((route) => route.root.path === path).responses;

    it("should use the subclass's response on inherited and own routes", () => {
      const expected = {
        description: 'Item not found',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ItemErrorDto' },
            examples: {
              missing: { summary: 'Missing', value: { code: 404 } }
            }
          }
        }
      };

      expect(responsesAt(ItemsController, '/items')['404']).toEqual(expected);
      expect(responsesAt(ItemsController, '/items/featured')['404']).toEqual(
        expected
      );
      expect(responsesAt(ItemsController, '/items')['400']).toEqual({
        description: 'Bad request'
      });
    });

    it('should not change the responses of the base', () => {
      expect(responsesAt(AdminItemsController, '/admin/items')['404']).toEqual({
        description: 'Not found',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorDto' },
            example: { message: 'nope' }
          }
        }
      });
    });

    it('should replace the inherited response when the subclass declares other statuses too', () => {
      @ApiNotFoundResponse({ description: 'Archive not found' })
      @ApiOkResponse({ description: 'Archived items' })
      @Controller('archived-items')
      class ArchivedItemsController extends AdminItemsController {}

      const responses = responsesAt(ArchivedItemsController, '/archived-items');
      expect(responses['404']).toEqual({ description: 'Archive not found' });
      expect(responses['400']).toEqual({ description: 'Bad request' });
    });

    it('should still merge two responses for one status declared on the subclass', () => {
      @ApiNotFoundResponse({ description: 'Or removed' })
      @ApiNotFoundResponse({ description: 'Item not found' })
      @Controller('legacy-items')
      class LegacyItemsController extends AdminItemsController {}

      expect(
        responsesAt(LegacyItemsController, '/legacy-items')['404']
      ).toEqual({ description: 'Item not found\n\nOr removed' });
    });
  });

  describe('when a query DTO is built from a response DTO', () => {
    class UserDto {
      @ApiResponseProperty({ format: 'uuid' })
      id: string;

      @ApiProperty({ writeOnly: true })
      password: string;
    }

    class FindUsersQuery extends PartialType(UserDto) {}

    @Controller('users')
    class UsersController {
      @Get()
      find(@Query() query: FindUsersQuery): Promise<UserDto[]> {
        return Promise.resolve([]);
      }
    }

    it('should drop readOnly and keep writeOnly inside the parameter schemas', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new UsersController(),
          metatype: UsersController
        } as InstanceWrapper<UsersController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes[0].root.parameters).toEqual([
        {
          name: 'id',
          in: 'query',
          required: false,
          schema: { type: 'string', format: 'uuid' }
        },
        {
          name: 'password',
          in: 'query',
          required: false,
          schema: { type: 'string', writeOnly: true }
        }
      ]);
    });
  });

  describe('when a query DTO property sets exampleMaxDepth', () => {
    class SearchQuery {
      @ApiPropertyOptional({
        type: [String],
        exampleMaxDepth: 1,
        example: ['a']
      })
      tags?: string[];
    }

    @Controller('search')
    class SearchController {
      @Get()
      find(@Query() query: SearchQuery): Promise<string[]> {
        return Promise.resolve([]);
      }
    }

    it('should not emit exampleMaxDepth on the parameter', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new SearchController(),
          metatype: SearchController
        } as InstanceWrapper<SearchController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes[0].root.parameters).toEqual([
        {
          name: 'tags',
          in: 'query',
          required: false,
          schema: { type: 'array', items: { type: 'string' }, example: ['a'] }
        }
      ]);
    });
  });

  describe('when a query DTO has named enum properties', () => {
    enum Level {
      Low = 1,
      High = 2
    }

    enum Priority {
      Minor = 1,
      Major = 2
    }

    enum Size {
      Small = 1,
      Large = 2
    }

    enum Color {
      Red = 'red',
      Blue = 'blue'
    }

    class ListQuery {
      @ApiPropertyOptional({ enum: Level, enumName: 'Level' })
      level?: Level;

      @ApiPropertyOptional({ enum: Size, enumName: 'Size', type: Number })
      size?: Size;

      @ApiPropertyOptional({
        enum: Priority,
        enumName: 'Priority',
        isArray: true
      })
      priorities?: Priority[];

      @ApiPropertyOptional({ enum: Color, enumName: 'Color' })
      color?: Color;
    }

    @Controller('tasks')
    class TasksController {
      @Get()
      list(@Query() query: ListQuery): Promise<string[]> {
        return Promise.resolve([]);
      }
    }

    it('should infer the enum schema type from the property', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      explorer.exploreController(
        {
          instance: new TasksController(),
          metatype: TasksController
        } as InstanceWrapper<TasksController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      const schemas = explorer.getSchemas();
      expect(schemas.Level).toEqual({ type: 'number', enum: [1, 2] });
      expect(schemas.Size).toEqual({ type: 'number', enum: [1, 2] });
      expect(schemas.Priority).toEqual({ type: 'number', enum: [1, 2] });
      expect(schemas.Color).toEqual({ type: 'string', enum: ['red', 'blue'] });
    });
  });

  describe('when arrays are used', () => {
    enum LettersEnum {
      A = 'A',
      B = 'B',
      C = 'C'
    }

    class NestedDto {
      @ApiProperty()
      nestedString: string;
    }

    class ObjectDto {
      @ApiProperty()
      field: string;

      @ApiProperty()
      nestedObject: NestedDto;

      @ApiProperty({
        isArray: true,
        type: NestedDto
      })
      nestedArrayOfObjects: NestedDto[];

      @ApiProperty({
        type: [NestedDto]
      })
      nestedArrayOfObjects2: NestedDto[];
    }

    class FooDto {
      @ApiProperty({
        isArray: true,
        type: ObjectDto
      })
      arrayOfObjectsDto: ObjectDto[];
    }

    class FooController {
      @Get('/route1')
      route1(@Query() fooDto: FooDto) {}
      @Get('/route2')
      route2(@Query() objectDto: ObjectDto) {}
    }

    it('should properly define arrays in query', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes[0].root.parameters).toEqual([
        {
          name: 'arrayOfObjectsDto',
          required: true,
          in: 'query',
          schema: {
            items: {
              $ref: '#/components/schemas/ObjectDto'
            },
            type: 'array'
          }
        }
      ]);
      expect(routes[1].root.parameters).toEqual([
        {
          name: 'field',
          required: true,
          in: 'query',
          schema: {
            type: 'string'
          }
        },
        {
          name: 'nestedObject',
          required: true,
          in: 'query',
          schema: {
            $ref: '#/components/schemas/NestedDto'
          }
        },
        {
          name: 'nestedArrayOfObjects',
          required: true,
          in: 'query',
          schema: {
            type: 'array',
            items: {
              $ref: '#/components/schemas/NestedDto'
            }
          }
        },
        {
          name: 'nestedArrayOfObjects2',
          required: true,
          in: 'query',
          schema: {
            type: 'array',
            items: {
              $ref: '#/components/schemas/NestedDto'
            }
          }
        }
      ]);
    });
  });

  describe('when Date and BigInt bodies are used', () => {
    class FooController {
      @Post('/date')
      @ApiBody({ type: Date })
      date(@Body() body: Date) {}

      @Post('/dates')
      @ApiBody({ type: Date, isArray: true })
      dates(@Body() body: Date[]) {}

      @Post('/bigint')
      @ApiBody({ type: BigInt })
      bigint(@Body() body: bigint) {}
    }

    it('should map Date and BigInt bodies to scalar schemas', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      const bodySchema = (index: number) =>
        (routes[index].root.requestBody as any).content['application/json']
          .schema;
      expect(bodySchema(0)).toEqual({ type: 'string', format: 'date-time' });
      expect(bodySchema(1)).toEqual({
        type: 'array',
        items: { type: 'string', format: 'date-time' }
      });
      expect(bodySchema(2)).toEqual({ type: 'integer', format: 'int64' });
      expect(explorer.getSchemas()).toEqual({});
    });
  });

  describe('when primitive type name bodies are used', () => {
    class FooController {
      @Post('/string')
      @ApiBody({ type: 'string' })
      string(@Body() body: string) {}

      @Post('/integers')
      @ApiBody({ type: 'integer', isArray: true })
      integers(@Body() body: number[]) {}

      @Post('/objects')
      @ApiBody({ type: 'object' })
      objects(@Body() body: object) {}
    }

    it('should map primitive type name bodies to scalar schemas', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      const bodySchema = (index: number) =>
        (routes[index].root.requestBody as any).content['application/json']
          .schema;
      expect(bodySchema(0)).toEqual({ type: 'string' });
      expect(bodySchema(1)).toEqual({
        type: 'array',
        items: { type: 'integer' }
      });
      expect(bodySchema(2)).toEqual({ type: 'object' });
      expect(explorer.getSchemas()).toEqual({});
    });
  });

  describe('when global responses defined', () => {
    @Controller('')
    @ApiResponse({
      status: 502,
      description: '502 - controller error response'
    })
    class FooController {
      @Post('foos')
      @ApiResponse({
        status: 200,
        description: '200 - method response'
      })
      get(): Promise<any> {
        return Promise.resolve({});
      }
    }

    it('should merge global responses with explicit ones', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory, {
        globalResponses: {
          401: { description: '401 - global error response' },
          403: { description: '403 - global error response' },
          500: { description: '500 - global internal server error' }
        }
      });
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath'
        }
      );

      expect(
        (routes[0].responses['401'] as ResponseObject).description
      ).toEqual('401 - global error response');
      expect(
        (routes[0].responses['500'] as ResponseObject).description
      ).toEqual('500 - global internal server error');
      expect(
        (routes[0].responses['502'] as ResponseObject).description
      ).toEqual('502 - controller error response');
      expect(
        (routes[0].responses['200'] as ResponseObject).description
      ).toEqual('200 - method response');
      expect(
        (routes[0].responses['403'] as ResponseObject).description
      ).toEqual('403 - global error response');
    });
  });

  describe('when a route has no response decorators', () => {
    class UserDto {
      @ApiProperty()
      name: string;
    }

    const userResponse = {
      description: 'The user',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/UserDto' }
        }
      }
    };

    it('should keep the controller success response', () => {
      @Controller('users')
      @ApiOkResponse({ type: UserDto, description: 'The user' })
      class UsersController {
        @Get()
        find(): Promise<any> {
          return Promise.resolve({});
        }
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new UsersController(),
          metatype: UsersController
        } as InstanceWrapper<UsersController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes[0].responses).toEqual({ '200': userResponse });
    });

    it('should keep the global success response', () => {
      @Controller('users')
      class UsersController {
        @Get()
        find(): Promise<any> {
          return Promise.resolve({});
        }
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory, {
        globalResponses: {
          200: { type: UserDto, description: 'The user' }
        }
      });
      const routes = explorer.exploreController(
        {
          instance: new UsersController(),
          metatype: UsersController
        } as InstanceWrapper<UsersController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes[0].responses).toEqual({ '200': userResponse });
    });
  });

  describe('when using non-URI versioning types', () => {
    const CONTROLLER_VERSION = '1';
    const METHOD_VERSION = '2';

    @Controller({ path: 'with-version', version: CONTROLLER_VERSION })
    class HeaderVersionController {
      @Get()
      foo(): void {}

      @Version(METHOD_VERSION)
      @Get()
      bar(): void {}
    }

    @Controller('no-version')
    class NoVersionController {
      @Get()
      foo(): void {}

      @Version('3')
      @Get()
      bar(): void {}
    }

    describe('with HEADER versioning', () => {
      it('should pass method version to operationIdFactory', () => {
        const explorer = new SwaggerExplorer(schemaObjectFactory);
        const config = new ApplicationConfig();
        config.enableVersioning({
          type: VersioningType.HEADER,
          header: 'X-API-VERSION'
        });

        const routes = explorer.exploreController(
          {
            instance: new HeaderVersionController(),
            metatype: HeaderVersionController
          } as InstanceWrapper<HeaderVersionController>,
          config,
          {
            modulePath: 'modulePath',
            globalPrefix: 'globalPrefix',
            operationIdFactory:
              controllerKeyMethodKeyVersionKeyOperationIdFactory
          }
        );

        expect(routes[0].root.operationId).toEqual(
          `HeaderVersionController.foo.${CONTROLLER_VERSION}`
        );
        expect(routes[1].root.operationId).toEqual(
          `HeaderVersionController.bar.${METHOD_VERSION}`
        );
      });

      it('should not pass version when controller has no version', () => {
        const explorer = new SwaggerExplorer(schemaObjectFactory);
        const config = new ApplicationConfig();
        config.enableVersioning({
          type: VersioningType.HEADER,
          header: 'X-API-VERSION'
        });

        const routes = explorer.exploreController(
          {
            instance: new NoVersionController(),
            metatype: NoVersionController
          } as InstanceWrapper<NoVersionController>,
          config,
          {
            modulePath: 'modulePath',
            globalPrefix: 'globalPrefix',
            operationIdFactory:
              controllerKeyMethodKeyVersionKeyOperationIdFactory
          }
        );

        expect(routes[0].root.operationId).toEqual(`NoVersionController.foo`);
        expect(routes[1].root.operationId).toEqual(`NoVersionController.bar.3`);
      });
    });

    describe('with MEDIA_TYPE versioning', () => {
      it('should pass method version to operationIdFactory', () => {
        const explorer = new SwaggerExplorer(schemaObjectFactory);
        const config = new ApplicationConfig();
        config.enableVersioning({
          type: VersioningType.MEDIA_TYPE,
          key: 'v='
        });

        const routes = explorer.exploreController(
          {
            instance: new HeaderVersionController(),
            metatype: HeaderVersionController
          } as InstanceWrapper<HeaderVersionController>,
          config,
          {
            modulePath: 'modulePath',
            globalPrefix: 'globalPrefix',
            operationIdFactory:
              controllerKeyMethodKeyVersionKeyOperationIdFactory
          }
        );

        expect(routes[0].root.operationId).toEqual(
          `HeaderVersionController.foo.${CONTROLLER_VERSION}`
        );
        expect(routes[1].root.operationId).toEqual(
          `HeaderVersionController.bar.${METHOD_VERSION}`
        );
      });
    });

    describe('with CUSTOM versioning', () => {
      it('should pass method version to operationIdFactory', () => {
        const explorer = new SwaggerExplorer(schemaObjectFactory);
        const config = new ApplicationConfig();
        config.enableVersioning({
          type: VersioningType.CUSTOM,
          extractor: () => '1'
        });

        const routes = explorer.exploreController(
          {
            instance: new HeaderVersionController(),
            metatype: HeaderVersionController
          } as InstanceWrapper<HeaderVersionController>,
          config,
          {
            modulePath: 'modulePath',
            globalPrefix: 'globalPrefix',
            operationIdFactory:
              controllerKeyMethodKeyVersionKeyOperationIdFactory
          }
        );

        expect(routes[0].root.operationId).toEqual(
          `HeaderVersionController.foo.${CONTROLLER_VERSION}`
        );
        expect(routes[1].root.operationId).toEqual(
          `HeaderVersionController.bar.${METHOD_VERSION}`
        );
      });
    });

    describe('with default operationIdFactory', () => {
      it('should include version in the default operationId for HEADER versioning', () => {
        const explorer = new SwaggerExplorer(schemaObjectFactory);
        const config = new ApplicationConfig();
        config.enableVersioning({
          type: VersioningType.HEADER,
          header: 'X-API-VERSION'
        });

        const routes = explorer.exploreController(
          {
            instance: new HeaderVersionController(),
            metatype: HeaderVersionController
          } as InstanceWrapper<HeaderVersionController>,
          config,
          {
            modulePath: 'modulePath',
            globalPrefix: 'globalPrefix'
          }
        );

        expect(routes[0].root.operationId).toEqual(
          `HeaderVersionController_foo_${CONTROLLER_VERSION}`
        );
        expect(routes[1].root.operationId).toEqual(
          `HeaderVersionController_bar_${METHOD_VERSION}`
        );
      });
    });
  });

  describe('with onlyIncludeDecoratedEndpoints', () => {
    @Controller('foo')
    class FooController {
      @Get('included')
      @ApiIncludeEndpoint()
      included() {}

      @Get('not-included')
      notIncluded() {}
    }

    it('returns all routes when onlyIncludeDecoratedEndpoints is false', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix',
          onlyIncludeDecoratedEndpoints: false
        }
      );

      const paths = routes.map((r) => r.root!.path).sort();
      expect(paths).toEqual([
        '/globalPrefix/modulePath/foo/included',
        '/globalPrefix/modulePath/foo/not-included'
      ]);
    });

    it('returns all routes when onlyIncludeDecoratedEndpoints is omitted (default)', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix'
        }
      );

      const paths = routes.map((r) => r.root!.path).sort();
      expect(paths).toEqual([
        '/globalPrefix/modulePath/foo/included',
        '/globalPrefix/modulePath/foo/not-included'
      ]);
    });

    it('returns only @ApiIncludeEndpoint-decorated routes when onlyIncludeDecoratedEndpoints is true', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix',
          onlyIncludeDecoratedEndpoints: true
        }
      );

      expect(routes).toHaveLength(1);
      expect(routes[0].root!.path).toEqual(
        '/globalPrefix/modulePath/foo/included'
      );
    });

    it('drops routes decorated with @ApiIncludeEndpoint(false) when onlyIncludeDecoratedEndpoints is true', () => {
      @Controller('bar')
      class BarController {
        @Get('disabled-include')
        @ApiIncludeEndpoint(false)
        disabledInclude() {}

        @Get('enabled-include')
        @ApiIncludeEndpoint(true)
        enabledInclude() {}

        @Get('not-included')
        notIncluded() {}
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new BarController(),
          metatype: BarController
        } as InstanceWrapper<BarController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix',
          onlyIncludeDecoratedEndpoints: true
        }
      );

      expect(routes).toHaveLength(1);
      expect(routes[0].root!.path).toEqual(
        '/globalPrefix/modulePath/bar/enabled-include'
      );
    });

    it('drops routes decorated with both @ApiIncludeEndpoint and @ApiExcludeEndpoint (exclude wins)', () => {
      @Controller('baz')
      class BazController {
        @Get('include-and-exclude')
        @ApiIncludeEndpoint()
        @ApiExcludeEndpoint()
        includeAndExclude() {}

        @Get('only-include')
        @ApiIncludeEndpoint()
        onlyInclude() {}
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new BazController(),
          metatype: BazController
        } as InstanceWrapper<BazController>,
        new ApplicationConfig(),
        {
          modulePath: 'modulePath',
          globalPrefix: 'globalPrefix',
          onlyIncludeDecoratedEndpoints: true
        }
      );

      expect(routes).toHaveLength(1);
      expect(routes[0].root!.path).toEqual(
        '/globalPrefix/modulePath/baz/only-include'
      );
    });
  });

  describe('when none of the controller endpoints is included', () => {
    class ErrorDto {
      @ApiProperty()
      reason: string;
    }

    class ExtraModel {
      @ApiProperty()
      p1: string;
    }

    class Foo {
      @ApiProperty()
      name: string;
    }

    it('does not register class-level schemas when no route is decorated with @ApiIncludeEndpoint', () => {
      @ApiResponse({ status: 403, type: ErrorDto })
      @ApiExtraModels(ExtraModel)
      @Controller('foo')
      class FooController {
        @Get()
        @ApiOkResponse({ type: Foo })
        find() {}
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        { modulePath: 'path', onlyIncludeDecoratedEndpoints: true }
      );

      expect(routes).toHaveLength(0);
      expect(explorer.getSchemas()).toEqual({});
    });

    it('does not register class-level schemas when every route is decorated with @ApiExcludeEndpoint', () => {
      @ApiResponse({ status: 403, type: ErrorDto })
      @ApiExtraModels(ExtraModel)
      @Controller('foo')
      class FooController {
        @Get()
        @ApiExcludeEndpoint()
        @ApiOkResponse({ type: Foo })
        find() {}

        helper() {}
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes).toHaveLength(0);
      expect(explorer.getSchemas()).toEqual({});
    });

    it('registers class-level schemas as soon as one route is included', () => {
      @ApiResponse({ status: 403, type: ErrorDto })
      @ApiExtraModels(ExtraModel)
      @Controller('foo')
      class FooController {
        @Get()
        @ApiExcludeEndpoint()
        @ApiOkResponse({ type: Foo })
        find() {}

        @Get('included')
        included() {}
      }

      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        { modulePath: 'path' }
      );

      expect(routes).toHaveLength(1);
      expect(Object.keys(explorer.getSchemas()).sort()).toEqual([
        'ErrorDto',
        'ExtraModel'
      ]);
    });
  });

  describe('when @ApiConsumes/@ApiProduces are applied at the controller level', () => {
    class Foo {
      @ApiProperty()
      name: string;
    }

    @ApiConsumes('application/xml')
    @ApiProduces('application/xml')
    @Controller('foos')
    class FooController {
      @Post()
      @ApiBody({ type: Foo })
      @ApiCreatedResponse({ type: Foo, description: 'Created' })
      create(): Promise<Foo> {
        return Promise.resolve(new Foo());
      }
    }

    it('uses controller-level consumes for the requestBody content type', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {}
      );

      expect(routes).toHaveLength(1);
      expect(routes[0].root!.requestBody).toEqual({
        required: true,
        content: {
          'application/xml': {
            schema: { $ref: '#/components/schemas/Foo' }
          }
        }
      });
    });

    it('uses controller-level produces for the response content type', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {}
      );

      expect(routes).toHaveLength(1);
      const created = routes[0].responses['201'] as ResponseObject;
      expect(created.content).toEqual({
        'application/xml': {
          schema: { $ref: '#/components/schemas/Foo' }
        }
      });
      expect(created.content['application/json']).toBeUndefined();
    });
  });

  describe('when a method overrides controller-level @ApiConsumes/@ApiProduces', () => {
    class Foo {
      @ApiProperty()
      name: string;
    }

    @ApiConsumes('application/xml')
    @ApiProduces('application/xml')
    @Controller('foos')
    class FooController {
      @Post('upload')
      @ApiConsumes('multipart/form-data')
      @ApiProduces('text/csv')
      @ApiBody({ type: Foo })
      @ApiCreatedResponse({ type: Foo })
      upload(): Promise<Foo> {
        return Promise.resolve(new Foo());
      }

      @Post()
      @ApiBody({ type: Foo })
      @ApiCreatedResponse({ type: Foo })
      create(): Promise<Foo> {
        return Promise.resolve(new Foo());
      }
    }

    const exploreFooController = () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {}
      );
      expect(routes).toHaveLength(2);
      return routes;
    };

    it('uses controller-level consumes for methods explored after an override', () => {
      const routes = exploreFooController();
      expect(routes[0].root!.requestBody).toEqual({
        required: true,
        content: {
          'multipart/form-data': {
            schema: { $ref: '#/components/schemas/Foo' }
          }
        }
      });
      expect(routes[1].root!.requestBody).toEqual({
        required: true,
        content: {
          'application/xml': {
            schema: { $ref: '#/components/schemas/Foo' }
          }
        }
      });
    });

    it('uses controller-level produces for methods explored after an override', () => {
      const routes = exploreFooController();
      const uploaded = routes[0].responses['201'] as ResponseObject;
      expect(uploaded.content).toEqual({
        'text/csv': {
          schema: { $ref: '#/components/schemas/Foo' }
        }
      });
      const created = routes[1].responses['201'] as ResponseObject;
      expect(created.content).toEqual({
        'application/xml': {
          schema: { $ref: '#/components/schemas/Foo' }
        }
      });
    });
  });

  describe('when a tag is on both the controller and the method', () => {
    @ApiTags('cats')
    @Controller('cats')
    class CatsController {
      @ApiTags('cats', 'admin')
      @Get()
      findAll() {}
    }

    it('should list the tag once', () => {
      const [route] = new SwaggerExplorer(
        schemaObjectFactory
      ).exploreController(
        {
          instance: new CatsController(),
          metatype: CatsController
        } as InstanceWrapper<CatsController>,
        new ApplicationConfig(),
        {}
      );

      expect(route.tags).toEqual(['cats', 'admin']);
    });
  });

  describe('when controller-level metadata is shared by several operations', () => {
    @ApiBearerAuth()
    @ApiTags('foos')
    @ApiHeader({ name: 'X-Tenant' })
    @ApiBadRequestResponse({ description: 'Bad request' })
    @Controller('foos')
    class FooController {
      @Get()
      find() {}

      @ApiBearerAuth('other')
      @Post()
      create() {}

      @Get(':id')
      findOne() {}
    }

    const explore = () =>
      new SwaggerExplorer(schemaObjectFactory).exploreController(
        {
          instance: new FooController(),
          metatype: FooController
        } as InstanceWrapper<FooController>,
        new ApplicationConfig(),
        {}
      );

    it('should not share values between documents', () => {
      const before = explore();
      const [find, create] = explore();

      find.security.push({ 'api-key': [] });
      create.security[0].bearer.push('scope');
      find.tags.push('extra');
      find.root.parameters[0].name = 'X-Changed';
      (find.responses['400'] as ResponseObject).description = 'Changed';

      for (const routes of [before, explore()]) {
        expect(routes.map((route) => route.security)).toEqual([
          [{ bearer: [] }],
          [{ bearer: [] }, { other: [] }],
          [{ bearer: [] }]
        ]);
      }
      const findOne = before[2];
      expect(findOne.tags).toEqual(['foos']);
      expect(findOne.root.parameters[0].name).toEqual('X-Tenant');
      expect(findOne.responses['400']).toEqual({ description: 'Bad request' });
    });

    it('should not share values between operations of one document', () => {
      const [find, create, findOne] = explore();

      find.security.push({ 'api-key': [] });
      find.security[0].bearer.push('scope');
      find.tags.push('extra');

      expect(create.security).toEqual([{ bearer: [] }, { other: [] }]);
      expect(findOne.security).toEqual([{ bearer: [] }]);
      expect(findOne.tags).toEqual(['foos']);
    });
  });

  describe('when a controller extends a controller with plugin metadata', () => {
    class InternalModel {
      @ApiProperty()
      name: string;
    }

    const createBaseController = () => {
      abstract class BaseController {
        static [METADATA_FACTORY_NAME]() {
          return {
            find: {
              type: InternalModel,
              summary: 'Internal summary',
              description: 'Internal description'
            }
          };
        }

        @Get()
        @ApiExcludeEndpoint()
        find() {}
      }
      return BaseController;
    };

    const explore = (metatype: Type<any>) => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        { instance: new metatype(), metatype } as InstanceWrapper<any>,
        new ApplicationConfig(),
        {}
      );
      return { routes, schemas: explorer.getSchemas() };
    };

    it('does not describe an overriding handler with the metadata of the handler it overrides', () => {
      @Controller('foo')
      class FooController extends createBaseController() {
        static [METADATA_FACTORY_NAME]() {
          return { find: {} };
        }

        @Get()
        find() {}
      }

      const { routes, schemas } = explore(FooController);

      expect(routes).toHaveLength(1);
      expect(routes[0].responses['200']).toEqual({ description: '' });
      expect(routes[0].root!.summary).toBeUndefined();
      expect(routes[0].root!.description).toBeUndefined();
      expect(schemas).toEqual({});
    });

    it('does not describe an overriding handler with the factory its class inherits', () => {
      @Controller('foo')
      class FooController extends createBaseController() {
        @Get()
        find() {}
      }

      const { routes, schemas } = explore(FooController);

      expect(routes).toHaveLength(1);
      expect(routes[0].responses['200']).toEqual({ description: '' });
      expect(routes[0].root!.summary).toBeUndefined();
      expect(routes[0].root!.description).toBeUndefined();
      expect(schemas).toEqual({});
    });

    it('describes an inherited handler with the metadata of the class that declares it', () => {
      abstract class BaseController {
        static [METADATA_FACTORY_NAME]() {
          return { find: { type: InternalModel, summary: 'Find summary' } };
        }

        @Get()
        find() {}
      }

      @Controller('foo')
      class FooController extends BaseController {}

      const { routes, schemas } = explore(FooController);

      expect(routes).toHaveLength(1);
      expect(routes[0].responses['200']).toEqual({
        description: '',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/InternalModel' }
          }
        }
      });
      expect(routes[0].root!.summary).toEqual('Find summary');
      expect(Object.keys(schemas)).toEqual(['InternalModel']);
    });
  });

  describe('when the plugin metadata lists the parameters it infers', () => {
    @Controller('cats')
    class CatsController {
      static [METADATA_FACTORY_NAME]() {
        return {
          find: {
            parameters: [
              {
                in: 'query',
                name: 'name',
                required: false,
                description: 'The name to look for'
              },
              { in: 'query', name: 'page', required: false },
              { in: 'path', name: 'kind', enum: ['cat', 'kitten'] }
            ]
          }
        };
      }

      @Get(':kind')
      find(
        @Param('kind') kind: string,
        @Query('name') name?: string,
        @Query('page') page = 1
      ) {}
    }

    const explore = () =>
      new SwaggerExplorer(schemaObjectFactory).exploreController(
        { instance: new CatsController(), metatype: CatsController } as any,
        new ApplicationConfig(),
        {}
      );

    it('documents them as the decorators the plugin adds would, once', () => {
      const [route] = explore();
      expect(explore()[0].root!.parameters).toEqual(route.root!.parameters);

      expect(route.root!.parameters).toEqual([
        {
          name: 'kind',
          required: true,
          in: 'path',
          schema: { type: 'string', enum: ['cat', 'kitten'] }
        },
        {
          name: 'name',
          required: false,
          in: 'query',
          description: 'The name to look for',
          schema: { type: 'string' }
        },
        { name: 'page', required: false, in: 'query', schema: {} }
      ]);
      expect(route.responses['200']).toEqual({ description: '' });
    });

    it('lets them win over class-level params, as the decorators do', () => {
      @ApiQuery({ name: 'lang', description: 'Language' })
      @Controller('cats')
      class LocalizedCatsController {
        static [METADATA_FACTORY_NAME]() {
          return {
            find: {
              parameters: [{ in: 'query', name: 'lang', required: false }]
            }
          };
        }

        @Get()
        find(@Query('lang') lang?: string) {}
      }

      const [route] = new SwaggerExplorer(
        schemaObjectFactory
      ).exploreController(
        {
          instance: new LocalizedCatsController(),
          metatype: LocalizedCatsController
        } as any,
        new ApplicationConfig(),
        {}
      );
      expect(route.root!.parameters).toEqual([
        {
          name: 'lang',
          required: false,
          in: 'query',
          schema: { type: 'string' }
        }
      ]);
    });
  });

  describe('when using ApiWebhook', () => {
    @Controller()
    class StripeWebhooksController {
      @Post('stripe')
      @ApiWebhook('stripeEvent')
      stripe() {
        return true;
      }
    }

    it('marks routes as webhooks with a name', () => {
      const explorer = new SwaggerExplorer(schemaObjectFactory);
      const routes = explorer.exploreController(
        {
          instance: new StripeWebhooksController(),
          metatype: StripeWebhooksController
        } as InstanceWrapper<StripeWebhooksController>,
        new ApplicationConfig(),
        { modulePath: 'modulePath' }
      );

      expect(routes[0].root.isWebhook).toBe(true);
      expect(routes[0].root.webhookName).toBe('stripeEvent');
    });
  });

  describe('when a method declares a header that its controller also declares', () => {
    const explore = (controller: Type<unknown>) =>
      new SwaggerExplorer(schemaObjectFactory).exploreController(
        {
          instance: new (controller as any)(),
          metatype: controller
        } as InstanceWrapper<any>,
        new ApplicationConfig(),
        {}
      );

    it('should merge an @ApiHeader() into one parameter, with the method values first', () => {
      @ApiHeader({ name: 'X-Tenant', description: 'class', required: true })
      @Controller('foos')
      class FooController {
        @ApiHeader({ name: 'X-Tenant', description: 'method' })
        @Get()
        find() {}
      }

      expect(explore(FooController)[0].root.parameters).toEqual([
        {
          name: 'X-Tenant',
          in: 'header',
          description: 'method',
          required: true,
          schema: { type: 'string' }
        }
      ]);
    });

    it('should match a @Headers() parameter regardless of the header name case', () => {
      @ApiHeader({ name: 'X-Tenant', description: 'tenant' })
      @Controller('foos')
      class FooController {
        @Get()
        find(@Headers('x-tenant') tenant: string) {
          return tenant;
        }
      }

      expect(explore(FooController)[0].root.parameters).toEqual([
        {
          name: 'x-tenant',
          in: 'header',
          description: 'tenant',
          required: true,
          schema: { type: 'string' }
        }
      ]);
    });

    it('should keep controller headers that the method does not declare', () => {
      @ApiHeader({ name: 'X-Tenant' })
      @Controller('foos')
      class FooController {
        @ApiHeader({ name: 'X-Trace' })
        @Get()
        find() {}
      }

      expect(
        explore(FooController)[0].root.parameters.map((p: any) => p.name)
      ).toEqual(['X-Tenant', 'X-Trace']);
    });

    it('should keep the schema values that only the controller sets', () => {
      @ApiHeader({ name: 'X-Region', enum: ['eu', 'us'], example: 'eu' })
      @Controller('foos')
      class FooController {
        @Get()
        find(@Headers('x-region') region: string) {
          return region;
        }
      }

      expect(explore(FooController)[0].root.parameters).toEqual([
        {
          name: 'x-region',
          in: 'header',
          required: true,
          schema: { type: 'string', enum: ['eu', 'us'], example: 'eu' }
        }
      ]);
    });

    it('should not keep both a schema and a content on one parameter', () => {
      @ApiHeader({
        name: 'X-Filter',
        content: { 'application/json': { schema: { type: 'object' } } }
      })
      @Controller('foos')
      class FooController {
        @ApiHeader({ name: 'X-Filter', schema: { type: 'string' } })
        @Get()
        find() {}
      }

      const [parameter] = explore(FooController)[0].root.parameters;

      expect(parameter.schema).toEqual({ type: 'string' });
      expect(parameter).not.toHaveProperty('content');
    });

    it('should merge an @ApiHeader() and a @Headers() parameter of the same method regardless of the header name case', () => {
      @Controller('foos')
      class FooController {
        @ApiHeader({ name: 'X-Tenant', description: 'tenant' })
        @Get()
        find(@Headers('x-tenant') tenant: string) {
          return tenant;
        }
      }

      const parameters = explore(FooController)[0].root.parameters;

      expect(parameters).toHaveLength(1);
      expect(parameters[0]).toMatchObject({
        name: 'X-Tenant',
        in: 'header',
        description: 'tenant'
      });
    });
  });

  describe('when an @ApiHeader() decorator is reused by several handlers', () => {
    const explore = (controller: Type<unknown>) =>
      new SwaggerExplorer(schemaObjectFactory).exploreController(
        {
          instance: new (controller as any)(),
          metatype: controller
        } as InstanceWrapper<any>,
        new ApplicationConfig(),
        {}
      );

    it('should not carry the required keys of a @Headers() DTO over to other handlers reusing the same @ApiHeader()', () => {
      const ApiContextHeader = ApiHeader({
        name: 'x-context',
        schema: { type: 'object' }
      });

      class ContextHeaders {
        @ApiProperty({
          type: 'object',
          properties: { tenant: { type: 'string' } },
          required: ['tenant']
        })
        'x-context': Record<string, string>;
      }

      @Controller('foos')
      class FooController {
        @ApiContextHeader
        @Get()
        find(@Headers() headers: ContextHeaders) {
          return headers;
        }
      }

      @Controller('bars')
      class BarController {
        @ApiContextHeader
        @Get()
        find() {}
      }

      const [fooParameter] = explore(FooController)[0].root.parameters;
      const [barParameter] = explore(BarController)[0].root.parameters;

      expect(fooParameter.schema).toEqual({
        type: 'object',
        required: ['tenant']
      });
      expect(barParameter.schema).toEqual({ type: 'object' });
    });
  });
});
