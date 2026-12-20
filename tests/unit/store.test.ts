import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITS } from '../../src/core/limits';
import { STORAGE_KEYS, createSiteConfig } from '../../src/core/model';
import { BUILTIN_THEMES } from '../../src/core/theme/builtins';

const mocks = vi.hoisted(() => {
  const state: Record<string, unknown> = {};
  return {
    state,
    get: vi.fn(async () => structuredClone(state)),
    set: vi.fn(async (items: Record<string, unknown>) => {
      Object.assign(state, structuredClone(items));
    }),
    clear: vi.fn(async () => {
      for (const key of Object.keys(state)) delete state[key];
    }),
  };
});

vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: { get: mocks.get, set: mocks.set, clear: mocks.clear },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  },
}));

const { StorageFullError, readStore, updateStore } = await import('../../src/core/storage/store');

beforeEach(() => {
  for (const key of Object.keys(mocks.state)) delete mocks.state[key];
  mocks.get.mockClear();
  mocks.set.mockClear();
  mocks.clear.mockClear();
});

describe('updateStore', () => {
  it('serializes concurrent read-modify-write cycles', async () => {
    const addSite = (siteId: string) =>
      updateStore((store) => ({
        result: null,
        changes: { sites: { ...store.sites, [siteId]: createSiteConfig(siteId) } },
      }));

    await Promise.all([addSite('a.example'), addSite('b.example')]);

    const store = await readStore();
    expect(Object.keys(store.sites).sort()).toEqual(['a.example', 'b.example']);
  });

  it('commits themes, sites, and settings in one storage write', async () => {
    const theme = {
      ...BUILTIN_THEMES[0]!,
      id: 'custom:atomic',
      name: 'Atomic',
      mode: 'custom' as const,
      builtin: false,
    };
    await updateStore(() => ({
      result: null,
      changes: {
        themes: [theme],
        sites: { 'example.com': createSiteConfig('example.com') },
        settings: {
          schemaVersion: 1,
          enabledEverywhere: false,
          onboarded: true,
          defaultThemeId: 'system',
          defaultLayout: 'single',
          syncThemes: false,
        },
      },
    }));

    expect(mocks.set).toHaveBeenCalledTimes(1);
    expect(Object.keys(mocks.set.mock.calls[0]?.[0] ?? {}).sort()).toEqual(
      [STORAGE_KEYS.settings, STORAGE_KEYS.sites, STORAGE_KEYS.themes].sort(),
    );
  });

  it('rejects an over-limit store before writing anything', async () => {
    const sites: Record<string, ReturnType<typeof createSiteConfig>> = {};
    for (let index = 0; index <= LIMITS.sites; index += 1) {
      const siteId = `site${index}.example`;
      sites[siteId] = createSiteConfig(siteId);
    }

    await expect(updateStore(() => ({ result: null, changes: { sites } }))).rejects.toBeInstanceOf(
      StorageFullError,
    );
    expect(mocks.set).not.toHaveBeenCalled();
    expect(Object.keys((await readStore()).sites)).toHaveLength(0);
  });

  it('enforces the total serialized size cap', async () => {
    const sites: Record<string, ReturnType<typeof createSiteConfig>> = {};
    const order = Array.from({ length: LIMITS.orderEntries }, (_, index) =>
      `section-${index}`.padEnd(64, 'x'),
    );
    for (let index = 0; index < 150; index += 1) {
      const siteId = `site${index}.example`;
      sites[siteId] = createSiteConfig(siteId, { order });
    }

    await expect(updateStore(() => ({ result: null, changes: { sites } }))).rejects.toBeInstanceOf(
      StorageFullError,
    );
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('keeps processing after a rejected mutation', async () => {
    await expect(
      updateStore(() => {
        throw new Error('nope');
      }),
    ).rejects.toThrow('nope');

    await updateStore(() => ({
      result: null,
      changes: { sites: { 'after.example': createSiteConfig('after.example') } },
    }));
    expect((await readStore()).sites['after.example']).toBeDefined();
  });
});
