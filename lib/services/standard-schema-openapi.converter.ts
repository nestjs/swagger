import { Logger } from '@nestjs/common';
import type { StandardJSONSchemaV1 } from '@standard-schema/spec';
import isEqualWith from 'es-toolkit/compat/isEqualWith';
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
import { getSchemaPath } from '../utils/get-schema-path.util.js';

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

    const { components, schema: rootSchema } = this.renameConflicts(
      convertedSchema,
      schemas,
      schemaType
    );
    Object.assign(schemas, components);
    return rootSchema;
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

  /**
   * Renames the definitions whose name already belongs to a different one in
   * the document. A named schema can have another shape as an input than as an
   * output (e.g. a property with a default value is only optional in the
   * input), and vendors number the definitions of recursive schemas from zero
   * in every conversion.
   */
  private renameConflicts(
    { schema, components }: ConvertedStandardSchema,
    schemas: Record<string, SchemaObject>,
    schemaType: 'input' | 'output'
  ): ConvertedStandardSchema {
    const refPrefix = getSchemaPath('');
    const isRef = (value: unknown): value is string =>
      typeof value === 'string' && value.startsWith(refPrefix);

    // Definitions refer to each other, possibly under a new name in the
    // document, so what they refer to is compared, and not the names.
    const isSameDefinition = (
      name: string,
      documentName: string,
      compared = new Set<string>()
    ): boolean => {
      if (!components[name] || !schemas[documentName]) {
        return name === documentName;
      }
      const pair = JSON.stringify([name, documentName]);
      if (compared.has(pair)) {
        return true;
      }
      compared.add(pair);
      return isEqualWith(
        this.omitVolatileKeywords(components[name]),
        this.omitVolatileKeywords(schemas[documentName]),
        (left, right) =>
          isRef(left) && isRef(right)
            ? isSameDefinition(
                left.slice(refPrefix.length),
                right.slice(refPrefix.length),
                compared
              )
            : undefined
      );
    };

    const suffix = schemaType === 'input' ? 'Input' : 'Output';
    const renamed = new Map<string, string>();
    for (const name of Object.keys(components)) {
      let newName = name;
      for (
        let attempt = 1;
        (newName !== name && components[newName]) ||
        (schemas[newName] && !isSameDefinition(name, newName));
        attempt++
      ) {
        newName = name + suffix + (attempt > 1 ? attempt : '');
      }
      renamed.set(refPrefix + name, refPrefix + newName);
    }

    const renameRefs = <T>(value: T) =>
      this.replaceStrings(value, (text) => renamed.get(text) ?? text) as T;
    return {
      schema: renameRefs(schema),
      components: Object.fromEntries(
        Object.entries(components).map(([name, definition]) => [
          renameRefs(refPrefix + name).slice(refPrefix.length),
          renameRefs(definition)
        ])
      )
    };
  }

  /**
   * Leaves out what can differ between two conversions of the same schema: Zod
   * adds `additionalProperties: false` to objects of an output, and evaluates a
   * default value such as `() => randomUUID()` every time.
   */
  private omitVolatileKeywords(definition: unknown) {
    return JSON.parse(
      JSON.stringify(definition, (key, value) =>
        (key === 'additionalProperties' && value === false) ||
        // An object is the schema of a property named "default"
        (key === 'default' && !isPlainObject(value))
          ? undefined
          : value
      )
    );
  }

  private replaceStrings(
    value: unknown,
    replace: (text: string, key?: string) => string,
    key?: string
  ): unknown {
    if (typeof value === 'string') {
      return replace(value, key);
    }
    if (Array.isArray(value)) {
      return value.map((item) => this.replaceStrings(item, replace));
    }
    return isPlainObject(value)
      ? mapValues(value as Record<string, unknown>, (child, childKey) =>
          this.replaceStrings(child, replace, childKey)
        )
      : value;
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
    convertedSchema: Record<string, unknown>
  ): ConvertedStandardSchema {
    const schema = this.extractRecursiveRoot(convertedSchema);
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

  /**
   * A schema can refer to itself as `#`, which is the whole document in
   * OpenAPI. Such a schema becomes a definition that it can refer to.
   */
  private extractRecursiveRoot(
    schema: Record<string, unknown>
  ): Record<string, unknown> {
    const definitions = Object.fromEntries(this.getDefinitionEntries(schema));
    let index = 0;
    while (definitions[`__schema${index}`]) {
      index++;
    }

    const name = `__schema${index}`;
    let isRecursive = false;
    const { $defs, ...root } = this.replaceStrings(
      {
        ...omit(schema, ['$defs', 'definitions', '$schema']),
        $defs: definitions
      },
      (text, key) => {
        if (key !== '$ref' || text !== '#') {
          return text;
        }
        isRecursive = true;
        return `#/$defs/${name}`;
      }
    ) as { $defs: Record<string, unknown> };

    return isRecursive
      ? { $ref: `#/$defs/${name}`, $defs: { ...$defs, [name]: root } }
      : schema;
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
      const rewrittenChild =
        isSchema && SCHEMA_MAP_KEYWORDS.has(key)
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
