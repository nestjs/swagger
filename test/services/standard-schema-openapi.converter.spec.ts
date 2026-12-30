import { Logger } from '@nestjs/common';
import type { BaseIssue, BaseSchema } from 'valibot';
import * as v from 'valibot';
import { z, type ZodType } from 'zod';
import { createSchema } from 'zod-openapi';
import { toJsonSchema } from '@valibot/to-json-schema';
import { StandardSchemaConverter } from '../../lib/interfaces';
import {
  ReferenceObject,
  SchemaObject
} from '../../lib/interfaces/open-api-spec.interface';
import { StandardSchemaOpenApiConverter } from '../../lib/services/standard-schema-openapi.converter';

describe('StandardSchemaOpenApiConverter', () => {
  const converter = new StandardSchemaOpenApiConverter(
    testStandardSchemaConverter
  );

  it('should convert a standard jsonSchema hook and rewrite component refs', () => {
    const converted = converter.convert({
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value }),
        jsonSchema: {
          input: () => ({
            type: 'object',
            properties: {
              tag: { $ref: '#/$defs/Tag' }
            },
            required: ['tag'],
            $defs: {
              Tag: {
                type: 'object',
                properties: {
                  label: { type: 'string' }
                },
                required: ['label']
              }
            }
          })
        }
      }
    });

    expect(converted).toEqual({
      schema: {
        type: 'object',
        properties: {
          tag: { $ref: '#/components/schemas/Tag' }
        },
        required: ['tag']
      },
      components: {
        Tag: {
          type: 'object',
          properties: {
            label: { type: 'string' }
          },
          required: ['label']
        }
      }
    });
  });

  it('should convert a standard schema that is a function', () => {
    // As an ArkType `type(...)` is: a function carrying `~standard`.
    const schema = Object.assign((value: unknown) => value, {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value }),
        jsonSchema: {
          input: () => ({
            type: 'object',
            properties: { name: { type: 'string' } },
            required: ['name']
          })
        }
      }
    });

    expect(converter.convert(schema)).toEqual({
      schema: {
        type: 'object',
        properties: { name: { type: 'string' } },
        required: ['name']
      },
      components: {}
    });
  });

  it('should pass a function-shaped standard schema to the custom converter', () => {
    const schema = Object.assign((value: unknown) => value, {
      '~standard': {
        version: 1,
        vendor: 'arktype',
        validate: (value: unknown) => ({ value })
      }
    });
    const schemaConverter = vi.fn(() => ({
      schema: { type: 'string' } as SchemaObject
    }));

    expect(
      new StandardSchemaOpenApiConverter(schemaConverter).convert(schema)
    ).toEqual({ schema: { type: 'string' }, components: {} });
    expect(schemaConverter).toHaveBeenCalledWith(schema, {
      schemaType: 'input'
    });
  });

  it('should skip and warn about a function-shaped standard schema that cannot produce OpenAPI 3.0 or draft-2020-12', () => {
    const warnSpy = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const schema = Object.assign((value: unknown) => value, {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value }),
        jsonSchema: {
          input: ({ target }: { target: string }) => {
            throw new Error(`Unsupported target: ${target}`);
          }
        }
      }
    });

    try {
      expect(converter.convert(schema)).toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Unsupported target: openapi-3.0')
      );
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('should rethrow when an object-shaped standard schema cannot produce OpenAPI 3.0 or draft-2020-12', () => {
    const schema = {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value }),
        jsonSchema: {
          input: ({ target }: { target: string }) => {
            throw new Error(`Unsupported target: ${target}`);
          }
        }
      }
    };

    expect(() => converter.convert(schema)).toThrow(
      'Unsupported target: openapi-3.0'
    );
  });

  it('should keep using OpenAPI 3.0 when the vendor can produce it', () => {
    const schema = {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value }),
        jsonSchema: {
          input: ({ target }: { target: string }) =>
            target === 'openapi-3.0'
              ? { type: 'string', nullable: true }
              : { type: ['string', 'null'], description: target }
        }
      }
    };

    expect(converter.convert(schema)).toEqual({
      schema: { type: 'string', nullable: true },
      components: {}
    });
  });

  it('should convert draft-2020-12 when the vendor cannot produce OpenAPI 3.0', () => {
    // What Effect's `Schema.toStandardJSONSchemaV1` returns for a pet.
    const schema = createDraft202012Schema({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        coordinates: {
          type: 'array',
          prefixItems: [{ type: 'number' }, { type: 'number' }],
          minItems: 2,
          maxItems: 2
        },
        kind: { type: 'string', enum: ['dog'] },
        nickname: { type: 'string' },
        notes: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        owner: { $ref: '#/$defs/Owner' },
        weight: { type: 'number', exclusiveMinimum: 0 }
      },
      required: ['coordinates', 'kind', 'notes', 'owner', 'weight'],
      additionalProperties: true,
      $defs: {
        Owner: {
          type: 'object',
          properties: { name: { type: 'string' } },
          required: ['name'],
          additionalProperties: true
        }
      }
    });

    expect(converter.convert(schema)).toEqual({
      schema: {
        type: 'object',
        properties: {
          coordinates: {
            type: 'array',
            items: { type: 'number' },
            minItems: 2,
            maxItems: 2
          },
          kind: { type: 'string', enum: ['dog'] },
          nickname: { type: 'string' },
          notes: { type: 'string', nullable: true },
          owner: { $ref: '#/components/schemas/Owner' },
          weight: { type: 'number', minimum: 0, exclusiveMinimum: true }
        },
        required: ['coordinates', 'kind', 'notes', 'owner', 'weight'],
        additionalProperties: true
      },
      components: {
        Owner: {
          type: 'object',
          properties: { name: { type: 'string' } },
          required: ['name'],
          additionalProperties: true
        }
      }
    });
  });

  it('should convert draft-2020-12 type arrays and null members to nullable', () => {
    const schema = createDraft202012Schema({
      type: 'object',
      properties: {
        age: { type: ['integer', 'string'] },
        label: { not: { type: ['string', 'null'] } },
        name: { type: ['string', 'null'] },
        note: {
          anyOf: [{ $ref: '#/$defs/notes~1Note' }, { type: 'null' }]
        },
        owner: {
          anyOf: [{ $ref: '#/$defs/Owner' }, { type: 'null' }],
          description: 'The owner'
        },
        status: { type: ['string', 'null'], enum: ['lost', null] },
        tag: { type: ['integer', 'string', 'null'] },
        weight: {
          oneOf: [{ type: 'number' }, { type: 'string' }, { type: 'null' }]
        }
      },
      $defs: {
        'notes/Note': { type: 'object' },
        Owner: { type: 'object' }
      }
    });

    expect(converter.convert(schema)?.schema).toEqual({
      type: 'object',
      properties: {
        age: { anyOf: [{ type: 'integer' }, { type: 'string' }] },
        label: { not: { type: 'string', nullable: true } },
        name: { type: 'string', nullable: true },
        note: {
          type: 'object',
          nullable: true,
          allOf: [{ $ref: '#/components/schemas/notes~1Note' }]
        },
        owner: {
          type: 'object',
          nullable: true,
          description: 'The owner',
          allOf: [{ $ref: '#/components/schemas/Owner' }]
        },
        status: { type: 'string', nullable: true, enum: ['lost', null] },
        tag: {
          anyOf: [{ type: 'integer', nullable: true }, { type: 'string' }]
        },
        weight: {
          oneOf: [{ type: 'number', nullable: true }, { type: 'string' }]
        }
      }
    });
  });

  it('should convert draft-2020-12 null-only schemas to a nullable type limited to null', () => {
    const schema = createDraft202012Schema({
      type: 'object',
      properties: {
        parent: { type: 'null', description: 'No parent for the root entry' },
        child: { type: ['null'], enum: [null, 'ignored'] },
        impossible: { type: 'null', enum: ['non-null'] },
        comment: { type: ['string', 'null'] }
      }
    });

    expect(converter.convert(schema)?.schema).toEqual({
      type: 'object',
      properties: {
        parent: {
          type: 'string',
          nullable: true,
          enum: [null],
          description: 'No parent for the root entry'
        },
        child: { type: 'string', nullable: true, enum: [null] },
        impossible: { not: {} },
        comment: { type: 'string', nullable: true }
      }
    });
  });

  it('should convert draft-2020-12 numeric exclusive bounds, keeping the stricter bound', () => {
    const schema = createDraft202012Schema({
      type: 'object',
      properties: {
        age: { type: 'integer', minimum: 1, exclusiveMinimum: 0 },
        price: {
          type: 'number',
          minimum: 5,
          exclusiveMinimum: 5,
          maximum: 10,
          exclusiveMaximum: 20
        },
        weight: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 100 }
      }
    });

    expect(converter.convert(schema)?.schema).toEqual({
      type: 'object',
      properties: {
        age: { type: 'integer', minimum: 1 },
        price: {
          type: 'number',
          minimum: 5,
          exclusiveMinimum: true,
          maximum: 10
        },
        weight: {
          type: 'number',
          minimum: 0,
          exclusiveMinimum: true,
          maximum: 100,
          exclusiveMaximum: true
        }
      }
    });
  });

  it('should convert draft-2020-12 prefixItems to a single items schema', () => {
    const schema = createDraft202012Schema({
      type: 'object',
      properties: {
        entry: {
          type: 'array',
          prefixItems: [{ type: 'string' }, { type: 'integer' }],
          minItems: 2,
          maxItems: 2
        },
        point: {
          type: 'array',
          prefixItems: [{ type: 'number' }, { type: 'number' }],
          items: false
        },
        tags: {
          type: 'array',
          prefixItems: [{ type: 'string' }],
          items: { type: ['integer', 'null'] }
        }
      }
    });

    expect(converter.convert(schema)?.schema).toEqual({
      type: 'object',
      properties: {
        entry: {
          type: 'array',
          items: { anyOf: [{ type: 'string' }, { type: 'integer' }] },
          minItems: 2,
          maxItems: 2
        },
        point: { type: 'array', items: { type: 'number' }, maxItems: 2 },
        tags: {
          type: 'array',
          items: {
            anyOf: [{ type: 'string' }, { type: 'integer', nullable: true }]
          }
        }
      }
    });
  });

  it('should wrap a draft-2020-12 $ref with sibling keywords in allOf', () => {
    const schema = createDraft202012Schema({
      type: 'object',
      properties: {
        owner: { $ref: '#/$defs/Owner', description: 'The owner' }
      },
      $defs: { Owner: { type: 'object' } }
    });

    expect(converter.convert(schema)?.schema).toEqual({
      type: 'object',
      properties: {
        owner: {
          description: 'The owner',
          allOf: [{ $ref: '#/components/schemas/Owner' }]
        }
      }
    });
  });

  it('should convert draft-2020-12 boolean subschemas to schema objects', () => {
    const schema = createDraft202012Schema({
      type: 'object',
      properties: {
        anything: true,
        either: { anyOf: [true, { type: 'string' }] },
        nothing: false,
        tags: { type: 'array', items: false }
      },
      additionalProperties: false
    });

    expect(converter.convert(schema)?.schema).toEqual({
      type: 'object',
      properties: {
        anything: {},
        either: { anyOf: [{}, { type: 'string' }] },
        nothing: { not: {} },
        tags: { type: 'array', items: { not: {} } }
      },
      additionalProperties: false
    });
  });

  it('should convert draft-2020-12 base64 content to the byte format', () => {
    const schema = createDraft202012Schema({
      type: 'string',
      contentEncoding: 'base64',
      contentMediaType: 'image/png'
    });

    expect(converter.convert(schema)?.schema).toEqual({
      type: 'string',
      format: 'byte'
    });
  });

  it('should drop draft-2020-12 keywords that OpenAPI 3.0 does not have', () => {
    const schema = createDraft202012Schema({
      $id: 'https://example.com/pet',
      $comment: 'A pet',
      type: 'object',
      properties: { name: { type: 'string' } },
      dependentRequired: { name: ['kind'] },
      if: { required: ['name'] },
      then: { required: ['kind'] },
      else: { required: [] },
      patternProperties: { '^x-': { type: 'string' } },
      propertyNames: { maxLength: 10 },
      unevaluatedProperties: false,
      'x-pet': true
    });

    expect(converter.convert(schema)?.schema).toEqual({
      type: 'object',
      properties: { name: { type: 'string' } },
      'x-pet': true
    });
  });

  it('should convert draft-2020-12 definitions into components', () => {
    const schema = createDraft202012Schema({
      $ref: '#/$defs/Owner',
      $defs: {
        Address: {
          type: 'object',
          properties: {
            lines: {
              type: 'array',
              prefixItems: [{ type: 'string' }],
              items: false
            }
          }
        },
        Owner: {
          type: 'object',
          properties: {
            address: { $ref: '#/$defs/Address', description: 'Home' },
            phone: { type: ['string', 'null'] }
          }
        }
      }
    });

    expect(converter.convert(schema)).toEqual({
      schema: { $ref: '#/components/schemas/Owner' },
      components: {
        Address: {
          type: 'object',
          properties: {
            lines: { type: 'array', items: { type: 'string' }, maxItems: 1 }
          }
        },
        Owner: {
          type: 'object',
          properties: {
            address: {
              description: 'Home',
              allOf: [{ $ref: '#/components/schemas/Address' }]
            },
            phone: { type: 'string', nullable: true }
          }
        }
      }
    });
  });

  it('should keep draft-2020-12 const, default, enum and examples values as they are', () => {
    const schema = createDraft202012Schema({
      type: 'object',
      properties: {
        link: {
          type: 'object',
          const: { $ref: 'notes/1', label: 'First note' },
          default: { $ref: 'notes/2', type: ['string', 'null'] },
          examples: [{ prefixItems: [true], exclusiveMinimum: 0 }]
        },
        shape: {
          type: 'object',
          enum: [{ anyOf: [{ type: 'null' }] }, { contentEncoding: 'base64' }]
        }
      }
    });

    expect(converter.convert(schema)?.schema).toEqual({
      type: 'object',
      properties: {
        link: {
          type: 'object',
          enum: [{ $ref: 'notes/1', label: 'First note' }],
          default: { $ref: 'notes/2', type: ['string', 'null'] },
          example: { prefixItems: [true], exclusiveMinimum: 0 }
        },
        shape: {
          type: 'object',
          enum: [{ anyOf: [{ type: 'null' }] }, { contentEncoding: 'base64' }]
        }
      }
    });
  });

  it('should convert zod standard schemas', () => {
    const converted = converter.convert(
      z.object({
        id: z.string(),
        tags: z.array(z.number())
      }),
      'input'
    );

    expect(converted?.schema).toEqual(
      expect.objectContaining({
        type: 'object',
        properties: {
          id: { type: 'string' },
          tags: {
            type: 'array',
            items: { type: 'number' }
          }
        },
        required: ['id', 'tags']
      })
    );
  });

  it('should preserve OpenAPI-specific metadata from zod conversion', () => {
    const converted = converter.convert(
      z.object({
        name: z.string().meta({
          description: 'cat name',
          example: 'Milo'
        })
      }),
      'input'
    );

    expect(converted?.schema).toEqual(
      expect.objectContaining({
        properties: {
          name: {
            type: 'string',
            description: 'cat name',
            example: 'Milo'
          }
        }
      })
    );
  });

  it('should convert zod unions, enums, and nested OpenAPI metadata', () => {
    const converted = converter.convert(
      z.object({
        species: z.enum(['cat', 'dog']).meta({
          title: 'Species',
          description: 'Species enum from Zod',
          example: 'cat'
        }),
        contact: z
          .union([
            z.string().email(),
            z.object({
              phone: z.string().meta({
                description: 'Phone number from Zod',
                example: '123-456'
              })
            })
          ])
          .meta({
            title: 'PreferredContact',
            description: 'Preferred contact from Zod',
            examples: ['owner@example.com']
          }),
        profile: z
          .object({
            nickname: z.string().meta({
              description: 'Nested nickname from Zod',
              example: 'Captain Whiskers'
            }),
            notes: z.string().default('Indoor only').meta({
              description: 'Nested notes from Zod',
              example: 'Indoor only',
              deprecated: true
            })
          })
          .meta({
            title: 'CatProfile',
            description: 'Nested cat profile from Zod'
          })
      }),
      'input'
    );

    expect(converted?.schema).toEqual(
      expect.objectContaining({
        properties: expect.objectContaining({
          species: {
            type: 'string',
            enum: ['cat', 'dog'],
            title: 'Species',
            description: 'Species enum from Zod',
            example: 'cat'
          },
          contact: expect.objectContaining({
            title: 'PreferredContact',
            description: 'Preferred contact from Zod'
          }),
          profile: expect.objectContaining({
            title: 'CatProfile',
            description: 'Nested cat profile from Zod',
            properties: expect.objectContaining({
              nickname: {
                type: 'string',
                description: 'Nested nickname from Zod',
                example: 'Captain Whiskers'
              },
              notes: expect.objectContaining({
                type: 'string',
                default: 'Indoor only',
                description: 'Nested notes from Zod',
                example: 'Indoor only',
                deprecated: true
              })
            })
          })
        })
      })
    );

    const unionBranches =
      (converted?.schema as any).properties.contact.anyOf ??
      (converted?.schema as any).properties.contact.oneOf;
    expect(unionBranches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'string', format: 'email' }),
        expect.objectContaining({
          type: 'object',
          properties: expect.objectContaining({
            phone: {
              type: 'string',
              description: 'Phone number from Zod',
              example: '123-456'
            }
          })
        })
      ])
    );
    expect((converted?.schema as any).properties.contact.example).toBe(
      'owner@example.com'
    );
    expect(
      (converted?.schema as any).properties.contact.examples
    ).toBeUndefined();
  });

  it('should convert valibot standard schemas', () => {
    const converted = converter.convert(
      v.object({
        page: v.number(),
        search: v.optional(v.string())
      }),
      'input'
    );

    expect(converted?.schema).toEqual({
      type: 'object',
      properties: {
        page: { type: 'number' },
        search: { type: 'string' }
      },
      required: ['page']
    });
  });

  it('should preserve OpenAPI-specific metadata from valibot conversion', () => {
    const converted = converter.convert(
      v.object({
        name: v.pipe(v.string(), v.description('cat name')),
        search: v.pipe(v.optional(v.string()), v.title('Search term'))
      }),
      'input'
    );

    expect(converted?.schema).toEqual({
      type: 'object',
      properties: {
        name: { type: 'string', description: 'cat name' },
        search: { type: 'string', title: 'Search term' }
      },
      required: ['name']
    });
  });

  it('should convert valibot unions, enums, and nested metadata', () => {
    const converted = converter.convert(
      v.object({
        mode: v.pipe(
          v.picklist(['simple', 'advanced']),
          v.description('Mode enum from Valibot'),
          v.examples(['simple'])
        ),
        filter: v.pipe(
          v.union([
            v.string(),
            v.object({
              nested: v.pipe(
                v.string(),
                v.description('Nested filter from Valibot'),
                v.examples(['persian'])
              )
            })
          ]),
          v.title('FilterTitle'),
          v.description('Filter union from Valibot')
        ),
        details: v.pipe(
          v.object({
            label: v.pipe(
              v.string(),
              v.description('Nested label from Valibot'),
              v.examples(['primary'])
            ),
            flags: v.pipe(
              v.array(v.boolean()),
              v.title('Flag list from Valibot')
            )
          }),
          v.title('Details title from Valibot'),
          v.description('Nested details from Valibot')
        )
      }),
      'input'
    );

    expect(converted?.schema).toEqual(
      expect.objectContaining({
        properties: expect.objectContaining({
          mode: expect.objectContaining({
            type: 'string',
            enum: ['simple', 'advanced'],
            description: 'Mode enum from Valibot'
          }),
          filter: expect.objectContaining({
            title: 'FilterTitle',
            description: 'Filter union from Valibot'
          }),
          details: expect.objectContaining({
            title: 'Details title from Valibot',
            description: 'Nested details from Valibot',
            properties: expect.objectContaining({
              label: expect.objectContaining({
                type: 'string',
                description: 'Nested label from Valibot'
              }),
              flags: expect.objectContaining({
                type: 'array',
                title: 'Flag list from Valibot'
              })
            })
          })
        })
      })
    );

    const filterBranches =
      (converted?.schema as any).properties.filter.anyOf ??
      (converted?.schema as any).properties.filter.oneOf;
    expect(filterBranches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'string' }),
        expect.objectContaining({
          type: 'object',
          properties: expect.objectContaining({
            nested: expect.objectContaining({
              type: 'string',
              description: 'Nested filter from Valibot'
            })
          })
        })
      ])
    );
    expect((converted?.schema as any).properties.mode.example).toBe('simple');
    expect((converted?.schema as any).properties.mode.examples).toBeUndefined();
    expect(
      (converted?.schema as any).properties.details.properties.label.example
    ).toBe('primary');
    expect(
      (converted?.schema as any).properties.details.properties.label.examples
    ).toBeUndefined();
  });

  describe.each([
    ['the built-in conversion', undefined],
    ['a custom converter', testStandardSchemaConverter]
  ])('definitions of several schemas with %s', (_, schemaConverter) => {
    const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

    function convertAll(
      ...conversions: [schema: ZodType, schemaType: 'input' | 'output'][]
    ) {
      const converter = new StandardSchemaOpenApiConverter(schemaConverter);
      const schemas: Record<string, SchemaObject> = {};
      const converted = conversions.map(
        ([schema, schemaType]) =>
          converter.convertInto(schema, schemas, schemaType) as SchemaObject
      );
      return { converted, schemas };
    }

    const Category = z.object({
      name: z.string(),
      get children() {
        return z.array(Category);
      }
    });
    const Folder = z.object({
      path: z.string(),
      get folders() {
        return z.array(Folder);
      }
    });

    it('should keep the unnamed definitions of two recursive schemas apart', () => {
      const { converted, schemas } = convertAll(
        [z.object({ category: Category }), 'input'],
        [z.object({ folder: Folder }), 'input'],
        [z.object({ category: Category }), 'input']
      );

      expect(converted.map(({ properties }) => properties)).toEqual([
        { category: ref('__schema0') },
        { folder: ref('__schema0Input') },
        { category: ref('__schema0') }
      ]);
      expect(schemas).toEqual({
        __schema0: expect.objectContaining({
          properties: {
            name: { type: 'string' },
            children: { type: 'array', items: ref('__schema0') }
          }
        }),
        __schema0Input: expect.objectContaining({
          properties: {
            path: { type: 'string' },
            folders: { type: 'array', items: ref('__schema0Input') }
          }
        })
      });
    });

    it('should convert a recursive schema without a name to a definition', () => {
      const { converted, schemas } = convertAll([Category, 'input']);

      expect(converted).toEqual([ref('__schema0')]);
      expect(schemas.__schema0.properties?.children).toEqual({
        type: 'array',
        items: ref('__schema0')
      });
    });

    it('should keep the input and the output of a named schema apart', () => {
      const User = z
        .object({ role: z.string().default('user') })
        .meta({ id: 'User' });
      const Team = z.object({ users: z.array(User) }).meta({ id: 'Team' });

      const { converted, schemas } = convertAll(
        [Team, 'input'],
        [Team, 'output'],
        [Team, 'input'],
        [User, 'output']
      );

      expect(converted).toEqual([
        ref('Team'),
        ref('TeamOutput'),
        ref('Team'),
        ref('UserOutput')
      ]);
      expect(Object.keys(schemas).sort()).toEqual([
        'Team',
        'TeamOutput',
        'User',
        'UserOutput'
      ]);
      expect(schemas.User.required).toBeUndefined();
      expect(schemas.UserOutput.required).toEqual(['role']);
      expect(schemas.Team.properties?.users).toEqual({
        type: 'array',
        items: ref('User')
      });
      expect(schemas.TeamOutput.properties?.users).toEqual({
        type: 'array',
        items: ref('UserOutput')
      });
    });

    it('should share the definition when the input and the output have the same shape', () => {
      const User = z.object({ role: z.string() }).meta({ id: 'User' });

      const { converted, schemas } = convertAll(
        [User, 'input'],
        [User, 'output']
      );

      expect(converted).toEqual([ref('User'), ref('User')]);
      expect(Object.keys(schemas)).toEqual(['User']);
    });

    it('should reuse a definition that refers to a renamed one', () => {
      const User = z
        .object({ role: z.string().default('user') })
        .meta({ id: 'User' });
      const Team = z.object({ users: z.array(User) }).meta({ id: 'Team' });

      const { converted, schemas } = convertAll(
        [User, 'output'],
        [Team, 'input'],
        [Team, 'input']
      );

      expect(converted).toEqual([ref('User'), ref('Team'), ref('Team')]);
      expect(Object.keys(schemas).sort()).toEqual([
        'Team',
        'User',
        'UserInput'
      ]);
    });

    it('should compare with a definition that refers to a missing one', () => {
      const User = z.object({ role: z.string() }).meta({ id: 'User' });
      const Team = z.object({ owner: User }).meta({ id: 'Team' });
      const schemas: Record<string, SchemaObject> = {
        Team: {
          type: 'object',
          properties: { owner: ref('User') },
          required: ['owner']
        }
      };

      const converted = new StandardSchemaOpenApiConverter(
        schemaConverter
      ).convertInto(Team, schemas);

      expect(converted).toEqual(ref('Team'));
      expect(Object.keys(schemas)).toEqual(['Team', 'User']);
    });

    it('should share the definition of a schema with a generated default value', () => {
      const Task = z
        .object({ id: z.string().default(() => crypto.randomUUID()) })
        .meta({ id: 'Task' });

      const { converted } = convertAll([Task, 'input'], [Task, 'input']);

      expect(converted).toEqual([ref('Task'), ref('Task')]);
    });

    it('should number the definitions of several schemas with the same name', () => {
      const named = (shape: ZodType) =>
        z.object({ value: shape }).meta({ id: 'Item' });

      const { converted } = convertAll(
        [named(z.string()), 'input'],
        [named(z.number()), 'input'],
        [named(z.boolean()), 'input'],
        [named(z.boolean()), 'input']
      );

      expect(converted).toEqual([
        ref('Item'),
        ref('ItemInput'),
        ref('ItemInput2'),
        ref('ItemInput2')
      ]);
    });
  });

  it('should return undefined when a standard schema cannot be converted', () => {
    expect(
      converter.convert({
        '~standard': {
          version: 1,
          vendor: 'test',
          validate: (value: unknown) => ({ value })
        }
      })
    ).toBeUndefined();
  });

  it('should normalize const to enum for OpenAPI 3.0 compatibility', () => {
    const converted = converter.convert(
      z.object({
        kind: z.literal('cat')
      }),
      'input'
    );

    expect(converted?.schema).toEqual(
      expect.objectContaining({
        properties: {
          kind: {
            type: 'string',
            enum: ['cat']
          }
        }
      })
    );
    expect((converted?.schema as any).properties.kind.const).toBeUndefined();
  });

  it('should narrow const to the constant value even when a wider enum is present', () => {
    const converted = converter.convert({
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value }),
        jsonSchema: {
          input: () => ({
            type: 'object',
            properties: {
              kind: { type: 'string', const: 'a', enum: ['a', 'b'] }
            }
          })
        }
      }
    });

    expect((converted?.schema as any).properties.kind).toEqual({
      type: 'string',
      enum: ['a']
    });
  });

  it('should not treat property names as schema keywords inside nested definitions', () => {
    const converted = converter.convert({
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value }),
        jsonSchema: {
          input: () => ({
            type: 'object',
            properties: {
              node: { $ref: '#/$defs/Node' }
            },
            $defs: {
              Node: {
                type: 'object',
                properties: {
                  // A property whose name collides with a schema keyword, one
                  // level down from the root schema.
                  const: { type: 'string' },
                  nested: {
                    type: 'object',
                    properties: {
                      examples: { type: 'boolean' }
                    }
                  }
                }
              }
            }
          })
        }
      }
    });

    expect(converted?.components.Node).toEqual({
      type: 'object',
      properties: {
        const: { type: 'string' },
        nested: {
          type: 'object',
          properties: {
            examples: { type: 'boolean' }
          }
        }
      }
    });
  });

  it('should normalize const and examples inside definitions', () => {
    const converted = converter.convert({
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value }),
        jsonSchema: {
          input: () => ({
            $ref: '#/$defs/Kind',
            $defs: {
              Kind: {
                type: 'object',
                properties: {
                  kind: { type: 'string', const: 'cat' },
                  label: { type: 'string', examples: ['first', 'second'] }
                }
              }
            }
          })
        }
      }
    });

    expect((converted?.components.Kind as any).properties).toEqual({
      kind: { type: 'string', enum: ['cat'] },
      // OpenAPI 3.0 uses a singular "example" keyword.
      label: { type: 'string', example: 'first' }
    });
  });

  it('should rewrite a root-level $ref to the components location', () => {
    // Named/registered schemas convert to a bare `$ref` at the root; leaving it
    // pointing at "#/$defs/..." would dangle, since definitions are emitted
    // under "#/components/schemas/...".
    const converted = converter.convert({
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value }),
        jsonSchema: {
          input: () => ({
            $ref: '#/$defs/Cat',
            $defs: {
              Cat: { type: 'object', properties: { name: { type: 'string' } } }
            }
          })
        }
      }
    });

    expect(converted?.schema).toEqual({ $ref: '#/components/schemas/Cat' });
    expect(converted?.components.Cat).toEqual({
      type: 'object',
      properties: { name: { type: 'string' } }
    });
  });

  it('should rewrite a root-level $ref returned by a custom converter', () => {
    const customConverter = new StandardSchemaOpenApiConverter(() => ({
      schema: { $ref: '#/$defs/Tag' } as any,
      components: { Tag: { type: 'object' } as any }
    }));

    const converted = customConverter.convert({
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value })
      }
    });

    expect(converted?.schema).toEqual({ $ref: '#/components/schemas/Tag' });
  });

  it('should rewrite refs while preserving sibling keywords', () => {
    const converted = converter.convert({
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value }),
        jsonSchema: {
          input: () => ({
            type: 'object',
            properties: {
              tag: {
                $ref: '#/definitions/Tag',
                description: 'Sibling description'
              }
            },
            definitions: {
              Tag: { type: 'object', properties: { id: { type: 'string' } } }
            }
          })
        }
      }
    });

    expect((converted?.schema as any).properties.tag).toEqual({
      $ref: '#/components/schemas/Tag',
      description: 'Sibling description'
    });
    expect(converted?.components.Tag).toBeDefined();
  });

  it('should rewrite refs inside composition keywords and arrays', () => {
    const converted = converter.convert({
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value }),
        jsonSchema: {
          input: () => ({
            type: 'object',
            properties: {
              items: {
                type: 'array',
                items: { $ref: '#/$defs/Item' }
              },
              either: {
                anyOf: [{ $ref: '#/$defs/Item' }, { type: 'null' }]
              }
            },
            $defs: {
              Item: { type: 'object', properties: { id: { type: 'string' } } }
            }
          })
        }
      }
    });

    const schema = converted?.schema as any;
    expect(schema.properties.items.items).toEqual({
      $ref: '#/components/schemas/Item'
    });
    expect(schema.properties.either.anyOf[0]).toEqual({
      $ref: '#/components/schemas/Item'
    });
  });

  it('should not treat property names as schema keywords', () => {
    const converted = converter.convert({
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value }),
        jsonSchema: {
          input: () => ({
            type: 'object',
            properties: {
              const: { type: 'string' },
              examples: { type: 'number' },
              name: { type: 'string' }
            },
            required: ['const', 'examples', 'name']
          })
        }
      }
    });

    // A property literally named "const"/"examples" must survive untouched.
    expect(converted?.schema).toEqual({
      type: 'object',
      properties: {
        const: { type: 'string' },
        examples: { type: 'number' },
        name: { type: 'string' }
      },
      required: ['const', 'examples', 'name']
    });
  });

  it('should keep default and example values that are not plain objects as they are', () => {
    class MailSettings {
      host = 'smtp.example.com';
      password = 'secret';

      toJSON() {
        return { host: this.host };
      }
    }
    const settings = new MailSettings();
    const createdAt = new Date('2024-01-01T00:00:00.000Z');

    const converted = converter.convert({
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value: unknown) => ({ value }),
        jsonSchema: {
          input: () => ({
            type: 'object',
            properties: {
              mail: { $ref: '#/$defs/Mail' },
              createdAt: {
                type: 'string',
                default: createdAt,
                examples: [createdAt]
              },
              nested: { type: 'object', default: { mail: settings } }
            },
            $defs: {
              Mail: { type: 'object', default: settings, enum: [settings] }
            }
          })
        }
      }
    });

    const schema = converted?.schema as any;
    expect(schema.properties.createdAt.default).toBe(createdAt);
    expect(schema.properties.createdAt.example).toBe(createdAt);
    expect(schema.properties.nested.default.mail).toBe(settings);
    expect(converted?.components.Mail.default).toBe(settings);
    expect(converted?.components.Mail.enum?.[0]).toBe(settings);
    expect(JSON.parse(JSON.stringify(converted))).toEqual({
      schema: {
        type: 'object',
        properties: {
          mail: { $ref: '#/components/schemas/Mail' },
          createdAt: {
            type: 'string',
            default: '2024-01-01T00:00:00.000Z',
            example: '2024-01-01T00:00:00.000Z'
          },
          nested: {
            type: 'object',
            default: { mail: { host: 'smtp.example.com' } }
          }
        }
      },
      components: {
        Mail: {
          type: 'object',
          default: { host: 'smtp.example.com' },
          enum: [{ host: 'smtp.example.com' }]
        }
      }
    });
  });
});

const testStandardSchemaConverter: StandardSchemaConverter = (
  schema,
  { schemaType }
) => {
  if (isZodStandardSchema(schema)) {
    const converted = createSchema(schema, {
      io: schemaType,
      openapiVersion: '3.0.0'
    });
    return {
      schema: converted.schema as SchemaObject | ReferenceObject,
      components: converted.components as unknown as Record<
        string,
        SchemaObject
      >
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
    (typeof schema === 'object' || typeof schema === 'function') &&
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

/**
 * A function-shaped standard schema whose vendor, like Effect's, only
 * produces the JSON Schema targets and throws for `openapi-3.0`.
 */
const createDraft202012Schema = (jsonSchema: Record<string, unknown>) =>
  Object.assign((value: unknown) => value, {
    '~standard': {
      version: 1,
      vendor: 'test',
      validate: (value: unknown) => ({ value }),
      jsonSchema: {
        input: ({ target }: { target: string }) => {
          if (target !== 'draft-2020-12') {
            throw new Error(`Unsupported target: ${target}`);
          }

          return jsonSchema;
        }
      }
    }
  });
