import { Logger } from '@nestjs/common';
import type { StandardJSONSchemaV1 } from '@standard-schema/spec';
import isPlainObject from 'es-toolkit/compat/isPlainObject';
import mapValues from 'es-toolkit/compat/mapValues';
import omit from 'es-toolkit/compat/omit';
import type {
  StandardSchemaConversionResult,
  StandardSchemaConverter,
  StandardSchemaObject
} from '../interfaces/swagger-document-options.interface.js';
import {
  ReferenceObject,
  SchemaObject
} from '../interfaces/open-api-spec.interface.js';
import { convertDraft202012ToOas30 } from '../utils/draft-2020-12-to-oas30.util.js';

/**
 * JSON Schema keywords whose value is a map of names to schemas. The map itself
 * is not a schema, so its keys must not be treated as schema keywords.
 */
const SCHEMA_MAP_KEYWORDS = new Set([
  'properties',
  'patternProperties',
  'dependentSchemas',
  '$defs',
  'definitions'
]);

/**
 * JSON Schema keywords whose value is arbitrary user data rather than a
 * schema. Rewriting them as schemas would corrupt values that happen to
 * carry schema-looking keys: a `default` of `{ const: 'x' }` would come out
 * as `{ enum: ['x'] }`, and a `$ref` inside an example would be rewritten
 * as if it pointed at a component. `x-` extensions are data for the same
 * reason.
 */
const DATA_KEYWORDS = new Set([
  'const',
  'default',
  'enum',
  'example',
  'examples'
]);

export interface ConvertedStandardSchema {
  schema: SchemaObject | ReferenceObject;
  components: Record<string, SchemaObject>;
}

export class StandardSchemaOpenApiConverter {
  private readonly logger = new Logger(StandardSchemaOpenApiConverter.name);

  constructor(private readonly schemaConverter?: StandardSchemaConverter) {}

  /**
   * Converts the given standard schema and merges any resulting definitions
   * into the document's shared component map.
   */
  convertInto(
    schema: unknown,
    schemas: Record<string, SchemaObject>,
    schemaType: 'input' | 'output' = 'input'
  ): SchemaObject | ReferenceObject | undefined {
    const convertedSchema = this.convert(schema, schemaType);
    if (!convertedSchema) {
      return undefined;
    }

    Object.assign(schemas, convertedSchema.components);
    return convertedSchema.schema;
  }

  convert(
    schema: unknown,
    schemaType: 'input' | 'output' = 'input'
  ): ConvertedStandardSchema | undefined {
    if (!this.isStandardSchema(schema)) {
      return undefined;
    }

    return this.convertSchema(schema, schemaType);
  }

  private convertSchema(
    schema: StandardSchemaObject,
    schemaType: 'input' | 'output'
  ): ConvertedStandardSchema | undefined {
    const customSchema = this.schemaConverter?.(schema, { schemaType });
    if (customSchema) {
      return this.normalizeCustomConvertedSchema(customSchema);
    }

    if (!this.hasStandardJsonSchema(schema)) {
      return undefined;
    }

    const standard = schema['~standard'];
    const convert = standard.jsonSchema?.[schemaType];
    if (!convert) {
      return undefined;
    }

    let convertedSchema: unknown;
    try {
      convertedSchema = convert({ target: 'openapi-3.0' });
    } catch (error) {
      const draft202012Schema = this.convertDraft202012Schema(convert);
      if (draft202012Schema) {
        return draft202012Schema;
      }

      // Function-shaped schemas used to be skipped, so one whose vendor can't
      // produce OpenAPI 3.0 is documented as it was rather than failing the
      // whole document.
      if (typeof schema === 'function') {
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `Skipping a "${standard.vendor}" standard schema that could not be converted to OpenAPI 3.0 (${reason}). Pass a "standardSchemaConverter" to SwaggerModule.createDocument() to document it.`
        );
        return undefined;
      }
      throw error;
    }
    if (!convertedSchema || typeof convertedSchema !== 'object') {
      return undefined;
    }

