import { assignTwoLevelsDeep } from '../../lib/utils/assign-two-levels-deep';

describe('assignTwoLevelsDeep', () => {
  it('merges one level deeper than Object.assign', () => {
    const dest = {
      schemas: { Cat: { type: 'object' }, Dog: { type: 'object' } }
    };
    assignTwoLevelsDeep(dest, {
      schemas: { Dog: { type: 'string' }, Fish: {} }
    });
    expect(dest).toEqual({
      schemas: { Cat: { type: 'object' }, Dog: { type: 'string' }, Fish: {} }
    });
  });

  it('preserves non-object values such as x- extensions in components', () => {
    const dest = assignTwoLevelsDeep(
      {},
      { 'x-version': '1.0', 'x-tags': ['a', 'b'], 'x-count': 2 },
      { schemas: { Cat: { type: 'object' } } }
    );
    expect(dest).toEqual({
      'x-version': '1.0',
      'x-tags': ['a', 'b'],
      'x-count': 2,
      schemas: { Cat: { type: 'object' } }
    });
  });

  it('lets a later non-object value replace an earlier object and vice versa', () => {
    expect(
      assignTwoLevelsDeep({}, { 'x-foo': { bar: 1 } }, { 'x-foo': 'baz' })
    ).toEqual({
      'x-foo': 'baz'
    });
    expect(
      assignTwoLevelsDeep({}, { 'x-foo': 'baz' }, { 'x-foo': { bar: 1 } })
    ).toEqual({
      'x-foo': { bar: 1 }
    });
  });
});
