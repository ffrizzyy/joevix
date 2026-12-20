import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  command,
  enableSite,
  launchExtension,
  openCommands,
  openFixture,
  PAGE_URL,
  waitForTheme,
  type Session,
} from './helpers';

type Theme = {
  schemaVersion: number;
  id: string;
  name: string;
  mode: string;
  builtin: boolean;
  colors: Record<string, string>;
  font: Record<string, unknown>;
};

type Snapshot = {
  schemaVersion: number;
  updatedAt: number;
  themes: Theme[];
};

type SyncStatus = {
  enabled: boolean;
  available: boolean;
  error: string | null;
  updatedAt: number;
};

async function readStorage(page: Page, area: 'sync' | 'local'): Promise<Record<string, unknown>> {
  return page.evaluate(async (name) => {
    const chromeApi = (
      globalThis as unknown as {
        chrome: {
          storage: {
            sync: { get: (keys: null) => Promise<Record<string, unknown>> };
            local: { get: (keys: null) => Promise<Record<string, unknown>> };
          };
        };
      }
    ).chrome;
    return chromeApi.storage[name].get(null);
  }, area);
}

async function writeSync(page: Page, items: Record<string, unknown>): Promise<void> {
  await page.evaluate(async (values) => {
    const chromeApi = (
      globalThis as unknown as {
        chrome: { storage: { sync: { set: (data: Record<string, unknown>) => Promise<void> } } };
      }
    ).chrome;
    await chromeApi.storage.sync.set(values);
  }, items);
}

function syncSnapshot(data: Record<string, unknown>): Snapshot {
  return data['joevix:themes'] as Snapshot;
}

function customTheme(base: Theme, id: string, name: string): Theme {
  return { ...base, id, name, mode: 'custom', builtin: false, schemaVersion: 1 };
}

async function builtinBase(commands: Page): Promise<Theme> {
  const result = await command(commands, { type: 'get-themes' });
  if (!result.ok) throw new Error(result.error);
  const themes = (result.data as { themes: Theme[] }).themes;
  const base = themes.find((theme) => theme.builtin);
  if (!base) throw new Error('No builtin theme found');
  return base;
}

function localThemes(data: Record<string, unknown>): Theme[] {
  return (data['joevix:themes'] as Theme[] | undefined) ?? [];
}

function background(page: Page): Promise<string> {
  return page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--jx-bg').trim(),
  );
}

