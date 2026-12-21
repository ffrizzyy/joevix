import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../../src/core/model';

const mocks = vi.hoisted(() => {
  const state: Record<string, unknown> = {};
  const control = { failSet: false, failGet: false };
  return {
    state,
    control,
    local: {
      get: vi.fn(async (key: string) => {
        if (control.failGet) throw new Error('storage unavailable');
        return { [key]: structuredClone(state[key]) };
      }),
      set: vi.fn(async (items: Record<string, unknown>) => {
        if (control.failSet) throw new Error('QUOTA_BYTES quota exceeded');
        Object.assign(state, structuredClone(items));
      }),
      remove: vi.fn(async (key: string) => {
        delete state[key];
      }),
    },
  };
});

vi.mock('wxt/browser', () => ({
  browser: { storage: { local: mocks.local } },
}));

const log = await import('../../src/core/storage/log');

const NOW = Date.UTC(2026, 11, 21, 12, 0, 0);
const DAY = 24 * 60 * 60 * 1000;
const stored = () =>
  (mocks.state[STORAGE_KEYS.log] as Array<Record<string, unknown>> | undefined) ?? [];

beforeEach(() => {
  for (const key of Object.keys(mocks.state)) delete mocks.state[key];
  mocks.control.failSet = false;
  mocks.control.failGet = false;
  vi.clearAllMocks();
});

describe('diagnostic log (A09)', () => {
  it('stores only kind, timestamp, origin, and adapter id', async () => {
    expect(STORAGE_KEYS.log).toBe('joevix:log');
    await log.appendLog({
      kind: 'detect',
      origin: 'https://genius.com',
      adapter: 'genius',
      at: NOW,
    });
    expect(stored()).toEqual([
      { at: NOW, kind: 'detect', origin: 'https://genius.com', adapter: 'genius' },
    ]);
    expect(Object.keys(stored()[0]!).sort()).toEqual(['adapter', 'at', 'kind', 'origin']);

    await log.appendLog({ kind: 'storage', origin: '', adapter: 'x'.repeat(65), at: NOW + 1 });
    expect(stored()[1]).toEqual({ at: NOW + 1, kind: 'storage', origin: null, adapter: null });
  });

  it('validates events, drops extra fields and expired entries, and keeps 100', () => {
    const raw = [
      { at: NOW - 30 * DAY - 1, kind: 'detect', origin: 'https://old.example', adapter: null },
      {
        at: NOW - 30 * DAY,
        kind: 'detect',
        origin: 'https://edge.example',
        adapter: 'genius',
        extra: 'drop',
      },
      { at: NOW, kind: 'bogus', origin: null, adapter: null },
      { at: NOW, kind: 'storage', origin: 42, adapter: ['x'] },
      { at: -1, kind: 'quota', origin: null, adapter: null },
      ...Array.from({ length: 105 }, (_, index) => ({
        at: NOW - 1000 + index,
        kind: 'detect',
        origin: `https://s${index}.example`,
        adapter: 'genius',
      })),
    ];
    const events = log.parseLog(raw, NOW);
    expect(events).toHaveLength(100);
    expect(events[0]).toEqual({
      at: NOW - 995,
      kind: 'detect',
      origin: 'https://s5.example',
      adapter: 'genius',
    });
    expect(events.at(-1)?.at).toBe(NOW - 896);
    expect(events.some((event) => 'extra' in event)).toBe(false);
    expect(log.parseLog('not an array', NOW)).toEqual([]);
  });

  it('caps appends at 100, prunes expired events, and serializes concurrent writes', async () => {
    mocks.state[STORAGE_KEYS.log] = [
      { at: NOW - 31 * DAY, kind: 'quota', origin: null, adapter: null },
      ...Array.from({ length: 105 }, (_, index) => ({
        at: NOW - 5000 + index,
        kind: 'detect',
        origin: `https://s${index}.example`,
        adapter: null,
      })),
    ];
    await log.appendLog({ kind: 'storage', origin: 'https://new.example', at: NOW });
    expect(stored()).toHaveLength(100);
    expect(stored().some((event) => event.at === NOW - 31 * DAY)).toBe(false);
    expect(stored().at(-1)).toMatchObject({ kind: 'storage', origin: 'https://new.example' });

    for (const key of Object.keys(mocks.state)) delete mocks.state[key];
    await Promise.all(
      ['a', 'b', 'c'].map((name) =>
        log.appendLog({ kind: 'storage', origin: `https://${name}.example`, at: NOW }),
      ),
    );
    expect(stored().map((event) => event.origin)).toEqual([
      'https://a.example',
      'https://b.example',
      'https://c.example',
    ]);
  });

  it('exports a versioned JSON envelope and readable text lines', async () => {
    await log.appendLog({
      kind: 'detect',
      origin: 'https://genius.com',
      adapter: 'genius',
      at: NOW,
    });
    await log.appendLog({ kind: 'quota', at: NOW + 1 });
    const data = await log.exportLog(NOW + 10);
    const parsed = JSON.parse(data.json) as {
      schemaVersion: number;
      exportedAt: string;
      events: Array<Record<string, unknown>>;
    };
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.exportedAt).toBe(new Date(NOW + 10).toISOString());
    expect(parsed.events).toEqual([
      { at: NOW, kind: 'detect', origin: 'https://genius.com', adapter: 'genius' },
      { at: NOW + 1, kind: 'quota', origin: null, adapter: null },
    ]);
    expect(data.text.split('\n')).toEqual([
      'Joevix diagnostic log',
      `${new Date(NOW).toISOString()}\tdetect\torigin=https://genius.com\tadapter=genius`,
      `${new Date(NOW + 1).toISOString()}\tquota\torigin=none\tadapter=none`,
    ]);
    expect(data.json).not.toContain('/lyrics');

    await log.clearLog();
    const empty = await log.exportLog(NOW);
    expect(JSON.parse(empty.json).events).toEqual([]);
    expect(empty.text).toBe('Joevix diagnostic log');
  });

  it('clears the log and never rejects when storage fails', async () => {
    await log.appendLog({ kind: 'detect', at: NOW });
    await log.clearLog();
    expect(mocks.state).not.toHaveProperty(STORAGE_KEYS.log);

    mocks.control.failSet = true;
    await expect(log.appendLog({ kind: 'storage', at: NOW })).resolves.toBeUndefined();
    mocks.control.failSet = false;

    mocks.control.failGet = true;
    await expect(log.readLog(NOW)).resolves.toEqual([]);
    mocks.control.failGet = false;
  });
});
