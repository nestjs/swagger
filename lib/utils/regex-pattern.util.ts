const LOWER_A = 0x61;
const LOWER_Z = 0x7a;
const UPPER_A = 0x41;
const UPPER_Z = 0x5a;
const CASE_OFFSET = LOWER_A - UPPER_A;

// Escapes whose meaning doesn't change with the `i` flag. Any other escaped
// letter is either a literal letter or a backreference, so it is not rewritten.
const CASELESS_ESCAPES = new Set('dDwWsSB');

// Escapes for one control character, a range can start or end with them
const CONTROL_ESCAPES: Record<string, number> = {
  '0': 0,
  b: 8,
  t: 9,
  n: 10,
  v: 11,
  f: 12,
  r: 13
};

function isLetter(code: number): boolean {
  return (
    (code >= LOWER_A && code <= LOWER_Z) || (code >= UPPER_A && code <= UPPER_Z)
  );
}

function swapCase(code: number): number {
  return code >= LOWER_A ? code - CASE_OFFSET : code + CASE_OFFSET;
}

/**
 * Reads an escape at `index` (the position of the `\`) and returns its length
 * and, for an escape that stands for one character, its code point.
 */
function readEscape(
  source: string,
  index: number
): { length: number; code?: number } | undefined {
  const next = source[index + 1];
  if (next === undefined) {
    return undefined;
  }
  if (next === 'x') {
    const hex = source.slice(index + 2, index + 4);
    return /^[0-9a-fA-F]{2}$/.test(hex)
      ? { length: 4, code: parseInt(hex, 16) }
      : undefined;
  }
  if (next === 'u') {
    const hex = source.slice(index + 2, index + 6);
    return /^[0-9a-fA-F]{4}$/.test(hex)
      ? { length: 6, code: parseInt(hex, 16) }
      : undefined;
  }
  if (next === 'c') {
    const letter = source.charCodeAt(index + 2);
    return isLetter(letter) ? { length: 3, code: letter % 32 } : undefined;
  }
  // A backreference or a legacy octal escape such as `\05`
  if (/^(?:[1-9]|0\d)/.test(source.slice(index + 1, index + 3))) {
    return undefined;
  }
  if (next in CONTROL_ESCAPES) {
    return { length: 2, code: CONTROL_ESCAPES[next] };
  }
  if (/[a-zA-Z]/.test(next)) {
    return CASELESS_ESCAPES.has(next) ? { length: 2 } : undefined;
  }
  return { length: 2, code: next.charCodeAt(0) };
}

/**
 * Rewrites one character class so that it also lists the other case of every
 * ASCII letter it contains. Returns the class and its length in `source`.
 */
function expandClass(
  source: string,
  start: number
): { text: string; length: number } | undefined {
  let index = start + 1;
  let text = '[';
  if (source[index] === '^') {
    text += '^';
    index++;
  }
  const extra: string[] = [];

  // Reads one class atom and returns its code point, or `null` for an escape
  // such as `\d` that stands for a set of characters.
  const readAtom = (): { code: number | null; raw: string } | undefined => {
    if (source[index] === '\\') {
      const escape = readEscape(source, index);
      // `\B` is the letter B in a class
      if (!escape || source[index + 1] === 'B') {
        return undefined;
      }
      const raw = source.slice(index, index + escape.length);
      index += escape.length;
      return { code: escape.code ?? null, raw };
    }
    const char = source[index];
    index++;
    // A literal `-` is escaped, so the letters added at the end of the class
    // can't turn it into a range
    return { code: char.charCodeAt(0), raw: char === '-' ? '\\-' : char };
  };

  const isRangeDash = () =>
    source[index] === '-' &&
    index + 1 < source.length &&
    source[index + 1] !== ']';

  while (index < source.length && source[index] !== ']') {
    let low = readAtom();
    let canStartRange = true;
    if (low?.code === null && isRangeDash()) {
      // In `[\d-x]` the `-` and the `x` are both literal
      index++;
      text += `${low.raw}\\-`;
      low = readAtom();
      canStartRange = false;
    }
    if (!low) {
      return undefined;
    }
    if (low.code === null) {
      text += low.raw;
      continue;
    }
    let high = low;
    if (canStartRange && isRangeDash()) {
      index++;
      const atom = readAtom();
      if (!atom || atom.code === null) {
        return undefined;
      }
      high = atom;
      text += `${low.raw}-${high.raw}`;
    } else {
      text += low.raw;
    }

    const from = low.code;
    const to = high.code as number;
    if (to > 0x7f) {
      return undefined;
    }
    for (const [caseStart, caseEnd] of [
      [LOWER_A, LOWER_Z],
      [UPPER_A, UPPER_Z]
    ]) {
      const overlapStart = Math.max(from, caseStart);
      const overlapEnd = Math.min(to, caseEnd);
      if (overlapStart > overlapEnd) {
        continue;
      }
      const swappedStart = String.fromCharCode(swapCase(overlapStart));
      const swappedEnd = String.fromCharCode(swapCase(overlapEnd));
      extra.push(
        overlapStart === overlapEnd
          ? swappedStart
          : `${swappedStart}-${swappedEnd}`
      );
    }
  }
  if (source[index] !== ']') {
    return undefined;
  }
  return { text: text + extra.join('') + ']', length: index + 1 - start };
}

/**
 * OpenAPI `pattern` has no flags, so a case-insensitive regular expression
 * loses its `i` flag in the document. This writes the other case of every
 * ASCII letter into the pattern instead (`^[a-z]+$` becomes `^[a-zA-Z]+$`).
 *
 * Returns `undefined` when the pattern can't be rewritten exactly: with the
 * `u` or `v` flag (Unicode case folding), non-ASCII characters,
 * backreferences, escaped letters or inline modifiers.
 */
export function toCaseInsensitivePattern(
  source: string,
  flags = ''
): string | undefined {
  if (/[uv]/.test(flags)) {
    return undefined;
  }
  let result = '';
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    const code = source.charCodeAt(index);
    if (code > 0x7f) {
      return undefined;
    }
    if (char === '\\') {
      const escape = readEscape(source, index);
      if (!escape || (escape.code !== undefined && isLetter(escape.code))) {
        return undefined;
      }
      result += source.slice(index, index + escape.length);
      index += escape.length;
    } else if (char === '[') {
      const expanded = expandClass(source, index);
      if (!expanded) {
        return undefined;
      }
      result += expanded.text;
      index += expanded.length;
    } else if (char === '(' && source[index + 1] === '?') {
      const group = /^\(\?(?::|=|!|<=|<!|<[A-Za-z_$][\w$]*>)/.exec(
        source.slice(index)
      );
      if (!group) {
        return undefined;
      }
      result += group[0];
      index += group[0].length;
    } else if (isLetter(code)) {
      result += `[${char}${String.fromCharCode(swapCase(code))}]`;
      index++;
    } else {
      result += char;
      index++;
    }
  }
  return result;
}

/**
 * The `pattern` to document for a regular expression and its flags.
 */
export function regexToPattern(source: string, flags = ''): string {
  return flags.includes('i')
    ? (toCaseInsensitivePattern(source, flags) ?? source)
    : source;
}
