import { browser } from 'wxt/browser';
import { t } from '../i18n-bg';
import { LIMITS } from '../limits';
import { STORAGE_KEYS, type Settings, type SitesRecord, type Store, type Theme } from '../model';
import { appendLog } from './log';
import { migrate } from './migrate';

export class StorageFullError extends Error {
  constructor() {
    super(t('storageFull'));
    this.name = 'StorageFullError';
  }
}

export type StoreChanges = {
  themes?: Theme[];
  sites?: SitesRecord;
  settings?: Settings;
};

export type StoreUpdate<T> = {
  result: T;
  changes?: StoreChanges;
};

function isQuotaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /quota/i.test(message);
}

async function write(items: Record<string, unknown>): Promise<void> {
  try {
    await browser.storage.local.set(items);
  } catch (error) {
    if (isQuotaError(error)) {
      void appendLog({ kind: 'quota' });
      throw new StorageFullError();
    }
    void appendLog({ kind: 'storage' });
    throw error;
  }
}

function assertLimits(store: Store): void {
  if (
    store.themes.length > LIMITS.themes ||
    Object.keys(store.sites).length > LIMITS.sites ||
    new TextEncoder().encode(
      JSON.stringify({ themes: store.themes, sites: store.sites, settings: store.settings }),
    ).byteLength > LIMITS.totalSerializedBytes
  ) {
    void appendLog({ kind: 'quota' });
    throw new StorageFullError();
  }
}

function itemsFor(changes: StoreChanges): Record<string, unknown> {
  const items: Record<string, unknown> = {};
  if (changes.themes !== undefined) items[STORAGE_KEYS.themes] = changes.themes;
  if (changes.sites !== undefined) items[STORAGE_KEYS.sites] = changes.sites;
  if (changes.settings !== undefined) items[STORAGE_KEYS.settings] = changes.settings;
  return items;
}

let queue: Promise<unknown> = Promise.resolve();

/** One mutation at a time, so read-modify-write cycles cannot lose updates. */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function readStore(): Promise<Store> {
  const raw = (await browser.storage.local.get([
    STORAGE_KEYS.meta,
    STORAGE_KEYS.settings,
    STORAGE_KEYS.themes,
    STORAGE_KEYS.sites,
  ])) as Record<string, unknown>;

  return migrate(raw).store;
}

/**
 * Applies one read-modify-write cycle under a queue and commits all changed
 * keys in a single `storage.local.set` call. Limits are checked before writing,
 * so an over-limit import changes nothing.
 */
export function updateStore<T>(update: (store: Store) => StoreUpdate<T>): Promise<T> {
  return enqueue(async () => {
    const store = await readStore();
    const { result, changes } = update(store);
    if (!changes) return result;

    const next: Store = { ...store };
    if (changes.themes !== undefined) next.themes = changes.themes;
    if (changes.sites !== undefined) next.sites = changes.sites;
    if (changes.settings !== undefined) next.settings = changes.settings;
    if (changes.themes !== undefined || changes.sites !== undefined) assertLimits(next);

    const items = itemsFor(changes);
    if (Object.keys(items).length > 0) await write(items);
    return result;
  });
}

export function clearAll(): Promise<void> {
  return enqueue(() => browser.storage.local.clear());
}

export function onStoreChanged(listener: () => void): () => void {
  const handler = (
    changes: Record<string, { newValue?: unknown; oldValue?: unknown }>,
    area: string,
  ) => {
    if (area !== 'local') return;
    if (
      Object.keys(changes).some(
        (key) => key.startsWith('joevix:') && key !== STORAGE_KEYS.sync && key !== STORAGE_KEYS.log,
      )
    ) {
      listener();
    }
  };
  browser.storage.onChanged.addListener(handler);
  return () => browser.storage.onChanged.removeListener(handler);
}
