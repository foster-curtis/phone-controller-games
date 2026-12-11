// Debug hooks (SPEC §12.11): params only in debug, groups found by glob, no duplicate hook names.
import { describe, expect, it } from 'vitest';
import {
  buildDebugApi,
  collectDebugGroups,
  loadDebugGroups,
  NO_DEBUG,
  readDebugParams,
  type DebugGroup,
} from '../index';

describe('readDebugParams', () => {
  it('ignores every param outside debug (never in a normal room)', () => {
    expect(readDebugParams('?timeScale=5&seed=3&map=x&bots=2', false)).toEqual(NO_DEBUG);
  });

  it('parses and clamps the params in debug', () => {
    expect(readDebugParams('?debug=1&timeScale=4&seed=42&map=test-zoo-4&bots=2', true)).toEqual({
      debug: true,
      timeScale: 4,
      seed: 42,
      map: 'test-zoo-4',
      bots: 2,
    });
    expect(readDebugParams('?timeScale=999&bots=9&seed=2.7', true)).toMatchObject({
      timeScale: 20,
      bots: 4,
      seed: 2,
    });
    expect(readDebugParams('?timeScale=-1&bots=x&seed=', true)).toMatchObject({
      timeScale: 1,
      bots: 0,
      seed: null,
      map: null,
    });
  });
});

describe('debug groups', () => {
  it('finds the group files in the folder', () => {
    const names = loadDebugGroups().map((g) => g.name);
    expect(names).toContain('params');
  });

  it('merges groups into one api and returns the params', () => {
    const params = readDebugParams('?seed=9', true);
    const api = buildDebugApi({ params });
    expect((api.params as () => unknown)()).toEqual(params);
  });

  it('throws on a hook name used twice', () => {
    const a: DebugGroup = { name: 'a', hooks: () => ({ x: () => 1 }) };
    const b: DebugGroup = { name: 'b', hooks: () => ({ x: () => 2 }) };
    expect(() => buildDebugApi({ params: NO_DEBUG }, [a, b])).toThrow(/"x" in b and a/);
  });

  it('collects groups in path order and skips modules without one', () => {
    const g = (name: string): DebugGroup => ({ name, hooks: () => ({}) });
    const groups = collectDebugGroups({
      './z.ts': { group: g('z') },
      './a.ts': { group: g('a') },
      './n.ts': {},
    });
    expect(groups.map((x) => x.name)).toEqual(['a', 'z']);
  });
});