test.describe('theme sync (FR-42)', () => {
  let session: Session;
  let fixture: Page;
  let commands: Page;
  let tabId: number;
  let base: Theme;

  test.beforeEach(async () => {
    session = await launchExtension();
    fixture = await openFixture(session.context);
    commands = await openCommands(session.context, session.extensionId);
    tabId = await enableSite(commands, session.worker);
    await waitForTheme(fixture);
    base = await builtinBase(commands);
  });

  test.afterEach(async () => {
    await session.dispose();
  });

  test('is off by default and publishes only custom themes once enabled', async () => {
    const initial = await command(commands, { type: 'get-sync-status' });
    expect(initial).toEqual({
      ok: true,
      data: { enabled: false, available: true, error: null, updatedAt: 0 },
    });
    expect(await readStorage(commands, 'sync')).toEqual({});

    // Local edits never touch sync storage while the switch is off.
    expect(
      (await command(commands, { type: 'save-theme', theme: customTheme(base, 'custom:one', 'One') }))
        .ok,
    ).toBe(true);
    expect(await readStorage(commands, 'sync')).toEqual({});

    await commands.locator('#tab-data').click();
    const toggle = commands.locator('[role="switch"][aria-label="Sync themes"]');
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await expect(toggle).toBeEnabled();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');

    const synced = await readStorage(commands, 'sync');
    expect(Object.keys(synced)).toEqual(['joevix:themes']);
    const snapshot = syncSnapshot(synced);
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.themes.map((theme) => theme.id)).toEqual(['custom:one']);
    expect(snapshot.themes[0]?.builtin).toBe(false);

    const on = await command(commands, { type: 'get-sync-status' });
    expect(on).toEqual({
      ok: true,
      data: {
        enabled: true,
        available: true,
        error: null,
        updatedAt: snapshot.updatedAt,
      },
    });

    // Later edits while enabled refresh the snapshot and still exclude built-ins.
    expect(
      (await command(commands, { type: 'save-theme', theme: customTheme(base, 'custom:two', 'Two') }))
        .ok,
    ).toBe(true);
    const refreshed = syncSnapshot(await readStorage(commands, 'sync'));
    expect(refreshed.updatedAt).toBeGreaterThan(snapshot.updatedAt);
    expect(refreshed.themes.map((theme) => theme.id).sort()).toEqual(['custom:one', 'custom:two']);
    expect(refreshed.themes.every((theme) => !theme.builtin)).toBe(true);
    expect(Object.keys(await readStorage(commands, 'sync'))).toEqual(['joevix:themes']);
  });

  test('adopts a newer snapshot from another device and ignores stale ones', async () => {
    const live = customTheme(base, 'custom:live', 'Live');
    live.colors = { ...live.colors, background: '#ffffff' };
    await command(commands, { type: 'save-theme', theme: live });
    const enabled = await command(commands, { type: 'set-sync-themes', enabled: true });
    expect(enabled.ok && (enabled.data as SyncStatus).enabled).toBe(true);
    await command(commands, { type: 'set-theme', themeId: 'custom:live', url: PAGE_URL, tabId });
    await expect.poll(() => background(fixture)).toBe('#ffffff');

    const current = syncSnapshot(await readStorage(commands, 'sync'));
    const remoteTheme: Theme = {
      ...current.themes[0]!,
      name: 'Synced from laptop',
      colors: { ...current.themes[0]!.colors, background: '#101010' },
    };
    const newer: Snapshot = {
      ...current,
      updatedAt: current.updatedAt + 5000,
      themes: [remoteTheme],
    };
    await writeSync(commands, { 'joevix:themes': newer });

    await expect
      .poll(async () => localThemes(await readStorage(commands, 'local'))[0]?.name)
      .toBe('Synced from laptop');
    // The theme already on the open page repaints on the same tab.
    await expect.poll(() => background(fixture)).toBe('#101010');
    const status = await command(commands, { type: 'get-sync-status' });
    expect(status.ok && (status.data as SyncStatus).updatedAt).toBe(newer.updatedAt);

    // An older write arriving late is ignored.
    const stale: Snapshot = {
      ...newer,
      updatedAt: newer.updatedAt - 1000,
      themes: [
        {
          ...remoteTheme,
          colors: { ...remoteTheme.colors, background: '#00ff00' },
        },
      ],
    };
    await writeSync(commands, { 'joevix:themes': stale });
    await commands.waitForTimeout(200);
    expect(localThemes(await readStorage(commands, 'local'))[0]?.colors.background).toBe('#101010');
    expect(await background(fixture)).toBe('#101010');
  });

  test('pulls an existing snapshot when opting in on an empty device', async () => {
    const remote = customTheme(base, 'custom:remote', 'From remote');
    const snapshot: Snapshot = {
      schemaVersion: 1,
      updatedAt: Date.now() + 1000,
      themes: [remote],
    };
    await writeSync(commands, { 'joevix:themes': snapshot });

    await commands.locator('#tab-data').click();
    const toggle = commands.locator('[role="switch"][aria-label="Sync themes"]');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');

    const local = localThemes(await readStorage(commands, 'local'));
    expect(local.map((theme) => theme.id)).toEqual(['custom:remote']);
    const status = await command(commands, { type: 'get-sync-status' });
    expect(status).toEqual({
      ok: true,
      data: {
        enabled: true,
        available: true,
        error: null,
        updatedAt: snapshot.updatedAt,
      },
    });
  });

  test('turning sync off stops publishing and Delete all clears the synced copy', async () => {
    await command(commands, {
      type: 'save-theme',
      theme: customTheme(base, 'custom:one', 'One'),
    });

    await commands.locator('#tab-data').click();
    const toggle = commands.locator('[role="switch"][aria-label="Sync themes"]');
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    const before = syncSnapshot(await readStorage(commands, 'sync'));

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    const status = await command(commands, { type: 'get-sync-status' });
    expect(status.ok && (status.data as SyncStatus).enabled).toBe(false);

    expect(
      (await command(commands, { type: 'save-theme', theme: customTheme(base, 'custom:two', 'Two') }))
        .ok,
    ).toBe(true);
    await commands.waitForTimeout(150);
    expect(syncSnapshot(await readStorage(commands, 'sync'))).toEqual(before);

    commands.once('dialog', (dialog) => void dialog.accept());
    await commands
      .locator('#panel-data button.btn-danger')
      .filter({ hasText: 'Delete all my data' })
      .click();
    await expect.poll(async () => readStorage(commands, 'sync')).toEqual({});
    const local = await readStorage(commands, 'local');
    expect(local).not.toHaveProperty('joevix:sync');
    expect(local).not.toHaveProperty('joevix:themes');
  });
});
