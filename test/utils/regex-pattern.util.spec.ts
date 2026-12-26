import { matches } from 'class-validator';
import {
  regexToPattern,
  toCaseInsensitivePattern
} from '../../lib/utils/regex-pattern.util';

describe('regexToPattern', () => {
  it('returns the source when there is no `i` flag', () => {
    expect(regexToPattern('^[a-z]+$')).toBe('^[a-z]+$');
    expect(regexToPattern('^[a-z]+$', 'gm')).toBe('^[a-z]+$');
  });

  it('writes both cases of each letter for the `i` flag', () => {
    expect(regexToPattern('^[a-z]+$', 'i')).toBe('^[a-zA-Z]+$');
    expect(regexToPattern('^abc$', 'i')).toBe('^[aA][bB][cC]$');
    expect(regexToPattern('^[A-F0-9]{6}$', 'i')).toBe('^[A-F0-9a-f]{6}$');
    expect(regexToPattern('[^a-z]', 'i')).toBe('[^a-zA-Z]');
    expect(regexToPattern('(?<id>x)\\d', 'i')).toBe('(?<id>[xX])\\d');
  });

  it('keeps the source when the pattern cannot be rewritten exactly', () => {
    for (const source of [
      '(a)\\1',
      '\\x41',
      'caf\u00e9',
      '(?i:a)',
      '\\e',
      '[\\B]',
      '[\\05-~]'
    ]) {
      expect(toCaseInsensitivePattern(source, 'i')).toBeUndefined();
      expect(regexToPattern(source, 'i')).toBe(source);
    }
    expect(regexToPattern('^[a-z]+$', 'iu')).toBe('^[a-z]+$');
  });

  it('accepts the same strings as class-validator with the `i` flag', () => {
    const sources = [
      '^[a-z]+$',
      '^[a-z0-9_-]{3,16}$',
      '^[A-F\\d]+$',
      '[^a-z]',
      '[Z-c]',
      '[a-]',
      '[\\x41-\\x5a]',
      '^[^\\t-\\r]+$',
      '[\\d--Z]',
      '^(?:foo|bar)\\.com$'
    ];
    const values = [
      'abc',
      'ABC',
      'aBc',
      'a-B_9',
      '[',
      '`',
      '_',
      '-',
      'FOO.com',
      'foo.COM',
      'Bar.Com',
      'z',
      'Z',
      '9F',
      '\u00e9',
      ''
    ];

    for (const source of sources) {
      const documented = new RegExp(regexToPattern(source, 'i'));
      for (const value of values) {
        expect(documented.test(value), `${source} on "${value}"`).toBe(
          matches(value, source, 'i')
        );
      }
    }
  });
});
