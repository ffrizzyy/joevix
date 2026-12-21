import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITS } from '../../src/core/limits';
import { STORAGE_KEYS, createSiteConfig } from '../../src/core/model';
import { BUILTIN_THEMES } from '../../src/core/theme/builtins';

const mocks = vi.hoisted(() => {
  const state: Record<string, unknown> = {};
  const control: { failNextSet: string | null } = { failNextSet: null };
  return {
    state,
    control,
    get: vi.fn(async () => structuredClone(state)),
    set: vi.fn(async (items: Record<string, unknown>) => {
      if (control.failNextSet && Object.keys(items).some((key) => key !== 'joevix:log')) {
        const error = control.failNextSet;
        control.failNextSet = null;
        throw new Error(error);
      }
      Object.assign(state, structuredClone(items));
    }),
    remove: vi.fn(async (key: string) => {
      delete state[key];
    }),
    clear: vi.fn(async () => {
      for (const key of Object.keys(state)) delete state[key];
    }),
    onChangedAdd: vi.fn(),
    onChangedRemove: vi.fn(),
  };
});

vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: mocks.get,
        set: mocks.set,
        remove: mocks.remove,
        clear: mocks.clear,
      },
      onChanged: { addListener: mocks.onChangedAdd, removeListener: mocks.onChangedRemove },
    },
  },
}));

const { StorageFullError, onStoreChanged, readStore, updateStore } = await import(
  '../../src/core/storage/store'
);
const { defaultSettings } = await import('../../src/core/model');

const flushLog = () => new Promise((resolve) => setTimeout(resolve, 0));
const logEvents = () =>
  (mocks.state[STORAGE_KEYS.log] as Array<Record<string, unknown>> | undefined) ?? [];

beforeEach(() => {
  for (const key of Object.keys(mocks.state)) delete mocks.state[key];
  mocks.control.failNextSet = null;
  mocks.get.mockClear();
  mocks.set.mockClear();
  mocks.remove.mockClear();
  mocks.clear.mockClear();
  mocks.onChangedAdd.mockClear();
  mocks.onChangedRemove.mockClear();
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
    await flushLog();
    expect(mocks.set).toHaveBeenCalledTimes(1);
    expect(Object.keys(mocks.set.mock.calls[0]?.[0] as object)).toEqual([STORAGE_KEYS.log]);
    expect(logEvents()).toEqual([
      expect.objectContaining({ kind: 'quota', origin: null, adapter: null }),
    ]);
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
    await flushLog();
    expect(
      mocks.set.mock.calls.every(([items]) =>
        Object.keys(items).every((key) => key === STORAGE_KEYS.log),
      ),
    ).toBe(true);
    expect(logEvents().map((event) => event.kind)).toEqual(['quota']);
  });

  it('logs quota and storage write failures and rethrows', async () => {
    mocks.control.failNextSet = 'QUOTA_BYTES quota exceeded';
    await expect(
      updateStore(() => ({ result: null, changes: { settings: defaultSettings() } })),
    ).rejects.toBeInstanceOf(StorageFullError);
    await flushLog();
    expect(logEvents().map((event) => event.kind)).toEqual(['quota']);

    mocks.control.failNextSet = 'disk I/O error';
    await expect(
      updateStore(() => ({ result: null, changes: { settings: defaultSettings() } })),
    ).rejects.toThrow('disk I/O error');
    await flushLog();
    expect(logEvents().map((event) => event.kind)).toEqual(['quota', 'storage']);
    expect(logEvents().every((event) => event.origin === null && event.adapter === null)).toBe(
      true,
    );
  });

  it('ignores sync watermark and diagnostic log changes in store listeners', () => {
    const listener = vi.fn();
    onStoreChanged(listener);
    const handler = mocks.onChangedAdd.mock.calls.at(-1)?.[0] as (
      changes: Record<string, unknown>,
      area: string,
    ) => void;
    handler({ [STORAGE_KEYS.log]: [] }, 'local');
    handler({ [STORAGE_KEYS.sync]: {} }, 'local');
    expect(listener).not.toHaveBeenCalled();
    handler({ [STORAGE_KEYS.settings]: {} }, 'local');
    expect(listener).toHaveBeenCalledTimes(1);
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
