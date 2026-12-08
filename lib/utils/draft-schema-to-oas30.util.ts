type UnknownRecord = Record<string, unknown>;

const UNSUPPORTED_KEYWORDS = new Set([
  '$anchor',
  '$comment',
  '$dynamicAnchor',
  '$dynamicRef',
  '$id',
  '$schema',
  '$vocabulary',
  'additionalItems',
  'contains',
  'contentMediaType',
  'contentSchema',
  'dependencies',
  'dependentRequired',
  'dependentSchemas',
  'else',
  'if',
  'maxContains',
  'minContains',
  'patternProperties',
  'propertyNames',
  'then',
  'unevaluatedItems',
  'unevaluatedProperties'
]);

const SCHEMA_MAP_KEYWORDS = new Set(['$defs', 'definitions', 'properties']);

export function convertDraftSchemaToOas30(schema: unknown): unknown {
  return convertSchema(schema);
}

function convertSchema(value: unknown): unknown {
  if (typeof value === 'boolean') {
    return value ? {} : { not: {} };
  }
  if (!isRecord(value)) {
    return value;
  }
  return convertSchemaObject(value);
}

function convertSchemaObject(source: UnknownRecord): UnknownRecord {
  const result: UnknownRecord = {};
  const hasPrefixItems =
    Array.isArray(source.prefixItems) || Array.isArray(source.items);

  for (const [key, value] of Object.entries(source)) {
    if (
      key === '$ref' ||
      key === 'type' ||
      key === 'contentEncoding' ||
      key === 'exclusiveMinimum' ||
      key === 'exclusiveMaximum' ||
      key === 'prefixItems' ||
      key === 'items' ||
      key === 'additionalItems'
    ) {
      continue;
    }
    if (SCHEMA_MAP_KEYWORDS.has(key)) {
      if (isRecord(value)) {
        result[key] = mapSchemas(value);
      }
      continue;
    }
    if (key === 'additionalProperties') {
      result[key] = typeof value === 'boolean' ? value : convertSchema(value);
      continue;
    }
    if (key === 'allOf') {
      result[key] = Array.isArray(value) ? value.map(convertSchema) : value;
      continue;
    }
    if (key === 'anyOf' || key === 'oneOf') {
      if (Array.isArray(value)) {
        addUnion(result, key, value);
      }
      continue;
    }
    if (key === 'not') {
      result[key] = convertSchema(value);
      continue;
    }
    if (UNSUPPORTED_KEYWORDS.has(key)) {
      continue;
    }
    result[key] = value;
  }

  convertType(source, result);
  convertExclusiveBound(source, result, 'exclusiveMinimum', 'minimum');
  convertExclusiveBound(source, result, 'exclusiveMaximum', 'maximum');
  if (hasPrefixItems || source.items !== undefined) {
    convertItems(source, result);
  }
  convertContentEncoding(source, result);
  convertRefWithSiblings(source, result);

  return result;
}

function mapSchemas(schemas: UnknownRecord): UnknownRecord {
  const converted: UnknownRecord = {};
  for (const [name, schema] of Object.entries(schemas)) {
    converted[name] = convertSchema(schema);
  }
  return converted;
}

function convertType(source: UnknownRecord, result: UnknownRecord): void {
  const type = source.type;
  if (typeof type === 'string') {
    if (type === 'null') {
      Object.assign(result, nullSchema());
    } else {
      result.type = type;
    }
    return;
  }
  if (!Array.isArray(type)) {
    return;
  }

  const types = type.filter((item): item is string => typeof item === 'string');
  const nullable = types.includes('null');
  const remainingTypes = types.filter((item) => item !== 'null');

  if (remainingTypes.length === 0) {
    Object.assign(result, nullSchema());
    return;
  }

  if (remainingTypes.length === 1) {
    result.type = remainingTypes[0];
    if (nullable) {
      result.nullable = true;
    }
    return;
  }

  addUnion(
    result,
    'anyOf',
    remainingTypes.map((item) => ({
      type: item,
      ...(nullable ? { nullable: true } : {})
    }))
  );
}

function nullSchema(): UnknownRecord {
  return {
    type: 'string',
    nullable: true,
    enum: [null]
  };
}

