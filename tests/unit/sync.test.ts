import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Theme } from '../../src/core/model';
import { BUILTIN_THEMES } from '../../src/core/theme/builtins';

const mocks = vi.hoisted(() => {
  const state: {
    sync: Record<string, unknown>;
    local: Record<string, unknown>;
    failGet: boolean;
    setError: string | null;
  } = { sync: {}, local: {}, failGet: false, setError: null };
  const sync = {
    get: vi.fn(async (key: string) => {
      if (state.failGet) throw new Error('sync unavailable');
      return { [key]: structuredClone(state.sync[key]) };
    }),
    set: vi.fn(async (items: Record<string, unknown>) => {
      if (state.setError) throw new Error(state.setError);
      Object.assign(state.sync, structuredClone(items));
    }),
    remove: vi.fn(async (key: string) => {
      delete state.sync[key];
    }),
  };
  const local = {
    get: vi.fn(async (key: string) => ({ [key]: structuredClone(state.local[key]) })),
    set: vi.fn(async (items: Record<string, unknown>) => {
      Object.assign(state.local, structuredClone(items));
    }),
  };
  return { state, sync, local };
});

vi.mock('wxt/browser', () => ({
  browser: { storage: { sync: mocks.sync, local: mocks.local } },
}));

const sync = await import('../../src/core/storage/sync');

function custom(id: string, name = 'Custom'): Theme {
  return {
    ...BUILTIN_THEMES[0]!,
    id,
    name,
    mode: 'custom',
    builtin: false,
  };
}

beforeEach(() => {
  mocks.state.sync = {};
  mocks.state.local = {};
  mocks.state.failGet = false;
  mocks.state.setError = null;
  vi.clearAllMocks();
});

describe('sync snapshot', () => {
  it('keeps custom themes only, never built-ins', () => {
    const snapshot = sync.makeSyncSnapshot([...BUILTIN_THEMES, custom('custom:one')], 42);
    expect(snapshot?.updatedAt).toBe(42);
    expect(snapshot?.themes.map((theme) => theme.id)).toEqual(['custom:one']);
    expect(snapshot?.themes[0]?.builtin).toBe(false);
  });

  it('refuses a snapshot that would not fit the per-item sync quota', () => {
    const many = Array.from({ length: 30 }, (_, index) =>
      custom(`custom:theme-${index}`, `Theme ${index} ${'x'.repeat(30)}`),
    );
    expect(sync.makeSyncSnapshot(many, 1)).toBeNull();
  });

  it('round trips and drops built-ins or malformed themes from remote data', () => {
    const snapshot = sync.makeSyncSnapshot([custom('custom:one')], 99);
    expect(sync.parseSyncSnapshot(snapshot)).toEqual(snapshot);

    const parsed = sync.parseSyncSnapshot({
      schemaVersion: 1,
      updatedAt: 5,
      themes: [custom('custom:ok'), BUILTIN_THEMES[0], { id: 'broken' }],
    });
    expect(parsed?.themes.map((theme) => theme.id)).toEqual(['custom:ok']);
    expect(parsed?.themes[0]?.builtin).toBe(false);
  });

  it('rejects malformed or newer snapshots', () => {
    expect(sync.parseSyncSnapshot(null)).toBeNull();
    expect(sync.parseSyncSnapshot({ updatedAt: 1, themes: [] })).toBeNull();
    expect(
      sync.parseSyncSnapshot({ schemaVersion: 2, updatedAt: 1, themes: [] }),
    ).toBeNull();
  });
});

describe('sync metadata', () => {
  it('falls back to an empty watermark', () => {
    expect(sync.parseSyncMeta(undefined)).toEqual({ updatedAt: 0, error: null });
    expect(sync.parseSyncMeta({ updatedAt: 12, error: 'quota' })).toEqual({
      updatedAt: 12,
      error: 'quota',
    });
    expect(sync.parseSyncMeta({ updatedAt: -1, error: 'other' })).toEqual({
      updatedAt: 0,
      error: null,
    });
  });
});

describe('sync storage', () => {
  it('writes, reads, and clears a snapshot', async () => {
    const snapshot = sync.makeSyncSnapshot([custom('custom:one')], 10)!;
    expect(await sync.writeSyncSnapshot(snapshot)).toBe('ok');
    expect(Object.keys(mocks.state.sync)).toEqual([sync.SYNC_KEY]);
    expect(await sync.readSyncSnapshot()).toEqual({ available: true, snapshot });

    await sync.clearSyncSnapshot();
    expect(await sync.readSyncSnapshot()).toEqual({ available: true, snapshot: null });
  });

  it('reports unavailable when reading sync throws', async () => {
    mocks.state.failGet = true;
    expect(await sync.readSyncSnapshot()).toEqual({ available: false, snapshot: null });
  });

  it('distinguishes quota errors from an unavailable sync area', async () => {
    const snapshot = sync.makeSyncSnapshot([], 1)!;
    mocks.state.setError = 'QUOTA_BYTES_PER_ITEM quota exceeded';
    expect(await sync.writeSyncSnapshot(snapshot)).toBe('quota');
    mocks.state.setError = 'sync disabled';
    expect(await sync.writeSyncSnapshot(snapshot)).toBe('unavailable');
  });

  it('stores the local watermark separately from local themes', async () => {
    await sync.writeSyncMeta({ updatedAt: 7, error: 'unavailable' });
    expect(await sync.readSyncMeta()).toEqual({ updatedAt: 7, error: 'unavailable' });
    expect(mocks.state.local).toHaveProperty(sync.SYNC_META_KEY);
    expect(mocks.state.sync).toEqual({});
  });
});
