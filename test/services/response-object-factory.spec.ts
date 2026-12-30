import { DECORATORS } from '../../lib/constants';
import {
  ApiDefaultGetter,
  ApiOkResponse,
  ApiProperty,
  ApiResponse,
  ApiResponseNoStatusOptions
} from '../../lib/decorators';
import {
  ReferenceObject,
  SchemaObject
} from '../../lib/interfaces/open-api-spec.interface';
import { ResponseObjectFactory } from '../../lib/services/response-object-factory';
import type { BaseIssue, BaseSchema } from 'valibot';
import { toJsonSchema } from '@valibot/to-json-schema';
import { z, type ZodType } from 'zod';
import { createSchema } from 'zod-openapi';

describe('ResponseObjectFactory', () => {
  let factory: ResponseObjectFactory;

  beforeEach(() => {
    factory = new ResponseObjectFactory(testStandardSchemaConverter);
  });

  const produces = ['application/json'];
  const factories = {
    linkName: () => 'link',
    operationId: () => 'op'
  };

  describe('built-in primitive type responses', () => {
    it('should preserve `example` when type is a built-in scalar', () => {
      const result = factory.create(
        { type: Number, description: 'OK', example: 42 } as any,
        produces,
        {},
        factories
      ) as any;

      expect(result.content['application/json']).toEqual({
        schema: { type: 'number' },
        example: 42
      });
    });

    it('should preserve `examples` when type is a built-in scalar', () => {
      const examples = {
        first: { summary: 'First', value: 1 },
        second: { summary: 'Second', value: 2 }
      };
      const result = factory.create(
        { type: Number, description: 'OK', examples } as any,
        produces,
        {},
        factories
      ) as any;

      expect(result.content['application/json']).toEqual({
        schema: { type: 'number' },
        examples
      });
    });

    it('should preserve `example` when type is a built-in scalar with isArray', () => {
      const result = factory.create(
        { type: Number, isArray: true, description: 'OK', example: [1, 2, 3] } as any,
        produces,
        {},
        factories
      ) as any;

      expect(result.content['application/json']).toEqual({
        schema: { type: 'array', items: { type: 'number' } },
        example: [1, 2, 3]
      });
    });

    it('should not leak example into the top-level response object', () => {
      const result = factory.create(
        { type: String, description: 'OK', example: 'hello' } as any,
        produces,
        {},
        factories
      ) as any;

      expect(result).not.toHaveProperty('example');
      expect(result).not.toHaveProperty('examples');
    });

    it('should mark a nullable built-in scalar with the keyword', () => {
      const result = factory.create(
        { type: String, description: 'OK', nullable: true } as any,
        produces,
        {},
        factories
      ) as any;

      expect(result).not.toHaveProperty('nullable');
      expect(result.content['application/json']).toEqual({
        schema: { type: 'string', nullable: true }
      });
    });

    it('should mark a nullable built-in scalar array with the keyword', () => {
      const result = factory.create(
        { type: Number, isArray: true, description: 'OK', nullable: true } as any,
        produces,
        {},
        factories
      ) as any;

      expect(result).not.toHaveProperty('nullable');
      expect(result.content['application/json']).toEqual({
        schema: {
          type: 'array',
          items: { type: 'number' },
          nullable: true
        }
      });
    });

    it('should map a Date response to a date-time string schema', () => {
      const schemas: Record<string, SchemaObject> = {};
      const result = factory.create(
        { type: Date, description: 'OK' } as any,
        produces,
        schemas,
        factories
      ) as any;

      expect(result.content['application/json']).toEqual({
        schema: { type: 'string', format: 'date-time' }
      });
      expect(schemas).toEqual({});
    });

    it('should map a BigInt response to an int64 integer schema', () => {
      const schemas: Record<string, SchemaObject> = {};
      const result = factory.create(
        { type: BigInt, description: 'OK' } as any,
        produces,
        schemas,
        factories
      ) as any;

      expect(result.content['application/json']).toEqual({
        schema: { type: 'integer', format: 'int64' }
      });
      expect(schemas).toEqual({});
    });

    it('should map primitive type names to scalar response schemas', () => {
      const schemas: Record<string, SchemaObject> = {};
      const create = (response: Record<string, any>) =>
        (
          factory.create(
            { description: 'OK', ...response } as any,
            produces,
            schemas,
            factories
          ) as any
        ).content['application/json'].schema;

      expect(create({ type: 'string' })).toEqual({ type: 'string' });
      expect(create({ type: 'integer' })).toEqual({ type: 'integer' });
      expect(create({ type: 'boolean' })).toEqual({ type: 'boolean' });
      expect(create({ type: 'object' })).toEqual({ type: 'object' });
      expect(create({ type: 'number', isArray: true })).toEqual({
        type: 'array',
        items: { type: 'number' }
      });
      expect(schemas).toEqual({});
    });

    it('should preserve example alongside nullable for built-in scalar', () => {
      const result = factory.create(
        {
          type: String,
          description: 'OK',
          nullable: true,
          example: 'hello'
        } as any,
        produces,
        {},
        factories
      ) as any;

      expect(result).not.toHaveProperty('nullable');
      expect(result).not.toHaveProperty('example');
      expect(result.content['application/json']).toEqual({
        schema: { type: 'string', nullable: true },
        example: 'hello'
      });
    });

    describe('when the response type is an array', () => {
      class Cat {
        @ApiProperty()
        name: string;
      }

      const create = (options: ApiResponseNoStatusOptions) => {
        const schemas: Record<string, SchemaObject> = {};
        class CatsController {
          @ApiOkResponse(options)
          find() {}
        }
        const [response] = Object.values(
          Reflect.getMetadata(
            DECORATORS.API_RESPONSE,
            CatsController.prototype.find
          )
        );
        const { content } = factory.create(
          response as any,
          produces,
          schemas,
          factories
        ) as any;
        return {
          schema: content['application/json'].schema,
          models: Object.keys(schemas)
        };
      };

      it.each<ApiResponseNoStatusOptions>([
        { type: [Cat] },
        { type: Cat, isArray: true },
        { type: [Cat], isArray: true },
        { type: () => [Cat] },
        { type: () => Cat, isArray: true },
        { type: () => [Cat], isArray: true }
      ])('should reference the model of %o', (options) => {
        expect(create(options)).toEqual({
          schema: {
            type: 'array',
            items: { $ref: '#/components/schemas/Cat' }
          },
          models: ['Cat']
        });
      });

      it.each<ApiResponseNoStatusOptions>([
        { type: [String] },
        { type: [String], isArray: true },
        { type: () => [String] }
      ])('should document the scalar type of %o inline', (options) => {
        expect(create(options)).toEqual({
          schema: { type: 'array', items: { type: 'string' } },
          models: []
        });
      });
    });

    it('should generate the links of a lazy type', () => {
      class Cat {
        @ApiProperty({ link: () => Cat })
        parentId: string;
      }
      class CatsController {
        @ApiDefaultGetter(Cat, 'id')
        find() {}
      }

      const { links } = factory.create(
        { type: () => [Cat], description: 'OK' },
        produces,
        {},
        factories
      ) as any;

      expect(links).toEqual({
        link: {
          operationId: 'op',
          parameters: { id: '$response.body#/parentId' }
        }
      });
    });

    it('should document a lazy scalar type inline', () => {
      const schemas = {};
      const result = factory.create(
        { type: () => String, description: 'OK' },
        produces,
        schemas,
        factories
      ) as any;

      expect(result.content['application/json']).toEqual({
        schema: { type: 'string' }
      });
      expect(schemas).toEqual({});
    });

    it('should use a standard schema response override instead of the inferred type', () => {
      const schemas = {};
      const result = factory.create(
        {
          type: Number,
          description: 'OK',
          standardSchema: z.object({
            status: z.enum(['available', 'resting']).meta({
              description: 'Response status enum from Zod',
              example: 'available'
            }),
            result: z
              .union([
                z.string().email(),
                z.object({
                  message: z.string().meta({
                    description: 'Returned message from Zod',
                    example: 'No cat available'
                  })
                })
              ])
              .meta({ description: 'Response union from Zod' })
          })
        } as any,
        produces,
        schemas,
        factories
      ) as any;

      expect(result.content['application/json'].schema).toEqual(
        expect.objectContaining({
          type: 'object',
          properties: expect.objectContaining({
            status: {
              type: 'string',
              enum: ['available', 'resting'],
              description: 'Response status enum from Zod',
              example: 'available'
            },
            result: expect.objectContaining({
              description: 'Response union from Zod'
            })
          })
        })
      );
      expect(result.content['application/json'].schema.type).toBe('object');
      expect(result.content['application/json'].schema).not.toEqual({
        type: 'number'
      });
    });

    it('should wrap a standard schema response override in an array when isArray is set', () => {
      const result = factory.create(
        {
          description: 'OK',
          isArray: true,
          standardSchema: z.object({ name: z.string() })
        } as any,
        produces,
        {},
        factories
      ) as any;

      const schema = result.content['application/json'].schema;
      expect(schema.type).toBe('array');
      expect(schema.items).toEqual(
        expect.objectContaining({
          type: 'object',
          properties: expect.objectContaining({ name: { type: 'string' } })
        })
      );
    });

    it('should wrap a referenced standard schema in an array when isArray is set', () => {
      const schemas = {};
      const result = factory.create(
        {
          description: 'OK',
          isArray: true,
          standardSchema: {
            '~standard': {
              version: 1,
              vendor: 'test',
              validate: (value: unknown) => ({ value }),
              jsonSchema: {
                output: () => ({
                  $ref: '#/$defs/Cat',
                  $defs: {
                    Cat: {
                      type: 'object',
                      properties: { name: { type: 'string' } }
                    }
                  }
                })
              }
            }
          }
        } as any,
        produces,
        schemas,
        factories
      ) as any;

      const schema = result.content['application/json'].schema;
      expect(schema).toEqual({
        type: 'array',
        items: { $ref: '#/components/schemas/Cat' }
      });
      // The referenced definition must still reach the document components.
      expect(schemas).toHaveProperty('Cat');
    });

    it('should preserve a standardSchema passed through ApiResponse metadata', () => {
      class Controller {
        @ApiResponse({
          status: 200,
          standardSchema: z.object({
            status: z.enum(['available', 'resting']).meta({
              description: 'Response status enum from Zod',
              example: 'available'
            })
          })
        })
        handler() {}
      }

      const metadata = Reflect.getMetadata(
        'swagger/apiResponse',
        Controller.prototype.handler
      );

      expect(metadata[200].type).toBeUndefined();
      expect(metadata[200].standardSchema).toBeDefined();
      expect((metadata[200].standardSchema as any)['~standard']?.vendor).toBe(
        'zod'
      );
    });

    it('should keep raw OpenAPI response schemas untouched', () => {
      const result = factory.create(
        {
          description: 'OK',
          schema: {
            type: 'object',
            properties: {
              message: {
                type: 'string'
              }
            }
          }
        } as any,
        produces,
        {},
        factories
      ) as any;

      expect(result.content['application/json'].schema).toEqual({
        type: 'object',
        properties: {
          message: {
            type: 'string'
          }
        }
      });
    });

    it('should move nullable from a standard schema response into the schema', () => {
      const result = factory.create(
        {
          description: 'OK',
          nullable: true,
          isArray: true,
          standardSchema: z.object({ name: z.string() })
        } as any,
        produces,
        {},
        factories
      ) as any;

      expect(result).not.toHaveProperty('nullable');
      expect(result.content['application/json'].schema).toEqual({
        type: 'array',
        items: {
          type: 'object',
          properties: { name: { type: 'string' } },
          required: ['name'],
          additionalProperties: false
        },
        nullable: true
      });
    });

    it('should not type a nullable reference to a standard schema enum as an object', () => {
      const schemas: Record<string, SchemaObject> = {};
      const result = factory.create(
        {
          description: 'OK',
          nullable: true,
          standardSchema: z.enum(['a', 'b']).meta({ id: 'Status' })
        } as any,
        produces,
        schemas,
        factories
      ) as any;

      expect(schemas.Status).toEqual({ type: 'string', enum: ['a', 'b'] });
      expect(result.content['application/json'].schema).toEqual({
        nullable: true,
        allOf: [{ $ref: '#/components/schemas/Status' }]
      });
    });
  });

});

const testStandardSchemaConverter = (schema: unknown, { schemaType }: any) => {
  if (isZodStandardSchema(schema)) {
    const converted = createSchema(schema, {
      io: schemaType,
      openapiVersion: '3.0.0'
    });
    return {
      schema: converted.schema as SchemaObject | ReferenceObject,
      components: converted.components as unknown as Record<string, SchemaObject>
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