    return this.normalizeConvertedSchema(
      convertedSchema as Record<string, unknown>
    );
  }

  /**
   * Vendors only have to support the JSON Schema targets, and throw for one
   * they don't support, such as `openapi-3.0`. Their `draft-2020-12` output
   * is converted to OpenAPI 3.0 instead. Returns `undefined` when that target
   * throws as well.
   *
   * @see https://standardschema.dev/json-schema#the-interface
   */
  private convertDraft202012Schema(
    convert: StandardJSONSchemaV1.Converter['input']
  ): ConvertedStandardSchema | undefined {
    let convertedSchema: unknown;
    try {
      convertedSchema = convert({ target: 'draft-2020-12' });
    } catch {
      return undefined;
    }
    if (!isPlainObject(convertedSchema)) {
      return undefined;
    }

    const { components, schema } = this.normalizeConvertedSchema(
      convertedSchema as Record<string, unknown>
    );

    return {
      components: mapValues(
        components,
        (component) =>
          convertDraft202012ToOas30(component, components) as SchemaObject
      ),
      schema: convertDraft202012ToOas30(schema, components)
    };
  }

  private isStandardSchema(schema: unknown): schema is StandardSchemaObject {
    // Some vendors' schemas are functions carrying `~standard`, such as an
    // ArkType `type(...)`, which `@nestjs/common` validates as well.
    return !!(
      schema &&
      (typeof schema === 'object' || typeof schema === 'function') &&
      '~standard' in schema
    );
  }

  private hasStandardJsonSchema(
    schema: StandardSchemaObject
  ): schema is StandardJSONSchemaV1 {
    const standard = schema['~standard'];
    return !!standard && 'jsonSchema' in standard;
  }

  private normalizeCustomConvertedSchema(
    convertedSchema: StandardSchemaConversionResult
  ): ConvertedStandardSchema {
    return {
      // `rewriteValue` is used here (rather than `rewriteDefinitionRefs`) so a
      // schema that is itself a `$ref` gets its reference rewritten too.
      schema: this.rewriteValue(convertedSchema.schema) as
        SchemaObject | ReferenceObject,
      components: this.rewriteComponents(convertedSchema.components || {})
    };
  }

  private normalizeConvertedSchema(
    schema: Record<string, unknown>
  ): ConvertedStandardSchema {
    return {
      schema: this.rewriteValue(
        omit(schema, ['$defs', 'definitions', '$schema'])
      ) as SchemaObject | ReferenceObject,
      components: this.rewriteComponents(
        Object.fromEntries(this.getDefinitionEntries(schema)) as Record<
          string,
          SchemaObject
        >
      )
    };
  }

  private rewriteComponents(
    components: Record<string, SchemaObject>
  ): Record<string, SchemaObject> {
    const rewrittenComponents: Record<string, SchemaObject> = {};
    for (const [name, definition] of Object.entries(components)) {
      rewrittenComponents[name] = this.rewriteDefinitionRefs(
        definition as Record<string, unknown>
      ) as SchemaObject;
    }
    return rewrittenComponents;
  }

  private getDefinitionEntries(schema: Record<string, unknown>) {
    const definitions = schema.$defs || schema.definitions;
    if (!definitions || typeof definitions !== 'object') {
      return [];
    }
    return Object.entries(definitions as Record<string, unknown>);
  }

  private rewriteDefinitionRefs(
    value: Record<string, unknown> | unknown[],
    isSchema = true
  ) {
    if (Array.isArray(value)) {
      return value.map((item) => this.rewriteValue(item));
    }

    const rewrittenValue: Record<string, unknown> = {};
    for (const [key, currentValue] of Object.entries(value)) {
      // The `isSchema` guard matters: inside a schema map the keys are
      // property names, so a property called `default` or `x-total` is a
      // schema that still has to be rewritten.
      const rewrittenChild =
        isSchema && (DATA_KEYWORDS.has(key) || key.startsWith('x-'))
          ? currentValue
          : isSchema && SCHEMA_MAP_KEYWORDS.has(key)
            ? this.rewriteSchemaMap(currentValue)
            : this.rewriteValue(currentValue);

      if (rewrittenChild !== undefined) {
        rewrittenValue[key] = rewrittenChild;
      }
    }

    // Keyword maps (e.g. `properties`) are not schemas themselves, so their
    // keys must never be interpreted as schema keywords.
    return isSchema
      ? this.normalizeSchemaExamples(rewrittenValue)
      : rewrittenValue;
  }

  private rewriteSchemaMap(value: unknown) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return this.rewriteValue(value);
    }

    return this.rewriteDefinitionRefs(value as Record<string, unknown>, false);
  }

  private rewriteValue(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map((item) => this.rewriteValue(item));
    }

    // Schemas are plain objects. Anything else (e.g. a `Date` or a class
    // instance used as a `default` or an example) is a value and is kept as
    // is: copying it key by key would drop its prototype, and with it the
    // `toJSON()` that decides how it is serialized.
    if (!isPlainObject(value)) {
      return value;
    }

    const currentValue = value as Record<string, unknown>;
    if (typeof currentValue.$ref === 'string') {
      return {
        ...this.rewriteDefinitionRefs(omit(currentValue, ['$ref'])),
        $ref: currentValue.$ref
          .replace('#/$defs/', '#/components/schemas/')
          .replace('#/definitions/', '#/components/schemas/')
      };
    }

    return this.rewriteDefinitionRefs(currentValue);
  }

  private normalizeSchemaExamples(value: Record<string, unknown>) {
    const normalizedConstValue = this.normalizeSchemaConst(value);

    if (
      !Array.isArray(normalizedConstValue.examples) ||
      normalizedConstValue.example !== undefined
    ) {
      return normalizedConstValue;
    }

    const [firstExample] = normalizedConstValue.examples;
    return {
      ...omit(normalizedConstValue, ['examples']),
      example: firstExample
    };
  }

  private normalizeSchemaConst(value: Record<string, unknown>) {
    if (!('const' in value)) {
      return value;
    }

    // OpenAPI 3.0 has no `const` keyword. A sibling `enum` is always widened
    // compared to `const`, so the single constant value wins.
    return {
      ...omit(value, ['const']),
      enum: [value.const]
    };
  }
}
