import isPlainObject from 'es-toolkit/compat/isPlainObject';
import mapValues from 'es-toolkit/compat/mapValues';
import omit from 'es-toolkit/compat/omit';
import {
  ReferenceObject,
  SchemaObject
} from '../interfaces/open-api-spec.interface.js';
import { wrapRefInAllOf } from './wrap-ref-in-all-of.util.js';

type UnknownRecord = Record<string, any>;

const NULLABLE_COMBINATOR_KEYS = ['anyOf', 'oneOf'] as const;

const COMBINATOR_KEYS = ['allOf', 'anyOf', 'oneOf'] as const;

const COMPONENTS_REF_PREFIX = '#/components/schemas/';

/**
 * The keywords of an OpenAPI 3.0 Schema Object. Every other keyword (`$id`,
 * `$comment`, `if`/`then`/`else`, `patternProperties`, `dependentRequired`,
 * `unevaluatedProperties`, …) has no 3.0 equivalent and is dropped, apart
 * from `x-` extensions.
 *
 * @see https://spec.openapis.org/oas/v3.0.3#properties
 * @see https://spec.openapis.org/oas/v3.0.3#fixed-fields-19
 */
const OAS30_KEYWORDS = new Set([
  '$ref',
  'additionalProperties',
  'allOf',
  'anyOf',
  'default',
  'deprecated',
  'description',
  'discriminator',
  'enum',
  'example',
  'exclusiveMaximum',
  'exclusiveMinimum',
  'externalDocs',
  'format',
  'items',
  'maxItems',
  'maxLength',
  'maxProperties',
  'maximum',
  'minItems',
  'minLength',
  'minProperties',
  'minimum',
  'multipleOf',
  'not',
  'nullable',
  'oneOf',
  'pattern',
  'properties',
  'readOnly',
  'required',
  'title',
  'type',
  'uniqueItems',
  'writeOnly',
  'xml'
]);

/**
 * Converts a JSON Schema 2020-12 schema, whose `$ref`s already point at
 * `#/components/schemas/`, into an OpenAPI 3.0 Schema Object. `components`
 * are the schemas those references point at; a nullable reference takes the
 * `type` of its target, since 3.0 only applies `nullable` next to a `type`.
 *
 * Values of `default`, `enum` and `example` are data rather than schemas, so
 * they are kept as they are.
 *
 * @see https://spec.openapis.org/oas/v3.0.3#schema-object
 * @see https://json-schema.org/draft/2020-12/json-schema-core
 */
export const convertDraft202012ToOas30 = (
  schema: unknown,
  components: Record<string, unknown> = {}
): SchemaObject | ReferenceObject => {
  // JSON Schema 2020-12, section 4.3.2: `true` accepts every instance and
  // `false` none, while every 3.0 subschema has to be a Schema Object.
  // https://json-schema.org/draft/2020-12/json-schema-core#section-4.3.2
  if (typeof schema === 'boolean') {
    return schema ? {} : { not: {} };
  }

  if (!isPlainObject(schema)) {
    return schema as SchemaObject;
  }

  const record = schema as UnknownRecord;
  const isNullOnly =
    record.type === 'null' ||
    (Array.isArray(record.type) &&
      record.type.length === 1 &&
      record.type[0] === 'null');
  const { isNullable, schema: withoutNull } = isNullOnly
    ? { isNullable: false, schema: omit(record, ['type']) }
    : splitNull(record);
  const converted = [
    convertPrefixItems,
    convertSubschemas,
    convertExclusiveBounds,
    convertContentEncoding,
    pickOas30Keywords,
    convertTypeArray
  ].reduce(
    (currentSchema, convert) => convert(currentSchema, components),
    withoutNull
  );
  let nullable = converted;
  if (isNullOnly) {
    nullable = restrictToNull(converted);
  } else if (
    isNullable ||
    (Array.isArray(converted.enum) && converted.enum.includes(null))
  ) {
    nullable = markNullable(converted, components) ?? converted;
  }

  return typeof nullable.$ref === 'string'
    ? wrapRefInAllOf(nullable as ReferenceObject & UnknownRecord)
    : nullable;
};

// OpenAPI 3.0 needs an explicit type for nullable; the enum limits that
// nullable type to the null value alone.
const restrictToNull = (schema: UnknownRecord): UnknownRecord =>
  Array.isArray(schema.enum) && !schema.enum.includes(null)
    ? { ...omit(schema, ['enum']), not: {} }
    : { ...schema, type: 'string', nullable: true, enum: [null] };

const isNullSchema = (schema: unknown) =>
  isPlainObject(schema) &&
  Object.keys(schema as UnknownRecord).length === 1 &&
  (schema as UnknownRecord).type === 'null';

