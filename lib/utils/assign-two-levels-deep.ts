/**
 * Merge one level deeper than a regular Object.assign().
 *
 * @example
 *
 * ```
 * const a = {foo: {bar: 1, baz: 2, bag: {x : 1}}};
 * const b = {foo: {baz: 3, bag: {y: 2}}};
 *
 * assignTwoLevelsDeep(a, b);
 *
 * // a is {foo: {bar: 1, baz: 3, bag: {y: 2}}}
 * ```
 */
export function assignTwoLevelsDeep<TObject, T>(_dest: TObject, ...args: T[]) {
  const dest = _dest as TObject & T;

  for (const arg of args) {
    for (const [key, value] of Object.entries(arg ?? {}) as Array<
      [keyof T, T[keyof T]]
    >) {
      // Only plain objects can be merged a level deeper. Anything else (e.g. a
      // primitive or array `x-` extension in `components`) replaces the previous
      // value as-is instead of being spread into an object of its indices.
      dest[key] = (
        isPlainObject(value)
          ? { ...(isPlainObject(dest[key]) ? dest[key] : {}), ...value }
          : value
      ) as (TObject & T)[keyof T];
    }
  }

  return dest;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
