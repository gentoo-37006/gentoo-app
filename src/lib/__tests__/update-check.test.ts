import { describe, expect, it } from 'vitest';
import { deployId, updateToOffer } from '../update-check';

describe('deployId', () => {
  it('prefers the id, then the commit, then the version', () => {
    expect(deployId({ id: 'abc', commit: 'def', version: '1.0.0' })).toBe('abc');
    expect(deployId({ commit: 'def', version: '1.0.0' })).toBe('def');
    expect(deployId({ version: '1.0.0' })).toBe('1.0.0');
  });
  it('is empty when the manifest is missing or names nothing', () => {
    expect(deployId(null)).toBe('');
    expect(deployId({})).toBe('');
    expect(deployId({ id: '' })).toBe('');
  });
});

describe('updateToOffer', () => {
  it('offers a deploy made from a different commit', () => {
    expect(updateToOffer('aaa', 'bbb', null)).toBe('bbb');
  });
  it('stays quiet when the running build is the newest deploy', () => {
    expect(updateToOffer('aaa', 'aaa', null)).toBeNull();
  });
  it('stays quiet when either side is unknown', () => {
    expect(updateToOffer('', 'bbb', null)).toBeNull();
    expect(updateToOffer('aaa', '', null)).toBeNull();
  });
  it('"Later" silences that deploy but not the next one', () => {
    expect(updateToOffer('aaa', 'bbb', 'bbb')).toBeNull();
    expect(updateToOffer('aaa', 'ccc', 'bbb')).toBe('ccc');
  });
});