/**
 * Takes `null` out of `type` and out of `anyOf`/`oneOf`, as 3.0 has no `null`
 * type. A union that is left with a single member is merged into the schema,
 * so `anyOf: [{ type: 'string' }, { type: 'null' }]` can become a nullable
 * string.
 *
 * @see https://spec.openapis.org/oas/v3.0.3#data-types
 */
const splitNull = (
  schema: UnknownRecord
): { isNullable: boolean; schema: UnknownRecord } => {
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  const nonNullTypes = types.filter((type) => type !== 'null');
  const hasNullType = nonNullTypes.length < types.length;
  const withoutNullType = hasNullType
    ? nonNullTypes.length === 0
      ? omit(schema, ['type'])
      : {
          ...schema,
          type: nonNullTypes.length === 1 ? nonNullTypes[0] : nonNullTypes
        }
    : schema;

  const combinator = NULLABLE_COMBINATOR_KEYS.find(
    (key) =>
      Array.isArray(withoutNullType[key]) &&
      withoutNullType[key].some(isNullSchema)
  );
  if (!combinator) {
    return { isNullable: hasNullType, schema: withoutNullType };
  }

  const members = withoutNullType[combinator].filter(
    (member: unknown) => !isNullSchema(member)
  );
  const siblings = omit(withoutNullType, [combinator]);
  const [onlyMember] = members;
  if (members.length === 1 && isPlainObject(onlyMember)) {
    // Keywords next to the union (a `description`, say) describe the whole
    // schema, so they win over the member's.
    const merged = splitNull({ ...onlyMember, ...siblings });

    return { isNullable: true, schema: merged.schema };
  }

  return {
    isNullable: true,
    schema:
      members.length === 0 ? siblings : { ...siblings, [combinator]: members }
  };
};

/**
 * 3.0's `items` "MUST be an object and not an array", so a tuple's
 * `prefixItems` become a single `items` schema that any of its members
 * match, as a 3.0 tuple is usually described.
 *
 * @see https://spec.openapis.org/oas/v3.0.3#properties
 * @see https://json-schema.org/draft/2020-12/json-schema-core#section-10.3.1.1
 */
const convertPrefixItems = (schema: UnknownRecord) => {
  if (!Array.isArray(schema.prefixItems)) {
    return schema;
  }

  const { items, maxItems, prefixItems } = schema;
  // `items` applies to the elements after the tuple, so it only adds to the
  // union when there can be more elements than the tuple has.
  const isClosed =
    items === false ||
    (typeof maxItems === 'number' && maxItems <= prefixItems.length);
  const members = isClosed
    ? prefixItems
    : [...prefixItems, isPlainObject(items) ? items : {}];
  const distinctMembers = [
    ...new Map(
      members.map((member: unknown) => [JSON.stringify(member), member])
    ).values()
  ];
  const withoutTuple = omit(schema, ['items', 'prefixItems']);
  const withMaxItems =
    items === false
      ? {
          ...withoutTuple,
          maxItems: Math.min(maxItems ?? Infinity, prefixItems.length)
        }
      : withoutTuple;

  if (distinctMembers.length === 0) {
    return withMaxItems;
  }

  return {
    ...withMaxItems,
    items:
      distinctMembers.length === 1
        ? distinctMembers[0]
        : { anyOf: distinctMembers }
  };
};

const convertSubschemas = (
  schema: UnknownRecord,
  components: Record<string, unknown>
) => {
  const convert = (subschema: unknown) =>
    convertDraft202012ToOas30(subschema, components);

  return mapValues(schema, (value, key) => {
    if (key === 'properties' && isPlainObject(value)) {
      return mapValues(value, convert);
    }

    if (
      (COMBINATOR_KEYS as readonly string[]).includes(key) &&
      Array.isArray(value)
    ) {
      return value.map(convert);
    }

    // 3.0's `additionalProperties` "can be boolean or object", unlike the
    // other subschemas.
    if (
      key === 'items' ||
      key === 'not' ||
      (key === 'additionalProperties' && typeof value !== 'boolean')
    ) {
      return convert(value);
    }

    return value;
  });
};

/**
 * In 2020-12 `exclusiveMinimum` holds the bound itself; in 3.0 it is a
 * boolean that qualifies `minimum`. When both bounds are present, the
 * stricter one is kept.
 *
 * @see https://json-schema.org/draft/2020-12/json-schema-validation#section-6.2.5
 * @see https://json-schema.org/draft/2020-12/json-schema-validation#section-6.2.3
 */
