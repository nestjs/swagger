import { SwaggerTypesMapper } from '../../lib/services/swagger-types-mapper';

describe('SwaggerTypesMapper', () => {
  let mapper: SwaggerTypesMapper;

  beforeEach(() => {
    mapper = new SwaggerTypesMapper();
  });

  describe('mapParamTypes', () => {
    it('should move `multipleOf` into the schema for type-based parameters', () => {
      const params = [
        {
          name: 'count',
          in: 'query',
          required: true,
          type: Number,
          multipleOf: 5
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).not.toHaveProperty('multipleOf');
      expect(result[0].schema).toEqual({
        type: 'number',
        multipleOf: 5
      });
    });

    it('should move `multipleOf` into the schema for array parameters', () => {
      const params = [
        {
          name: 'counts',
          in: 'query',
          required: true,
          type: Number,
          isArray: true,
          multipleOf: 5
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).not.toHaveProperty('multipleOf');
      expect(result[0].schema.type).toBe('array');
    });

    it('should move schema-only keywords into the schema and drop `readOnly` for type-based parameters', () => {
      const params = [
        {
          name: 'id',
          in: 'query',
          required: true,
          type: String,
          readOnly: true,
          writeOnly: false,
          xml: { name: 'id' },
          not: { enum: [''] },
          discriminator: { propertyName: 'kind' },
          externalDocs: { url: 'https://example.com/ids' }
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'id',
        in: 'query',
        required: true,
        schema: {
          type: 'string',
          writeOnly: false,
          xml: { name: 'id' },
          not: { enum: [''] },
          discriminator: { propertyName: 'kind' },
          externalDocs: { url: 'https://example.com/ids' }
        }
      });
    });

    it('should move schema-only keywords into an explicit parameter schema and drop `readOnly`', () => {
      const params = [
        {
          name: 'id',
          in: 'query',
          required: true,
          schema: { type: 'string', format: 'uuid' },
          readOnly: true,
          externalDocs: { url: 'https://example.com/ids' }
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'id',
        in: 'query',
        required: true,
        schema: {
          type: 'string',
          format: 'uuid',
          externalDocs: { url: 'https://example.com/ids' }
        }
      });
    });

    it('should move OpenAPI 3.1 schema keywords into the schema for type-based parameters', () => {
      const params = [
        {
          name: 'token',
          in: 'path',
          required: true,
          type: 'string',
          format: 'base64url',
          contentEncoding: 'base64url',
          contentMediaType: 'application/octet-stream',
          const: 'abc'
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'token',
        in: 'path',
        required: true,
        schema: {
          type: 'string',
          format: 'base64url',
          contentEncoding: 'base64url',
          contentMediaType: 'application/octet-stream',
          const: 'abc'
        }
      });
    });

    it('should move OpenAPI 3.1 schema keywords into an explicit parameter schema', () => {
      const params = [
        {
          name: 'token',
          in: 'path',
          required: true,
          schema: { type: 'string' },
          contentEncoding: 'base64url'
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'token',
        in: 'path',
        required: true,
        schema: { type: 'string', contentEncoding: 'base64url' }
      });
    });

    it('should not merge structural keywords like `not` into an explicit parameter schema', () => {
      const params = [
        {
          name: 'pet',
          in: 'query',
          required: true,
          schema: { $ref: '#/components/schemas/Pet' },
          not: { type: 'null' },
          discriminator: { propertyName: 'kind' }
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'pet',
        in: 'query',
        required: true,
        schema: { $ref: '#/components/schemas/Pet' }
      });
    });

    it('should move string length constraints of array parameters to the items', () => {
      const params = [
        {
          name: 'tags',
          in: 'query',
          required: false,
          type: String,
          isArray: true,
          minLength: 2,
          maxLength: 5,
          maxItems: 3
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'tags',
        in: 'query',
        required: false,
        schema: {
          type: 'array',
          maxItems: 3,
          items: { type: 'string', minLength: 2, maxLength: 5 }
        }
      });
    });

    it('should keep an explicit item constraint when merging array parameter options', () => {
      const schema = { type: 'array', items: { type: 'string', minLength: 7 } };
      const params = [
        {
          name: 'tags',
          in: 'query',
          required: false,
          schema,
          minLength: 2,
          maxLength: 8,
          maxItems: 3
        }
      ];

      const [result] = mapper.mapParamTypes(params as any);

      expect(result).toEqual({
        name: 'tags',
        in: 'query',
        required: false,
        schema: {
          type: 'array',
          maxItems: 3,
          items: { type: 'string', minLength: 7, maxLength: 8 }
        }
      });
      expect(schema.items).toEqual({ type: 'string', minLength: 7 });
    });

    it('should move numeric constraints of array parameters to the items', () => {
      const params = [
        {
          name: 'quantities',
          in: 'query',
          required: true,
          type: Number,
          isArray: true,
          minimum: 0,
          exclusiveMinimum: true,
          maximum: 100,
          exclusiveMaximum: true,
          multipleOf: 5
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'quantities',
        in: 'query',
        required: true,
        schema: {
          type: 'array',
          items: {
            type: 'number',
            minimum: 0,
            exclusiveMinimum: true,
            maximum: 100,
            exclusiveMaximum: true,
            multipleOf: 5
          }
        }
      });
    });

    it.each([
      ['a format', { type: 'string', format: 'uuid' }],
      ['a reference', { $ref: '#/components/schemas/Foo' }]
    ])('should keep explicit array items with %s', (_, items) => {
      const params = [
        { name: 'ids', in: 'query', required: true, isArray: true, items }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'ids',
        in: 'query',
        required: true,
        schema: { type: 'array', items }
      });
    });

    it('should move array `examples` into the schema for type-based parameters', () => {
      const params = [
        { name: 'term', in: 'query', type: String, examples: ['cat', 'dog'] }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'term',
        in: 'query',
        schema: { type: 'string', examples: ['cat', 'dog'] }
      });
    });

    it('should move array `examples` into the schema for array parameters', () => {
      const params = [
        {
          name: 'tags',
          in: 'query',
          type: String,
          isArray: true,
          examples: [['a'], ['b', 'c']]
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'tags',
        in: 'query',
        schema: {
          type: 'array',
          items: { type: 'string' },
          examples: [['a'], ['b', 'c']]
        }
      });
    });

    it('should move array `examples` next to a `$ref` parameter schema', () => {
      const params = [
        {
          name: 'kind',
          in: 'query',
          schema: { $ref: '#/components/schemas/Animal' },
          examples: ['dog']
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'kind',
        in: 'query',
        schema: {
          examples: ['dog'],
          allOf: [{ $ref: '#/components/schemas/Animal' }]
        }
      });
    });

    it('should keep the `examples` of an explicit parameter schema', () => {
      const params = [
        {
          name: 'id',
          in: 'path',
          schema: { type: 'string', examples: ['own'] },
          examples: ['param']
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'id',
        in: 'path',
        schema: { type: 'string', examples: ['own'] }
      });
    });

    it('should keep map `examples` on the parameter', () => {
      const params = [
        {
          name: 'q',
          in: 'query',
          type: String,
          examples: { a: { value: 'x' } }
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'q',
        in: 'query',
        examples: { a: { value: 'x' } },
        schema: { type: 'string' }
      });
    });

    it('should leave the `examples` of body parameters to the request body', () => {
      const params = [
        {
          name: 'body',
          in: 'body',
          schema: { $ref: '#/components/schemas/Cat' },
          examples: [{ name: 'Tom' }]
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual(params[0]);
    });

    it('should drop `exampleMaxDepth` from type-based parameters', () => {
      const params = [
        {
          name: 'tags',
          in: 'query',
          required: false,
          type: String,
          isArray: true,
          example: ['a'],
          exampleMaxDepth: 1
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'tags',
        in: 'query',
        required: false,
        schema: { type: 'array', items: { type: 'string' }, example: ['a'] }
      });
    });

    it('should drop `exampleMaxDepth` from parameters with an explicit schema', () => {
      const params = [
        {
          name: 'filter',
          in: 'query',
          required: true,
          schema: { type: 'object', example: { a: { b: 1 } } },
          exampleMaxDepth: 1
        }
      ];

      const result = mapper.mapParamTypes(params as any) as any[];

      expect(result[0]).toEqual({
        name: 'filter',
        in: 'query',
        required: true,
        schema: { type: 'object', example: { a: { b: 1 } } }
      });
    });

    it('should move a `required` list into the schema without modifying the given param', () => {
      const schema = { type: 'object' };
      const param = {
        name: 'x-context',
        in: 'header',
        required: ['tenant'],
        schema
      };

      const result = mapper.mapParamTypes([param] as any) as any[];

      expect(result[0]).toEqual({
        name: 'x-context',
        in: 'header',
        schema: { type: 'object', required: ['tenant'] }
      });
      expect(schema).toEqual({ type: 'object' });
      expect(param.required).toEqual(['tenant']);
    });
  });
});