function isNullSchema(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }
  if (value.type === 'null') {
    return true;
  }
  if (Array.isArray(value.type)) {
    const types = value.type.filter((item) => typeof item === 'string');
    return types.length > 0 && types.every((item) => item === 'null');
  }
  if (value.const === null) {
    return true;
  }
  return (
    Array.isArray(value.enum) &&
    value.enum.length === 1 &&
    value.enum[0] === null &&
    value.type === undefined
  );
}

function convertExclusiveBound(
  source: UnknownRecord,
  result: UnknownRecord,
  exclusiveKey: 'exclusiveMinimum' | 'exclusiveMaximum',
  boundKey: 'minimum' | 'maximum'
): void {
  const exclusive = source[exclusiveKey];
  const bound = source[boundKey];
  if (typeof exclusive === 'number') {
    if (typeof bound === 'number' && bound > exclusive) {
      return;
    }
    result[boundKey] = exclusive;
    result[exclusiveKey] = true;
    return;
  }
  if (exclusive === true && typeof bound === 'number') {
    result[exclusiveKey] = true;
  }
}

function convertItems(source: UnknownRecord, result: UnknownRecord): void {
  if (Array.isArray(source.prefixItems)) {
    const candidates = source.prefixItems.map(convertSchema);
    if (source.items !== undefined && source.items !== false) {
      candidates.push(convertSchema(source.items));
    }
    setItems(result, candidates);
    return;
  }

  if (Array.isArray(source.items)) {
    const candidates = source.items.map(convertSchema);
    if (
      source.additionalItems !== undefined &&
      source.additionalItems !== false
    ) {
      candidates.push(convertSchema(source.additionalItems));
    }
    setItems(result, candidates);
    return;
  }

  if (source.items !== undefined) {
    result.items = convertSchema(source.items);
  }
}

function setItems(result: UnknownRecord, candidates: unknown[]): void {
  const uniqueCandidates = Array.from(
    new Map(
      candidates.map((candidate) => [JSON.stringify(candidate), candidate])
    ).values()
  );

  if (uniqueCandidates.length === 0) {
    result.items = {};
  } else if (uniqueCandidates.length === 1) {
    result.items = uniqueCandidates[0];
  } else {
    result.items = { anyOf: uniqueCandidates };
  }
}

function convertContentEncoding(
  source: UnknownRecord,
  result: UnknownRecord
): void {
  if (source.contentEncoding === 'base64' && result.format === undefined) {
    result.format = 'byte';
  }
}

function convertRefWithSiblings(
  source: UnknownRecord,
  result: UnknownRecord
): void {
  if (typeof source.$ref !== 'string') {
    return;
  }

  const siblings = Object.keys(result).filter(
    (key) =>
      key !== '$ref' &&
      key !== '$defs' &&
      key !== 'definitions' &&
      key !== '$schema'
  );

  if (siblings.length === 0) {
    result.$ref = source.$ref;
    return;
  }

  result.allOf = [
    { $ref: source.$ref },
    ...(Array.isArray(result.allOf) ? result.allOf : [])
  ];
}

function addUnion(
  result: UnknownRecord,
  key: 'anyOf' | 'oneOf',
  branches: unknown[]
): void {
  const convertedBranches = applyNullBranches(branches);
  const existing = Array.isArray(result[key])
    ? (result[key] as unknown[])
    : undefined;

  if (existing) {
    result.allOf = [
      ...(Array.isArray(result.allOf) ? result.allOf : []),
      { [key]: existing },
      { [key]: convertedBranches }
    ];
    delete result[key];
    return;
  }

  if (convertedBranches.length === 1 && isRecord(convertedBranches[0])) {
    Object.assign(result, convertedBranches[0]);
    return;
  }

  result[key] = convertedBranches;
}

function applyNullBranches(branches: unknown[]): unknown[] {
  const nonNullBranches = branches.filter((branch) => !isNullSchema(branch));
  const hasNull = nonNullBranches.length !== branches.length;

  if (!hasNull) {
    return branches.map(convertSchema);
  }

  if (nonNullBranches.length === 0) {
    return [nullSchema()];
  }

  return nonNullBranches.map(convertSchema).map((branch) => {
    if (!isRecord(branch)) {
      return branch;
    }
    if (typeof branch.type === 'string') {
      return { ...branch, nullable: true };
    }
    return branch;
  });
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
