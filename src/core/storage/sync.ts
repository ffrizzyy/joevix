import { browser } from 'wxt/browser';
import { LIMITS } from '../limits';
import { SCHEMA_VERSION, STORAGE_KEYS, ThemeSchema, type Theme } from '../model';

/** One snapshot in `storage.sync`; it holds custom themes and nothing else (FR-42). */
export const SYNC_KEY = 'joevix:themes';
export const SYNC_META_KEY = STORAGE_KEYS.sync;
/** Chrome's per-item quota is 8 KB; leave room for the key and serialization. */
export const SYNC_MAX_BYTES = 7600;

export type SyncError = 'unavailable' | 'quota';

export type SyncStatus = {
  enabled: boolean;
  available: boolean;
  error: SyncError | null;
  updatedAt: number;
};

export type SyncMeta = {
  updatedAt: number;
  error: SyncError | null;
};

export type SyncSnapshot = {
  schemaVersion: number;
  updatedAt: number;
  themes: Theme[];
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

export function parseSyncMeta(value: unknown): SyncMeta {
  if (!isObject(value)) return { updatedAt: 0, error: null };
  return {
    updatedAt: nonNegativeInt(value.updatedAt) ? value.updatedAt : 0,
    error: value.error === 'unavailable' || value.error === 'quota' ? value.error : null,
  };
}

/** Only custom themes are synced; built-ins and unknown shapes are dropped. */
export function makeSyncSnapshot(
  themes: readonly Theme[],
  updatedAt: number,
): SyncSnapshot | null {
  const custom = themes.filter((theme) => !theme.builtin);
  if (custom.length > LIMITS.themes) return null;
  const snapshot: SyncSnapshot = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt,
    themes: custom.map((theme) => ({ ...theme, builtin: false })),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot)).byteLength;
  return bytes > SYNC_MAX_BYTES ? null : snapshot;
}

export function parseSyncSnapshot(value: unknown): SyncSnapshot | null {
  if (
    !isObject(value) ||
    typeof value.schemaVersion !== 'number' ||
    !Number.isInteger(value.schemaVersion) ||
    value.schemaVersion < 1 ||
    value.schemaVersion > SCHEMA_VERSION ||
    !nonNegativeInt(value.updatedAt) ||
    !Array.isArray(value.themes) ||
    value.themes.length > LIMITS.themes
  ) {
    return null;
  }
  const themes: Theme[] = [];
  for (const item of value.themes) {
    const parsed = ThemeSchema.safeParse(item);
    if (parsed.success && !parsed.data.builtin) {
      themes.push({ ...parsed.data, builtin: false, schemaVersion: SCHEMA_VERSION });
    }
  }
  return { schemaVersion: value.schemaVersion, updatedAt: value.updatedAt, themes };
}

function isQuotaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /quota/i.test(message);
}

export async function readSyncSnapshot(): Promise<{
  available: boolean;
  snapshot: SyncSnapshot | null;
}> {
  try {
    const area = browser.storage.sync;
    if (!area) return { available: false, snapshot: null };
    const raw = (await area.get(SYNC_KEY)) as Record<string, unknown>;
    return { available: true, snapshot: parseSyncSnapshot(raw?.[SYNC_KEY]) };
  } catch {
    return { available: false, snapshot: null };
  }
}

export async function writeSyncSnapshot(snapshot: SyncSnapshot): Promise<'ok' | SyncError> {
  try {
    const area = browser.storage.sync;
    if (!area) return 'unavailable';
    await area.set({ [SYNC_KEY]: snapshot });
    return 'ok';
  } catch (error) {
    return isQuotaError(error) ? 'quota' : 'unavailable';
  }
}

/** Best-effort removal so Delete all my data also clears the synced copy. */
export async function clearSyncSnapshot(): Promise<void> {
  try {
    await browser.storage.sync?.remove(SYNC_KEY);
  } catch {
    // Local deletion still succeeds when sync is unavailable.
  }
}

export async function readSyncMeta(): Promise<SyncMeta> {
  try {
    const raw = (await browser.storage.local.get(SYNC_META_KEY)) as Record<string, unknown>;
    return parseSyncMeta(raw?.[SYNC_META_KEY]);
  } catch {
    return { updatedAt: 0, error: null };
  }
}

export async function writeSyncMeta(meta: SyncMeta): Promise<void> {
  try {
    await browser.storage.local.set({ [SYNC_META_KEY]: meta });
  } catch {
    // The watermark is advisory; never fail a saved theme over it.
  }
}