const convertExclusiveBounds = (schema: UnknownRecord) => {
  const withMinimum = convertExclusiveBound(
    schema,
    'exclusiveMinimum',
    'minimum',
    (exclusive, bound) => exclusive >= bound
  );

  return convertExclusiveBound(
    withMinimum,
    'exclusiveMaximum',
    'maximum',
    (exclusive, bound) => exclusive <= bound
  );
};

const convertExclusiveBound = (
  schema: UnknownRecord,
  exclusiveKey: 'exclusiveMaximum' | 'exclusiveMinimum',
  boundKey: 'maximum' | 'minimum',
  isStricter: (exclusive: number, bound: number) => boolean
) => {
  const exclusive = schema[exclusiveKey];
  if (typeof exclusive !== 'number') {
    return schema;
  }

  const bound = schema[boundKey];
  if (typeof bound === 'number' && !isStricter(exclusive, bound)) {
    return omit(schema, [exclusiveKey]);
  }

  return { ...schema, [boundKey]: exclusive, [exclusiveKey]: true };
};

/**
 * 3.0 describes base64-encoded strings with the `byte` format.
 *
 * @see https://spec.openapis.org/oas/v3.0.3#data-types
 * @see https://json-schema.org/draft/2020-12/json-schema-validation#section-8.3
 */
const convertContentEncoding = (schema: UnknownRecord) =>
  schema.contentEncoding === 'base64' && schema.format === undefined
    ? { ...schema, format: 'byte' }
    : schema;

const pickOas30Keywords = (schema: UnknownRecord) =>
  Object.fromEntries(
    Object.entries(schema).filter(
      ([key]) => OAS30_KEYWORDS.has(key) || key.startsWith('x-')
    )
  );

/**
 * A 3.0 `type` "MUST be a string", so several types become a union. `anyOf`
 * is used rather than `oneOf`, as an integer matches both `integer` and
 * `number`.
 *
 * @see https://spec.openapis.org/oas/v3.0.3#properties
 */
const convertTypeArray = (schema: UnknownRecord) => {
  if (!Array.isArray(schema.type)) {
    return schema;
  }

  const union = schema.type.map((type: string) => ({ type }));
  const withoutType = omit(schema, ['type']);
  if (withoutType.anyOf === undefined) {
    return { ...withoutType, anyOf: union };
  }

  return {
    ...withoutType,
    allOf: [...(withoutType.allOf ?? []), { anyOf: union }]
  };
};

/**
 * 3.0 only applies `nullable` to a schema with an explicit `type`. A
 * reference takes its target's `type`, wrapped in `allOf` as the schema
 * object factory does for nullable models; a union gets it on its first
 * member that can take it. Returns `undefined` when there is no `type` to
 * mark.
 *
 * @see https://spec.openapis.org/oas/v3.0.3#fixed-fields-19
 */
const markNullable = (
  schema: UnknownRecord,
  components: Record<string, unknown>
): UnknownRecord | undefined => {
  if (typeof schema.type === 'string') {
    return { ...schema, nullable: true };
  }

  if (typeof schema.$ref === 'string') {
    const type = getReferencedType(schema.$ref, components);
    if (!type) {
      return undefined;
    }

    return wrapRefInAllOf({
      ...(schema as ReferenceObject),
      nullable: true,
      type
    });
  }

  const combinator = NULLABLE_COMBINATOR_KEYS.find((key) =>
    Array.isArray(schema[key])
  );
  if (!combinator) {
    return undefined;
  }

  const members: UnknownRecord[] = schema[combinator];
  const index = members.findIndex(
    (member) => markNullable(member, components) !== undefined
  );
  if (index === -1) {
    return undefined;
  }

  return {
    ...schema,
    [combinator]: members.map((member, memberIndex) =>
      memberIndex === index ? markNullable(member, components) : member
    )
  };
};

const getReferencedType = (
  $ref: string,
  components: Record<string, unknown>
) => {
  if (!$ref.startsWith(COMPONENTS_REF_PREFIX)) {
    return undefined;
  }

  // The name is a JSON Pointer token, where `~1` stands for `/` and `~0`
  // for `~`.
  // https://www.rfc-editor.org/rfc/rfc6901#section-4
  const name = $ref
    .slice(COMPONENTS_REF_PREFIX.length)
    .replaceAll('~1', '/')
    .replaceAll('~0', '~');
  const component = components[name];
  if (!isPlainObject(component)) {
    return undefined;
  }

  const types = [(component as UnknownRecord).type]
    .flat()
    .filter((type) => typeof type === 'string' && type !== 'null');

  return types.length === 1 ? (types[0] as string) : undefined;
};
