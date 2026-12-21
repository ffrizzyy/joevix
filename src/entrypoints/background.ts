import { browser, type Browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { adapterForUrl } from '../adapters';
import { t } from '../core/i18n-bg';
import { getBuiltinTheme, systemTheme } from '../core/theme/builtins';
import { allThemes, findTheme, nextThemeId } from '../core/theme/resolve';
import {
  ContentHelloSchema,
  LayoutSaveSchema,
  SectionReportSchema,
  UiCommandSchema,
  fail,
  ok,
  type ApplyPayload,
  type Diagnostics,
  type LayoutSave,
  type Result,
  type SectionReport,
  type SiteState,
  type UiCommand,
} from '../core/messaging';
import { resolveHidden, resolveOrder } from '../core/layout/sections';
import {
  SCHEMA_VERSION,
  STORAGE_KEYS,
  createSiteConfig,
  defaultSettings,
  getSiteConfig,
  resolveLayout,
  type Settings,
  type SiteConfig,
  type Store,
  type Theme,
} from '../core/model';
import { contentScriptId, SCRIPT_ID_PREFIX } from '../core/registration';
import {
  originFromMatchPattern,
  parseSiteUrl,
  siteIdFromMatchPattern,
  type ParsedSiteUrl,
} from '../core/site';
import { isExtensionPageSender } from '../core/sender';
import { appendLog, clearLog, exportLog, type LogKind } from '../core/storage/log';
import { makeEnvelope, parseEnvelope } from '../core/storage/envelope';
import {
  SYNC_KEY,
  clearSyncSnapshot,
  makeSyncSnapshot,
  parseSyncSnapshot,
  readSyncMeta,
  readSyncSnapshot,
  writeSyncMeta,
  writeSyncSnapshot,
  type SyncError,
  type SyncStatus,
} from '../core/storage/sync';
import {
  StorageFullError,
  clearAll,
  onStoreChanged,
  readStore,
  updateStore,
  type StoreChanges,
} from '../core/storage/store';

const CONTENT_SCRIPT_FILE = 'inject.js';
/** Same file, in the form WXT's typed scripting API expects. */
const CONTENT_SCRIPT_PATH = '/inject.js';

/**
 * Last section report per tab. Kept in memory: it is derived from the page and
 * cheap to rebuild on the next load, so it does not belong in storage.
 */
const sectionReports = new Map<number, { siteId: string; report: SectionReport }>();
/** Newer previews and normal syncs invalidate older preview loops. */
let previewVersion = 0;

function toMessage(error: unknown): string {
  if (error instanceof StorageFullError) return error.message;
  if (error instanceof Error) return error.message;
  return t('errorGeneric');
}

function isExtensionPage(sender: Browser.runtime.MessageSender): boolean {
  return isExtensionPageSender(sender, browser.runtime.id, browser.runtime.getURL(''));
}

/** A09 events keep metadata only: origin, adapter id, time, and kind. */
function logEvent(kind: LogKind, url: string | null | undefined, adapterId?: string | null): void {
  void appendLog({
    kind,
    origin: parseSiteUrl(url)?.origin ?? null,
    adapter: adapterId ?? adapterForUrl(url ?? '')?.id ?? null,
  });
}

async function hasPermission(originPattern: string): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins: [originPattern] });
  } catch {
    return false;
  }
}

async function registerContentScript(id: string, originPattern: string): Promise<void> {
  await browser.scripting.registerContentScripts([
    {
      id,
      matches: [originPattern],
      js: [CONTENT_SCRIPT_FILE],
      runAt: 'document_start',
      allFrames: false,
      persistAcrossSessions: true,
    },
  ]);
}

/**
 * Makes registrations match enabled sites with granted origins. Runs after
 * startup, imports, and permission changes so persisted registrations cannot
 * drift from the stored configuration.
 */
async function reconcileRegistrations(): Promise<void> {
  try {
    const [store, permissions] = await Promise.all([readStore(), browser.permissions.getAll()]);
    const wanted = new Map<string, string>();
    for (const pattern of permissions.origins ?? []) {
      const siteId = siteIdFromMatchPattern(pattern);
      if (!siteId || !getSiteConfig(store.sites, siteId)?.enabled) continue;
      wanted.set(contentScriptId(siteId, pattern), pattern);
    }

    const existing = await browser.scripting.getRegisteredContentScripts().catch(() => []);
    const present = new Set<string>();
    for (const script of existing) {
      if (!script.id.startsWith(SCRIPT_ID_PREFIX)) continue;
      const expected = wanted.get(script.id);
      if (expected && script.matches?.length === 1 && script.matches[0] === expected) {
        present.add(script.id);
        continue;
      }
      await browser.scripting.unregisterContentScripts({ ids: [script.id] }).catch(() => undefined);
    }

    for (const [id, pattern] of wanted) {
      if (present.has(id)) continue;
      try {
        await registerContentScript(id, pattern);
      } catch (error) {
        // Registration is an optimization; injection still works without it.
        console.warn('[joevix] could not register content script', error);
      }
    }
  } catch (error) {
    console.warn('[joevix] could not reconcile content scripts', error);
  }
}

async function unregisterAll(): Promise<void> {
  try {
    await browser.scripting.unregisterContentScripts();
  } catch {
    /* nothing to remove */
  }
}

async function inject(tabId: number): Promise<boolean> {
  try {
    await browser.scripting.executeScript({ target: { tabId }, files: [CONTENT_SCRIPT_PATH] });
    return true;
  } catch {
    const tab = await browser.tabs.get(tabId).catch(() => undefined);
    logEvent('inject', tab?.url ?? null);
    return false;
  }
}

async function sendToTab(tabId: number | undefined, message: unknown): Promise<boolean> {
  if (tabId === undefined) return false;
  try {
    await browser.tabs.sendMessage(tabId, message);
    return true;
  } catch {
    return false;
  }
}

/** Like `sendToTab`, but reports whether the content script actually started. */
async function startEditInTab(tabId: number): Promise<boolean> {
  try {
    const response = (await browser.tabs.sendMessage(tabId, { type: 'edit-start' })) as
      | { ok?: boolean }
      | undefined;
    return response?.ok === true;
  } catch {
    return false;
  }
}

async function activePage(): Promise<{ id: number; url: string } | null> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !tab.url) return null;
  return { id: tab.id, url: tab.url };
}

/** FR-47: Alt+Shift+E starts edit mode, or cancels an open session. */
async function toggleEditOnActiveTab(): Promise<void> {
  const tab = await activePage();
  if (!tab) return;
  const parsed = parseSiteUrl(tab.url);
  if (!parsed || !adapterForUrl(tab.url)) return;

  const store = await readStore();
  const config = getSiteConfig(store.sites, parsed.siteId);
  if (!config?.enabled || !store.settings.enabledEverywhere) return;
  if (!(await hasPermission(parsed.originPattern))) return;

  if (await sendToTab(tab.id, { type: 'edit-toggle' })) return;
  if (!(await inject(tab.id))) return;
  await sendToTab(tab.id, { type: 'edit-toggle' });
}

/** FR-47: Alt+Shift+T walks the built-ins and the saved custom themes. */
async function cycleThemeOnActiveTab(): Promise<void> {
  const tab = await activePage();
  if (!tab) return;
  const parsed = parseSiteUrl(tab.url);
  if (!parsed) return;

  if (!(await hasPermission(parsed.originPattern))) return;

  const changed = await updateStore((store) => {
    const config = getSiteConfig(store.sites, parsed.siteId);
    if (!config?.enabled || !store.settings.enabledEverywhere) return { result: false };
    const themeId = nextThemeId(
      config.themeId,
      allThemes(store.themes).map((theme) => theme.id),
    );
    return {
      result: true,
      changes: {
        sites: {
          ...store.sites,
          [parsed.siteId]: { ...config, themeId, updatedAt: Date.now() },
        },
      },
    };
  });
  if (changed) await syncTab(tab.id, tab.url);
}

async function handleCommand(command: string): Promise<void> {
  if (command === 'toggle-edit') await toggleEditOnActiveTab();
  else if (command === 'cycle-theme') await cycleThemeOnActiveTab();
}

function buildPayload(store: Store, config: SiteConfig, url: string): ApplyPayload | null {
  if (!config.enabled || !store.settings.enabledEverywhere) return null;

  const withFont = (theme: Theme): Theme =>
    config.fontSizePx === null
      ? theme
      : { ...theme, font: { ...theme.font, sizePx: config.fontSizePx } };

  const adapter = adapterForUrl(url);
  const layout = resolveLayout(config.layout, store.settings.defaultLayout);

  if (config.themeId === 'system') {
    return {
      config,
      theme: null,
      system: { light: withFont(systemTheme('light')), dark: withFont(systemTheme('dark')) },
      adapter,
      layout,
    };
  }

  return {
    config,
    theme: withFont(findTheme(config.themeId, store.themes) ?? getBuiltinTheme('builtin:light')!),
    system: null,
    adapter,
    layout,
  };
}

/** Applies the current state to one tab, injecting the content script if needed. */
async function syncTab(tabId: number | undefined, expectedUrl: string): Promise<void> {
  if (tabId === undefined) return;
  const expected = parseSiteUrl(expectedUrl);
  if (!expected) return;

  try {
    const tab = await browser.tabs.get(tabId);
    if (!tab.url) return;
    const parsed = parseSiteUrl(tab.url);
    if (!parsed || parsed.siteId !== expected.siteId) return;

    const store = await readStore();
    const config = getSiteConfig(store.sites, parsed.siteId);
    const allowed = await hasPermission(parsed.originPattern);

    if (!config || !config.enabled || !store.settings.enabledEverywhere || !allowed) {
      await sendToTab(tabId, { type: 'reset' });
      return;
    }

    const payload = buildPayload(store, config, tab.url);
    if (!payload) {
      await sendToTab(tabId, { type: 'reset' });
      return;
    }

    const delivered = await sendToTab(tabId, { type: 'apply', payload });
    if (!delivered) {
      logEvent('apply', tab.url);
      // The content script asks for its payload on boot (`content-hello`).
      await inject(tabId);
    }
  } catch {
    // Cross-tab sync is best effort; the next page load retries.
  }
}

async function syncAllTabs(): Promise<void> {
  previewVersion += 1;
  try {
    const tabs = await browser.tabs.query({});
    for (const tab of tabs) {
      if (tab.id === undefined || !tab.url) continue;
      await syncTab(tab.id, tab.url);
    }
  } catch {
    // A failed sync must not turn an already committed mutation into an error.
  }
}

async function syncStatus(): Promise<SyncStatus> {
  const store = await readStore();
  const meta = await readSyncMeta();
  const remote = await readSyncSnapshot();
  return {
    enabled: store.settings.syncThemes,
    available: remote.available,
    error: store.settings.syncThemes ? meta.error : null,
    updatedAt: meta.updatedAt,
  };
}

/** Publishes local theme changes when sync is on (FR-42). */
async function afterThemesChanged(): Promise<void> {
  try {
    const store = await readStore();
    if (!store.settings.syncThemes) return;
    const meta = await readSyncMeta();
    const updatedAt = Math.max(Date.now(), meta.updatedAt + 1);
    const snapshot = makeSyncSnapshot(store.themes, updatedAt);
    const written = snapshot ? await writeSyncSnapshot(snapshot) : 'quota';
    await writeSyncMeta({ updatedAt, error: written === 'ok' ? null : written });
  } catch {
    // The theme change is already saved locally.
  }
}

async function enableThemeSync(): Promise<SyncStatus> {
  const store = await readStore();
  const meta = await readSyncMeta();
  const remote = await readSyncSnapshot();
  let error: SyncError | null = null;
  if (!remote.available) {
    error = 'unavailable';
  } else if (remote.snapshot && store.themes.length === 0) {
    // A fresh device pulls what other devices already published.
    const themes = remote.snapshot.themes;
    const updatedAt = remote.snapshot.updatedAt;
    await updateStore((current) => ({
      result: null,
      changes: { themes, settings: { ...current.settings, syncThemes: true } },
    }));
    await writeSyncMeta({ updatedAt, error: null });
    await syncAllTabs();
  } else {
    // Last write wins: opting in with local themes publishes them.
    const updatedAt = Math.max(
      Date.now(),
      meta.updatedAt + 1,
      (remote.snapshot?.updatedAt ?? 0) + 1,
    );
    const snapshot = makeSyncSnapshot(store.themes, updatedAt);
    const written = snapshot ? await writeSyncSnapshot(snapshot) : 'quota';
    if (written === 'ok') {
      await updateStore((current) => ({
        result: null,
        changes: { settings: { ...current.settings, syncThemes: true } },
      }));
      await writeSyncMeta({ updatedAt, error: null });
    } else {
      error = written;
    }
  }
  const status = await syncStatus();
  return error ? { ...status, enabled: false, error } : status;
}

async function applySyncedThemes(value: unknown): Promise<void> {
  const snapshot = parseSyncSnapshot(value);
  if (!snapshot) return;
  const store = await readStore();
  if (!store.settings.syncThemes) return;
  const meta = await readSyncMeta();
  if (snapshot.updatedAt <= meta.updatedAt) return;
  await updateStore(() => ({ result: null, changes: { themes: snapshot.themes } }));
  await writeSyncMeta({ updatedAt: snapshot.updatedAt, error: null });
  await syncAllTabs();
}

type CommandTarget = {
  tabId?: number;
  url: string;
  parsed: ParsedSiteUrl;
};

/** Rejects a command whose tab has since navigated to a different site. */
async function resolveTarget(url: string, tabId?: number): Promise<CommandTarget | null> {
  const parsed = parseSiteUrl(url);
  if (!parsed) return null;
  if (tabId === undefined) return { url, parsed };

  const tab = await browser.tabs.get(tabId).catch(() => undefined);
  if (!tab?.url) return null;
  const current = parseSiteUrl(tab.url);
  if (!current || current.siteId !== parsed.siteId) return null;
  return { tabId, url: tab.url, parsed: current };
}

type SiteMutationOptions = {
  validate?: (store: Store) => string | null;
  after?: (config: SiteConfig) => Promise<void>;
};

async function mutateSite(
  target: CommandTarget,
  mutate: (config: SiteConfig) => SiteConfig,
  options: SiteMutationOptions = {},
): Promise<Result<SiteConfig>> {
  const adapter = adapterForUrl(target.url);
  const result = await updateStore<{ config: SiteConfig } | { error: string }>((store) => {
    const error = options.validate?.(store);
    if (error) return { result: { error } };

    const existing =
      getSiteConfig(store.sites, target.parsed.siteId) ??
      createSiteConfig(target.parsed.siteId, {
        enabled: false,
        themeId: store.settings.defaultThemeId,
      });
    const config: SiteConfig = {
      ...mutate(existing),
      adapterId: adapter?.id ?? null,
      adapterVersion: adapter?.schemaVersion ?? null,
      updatedAt: Date.now(),
    };
    return {
      result: { config },
      changes: {
        sites: { ...store.sites, [target.parsed.siteId]: config },
      },
    };
  });

  if ('error' in result) return fail(result.error);
  if (options.after) await options.after(result.config);
  return ok(result.config);
}

async function handleSiteState(
  command: Extract<UiCommand, { type: 'get-site-state' }>,
): Promise<Result<SiteState>> {
  const target = await resolveTarget(command.url, command.tabId);
  if (!target) return fail(t('pageChanged'));

  const store = await readStore();
  const config =
    getSiteConfig(store.sites, target.parsed.siteId) ??
    createSiteConfig(target.parsed.siteId, {
      enabled: false,
      themeId: store.settings.defaultThemeId,
    });
  const themes = allThemes(store.themes);
  const missingTheme =
    config.themeId !== 'system' && !themes.some((theme) => theme.id === config.themeId);
  const adapter = adapterForUrl(target.url);
  const reported = target.tabId === undefined ? undefined : sectionReports.get(target.tabId);
  const report = reported?.siteId === target.parsed.siteId ? reported.report : null;

  return ok({
    siteId: target.parsed.siteId,
    originPattern: target.parsed.originPattern,
    supported: true,
    hasPermission: await hasPermission(target.parsed.originPattern),
    config,
    themes,
    settings: store.settings,
    missingTheme,
    adapterAvailable: adapter !== null,
    adapterId: adapter?.id ?? null,
    sections: report
      ? {
          found: report.found,
          missing: report.missing,
          reorderable: report.reorderable,
          layoutApplied: report.layoutApplied,
          layoutSkipped: report.layoutSkipped,
        }
      : null,
  });
}

async function handleUi(
  command: UiCommand,
  _sender: Browser.runtime.MessageSender,
): Promise<Result<unknown>> {
  switch (command.type) {
    case 'get-site-state':
      return handleSiteState(command);

    case 'set-theme': {
      const target = await resolveTarget(command.url, command.tabId);
      if (!target) return fail(t('pageChanged'));
      return mutateSite(target, (config) => ({ ...config, themeId: command.themeId }), {
        validate: (store) =>
          command.themeId === 'system' || findTheme(command.themeId, store.themes)
            ? null
            : t('themeNoLongerExists'),
        after: async () => syncTab(target.tabId, target.url),
      });
    }

    case 'set-font-size': {
      const target = await resolveTarget(command.url, command.tabId);
      if (!target) return fail(t('pageChanged'));
      return mutateSite(target, (config) => ({ ...config, fontSizePx: command.sizePx }), {
        after: async () => syncTab(target.tabId, target.url),
      });
    }

    case 'set-layout': {
      const target = await resolveTarget(command.url, command.tabId);
      if (!target) return fail(t('pageChanged'));
      return mutateSite(target, (config) => ({ ...config, layout: command.layout }), {
        after: async () => syncTab(target.tabId, target.url),
      });
    }

    case 'set-density': {
      const target = await resolveTarget(command.url, command.tabId);
      if (!target) return fail(t('pageChanged'));
      return mutateSite(target, (config) => ({ ...config, density: command.density }), {
        after: async () => syncTab(target.tabId, target.url),
      });
    }

    case 'set-default-layout': {
      await updateStore((store) => ({
        result: null,
        changes: {
          settings: { ...store.settings, defaultLayout: command.layout },
        },
      }));
      await syncAllTabs();
      return ok({ defaultLayout: command.layout });
    }

    case 'set-enabled': {
      const target = await resolveTarget(command.url, command.tabId);
      if (!target) return fail(t('pageChanged'));
      if (command.enabled && !(await hasPermission(target.parsed.originPattern))) {
        return fail(t('needsAccess'));
      }

      return mutateSite(target, (config) => ({ ...config, enabled: command.enabled }), {
        after: async (config) => {
          await reconcileRegistrations();
          if (config.enabled) {
            await syncTab(target.tabId, target.url);
          } else {
            await sendToTab(target.tabId, { type: 'reset' });
          }
        },
      });
    }

    case 'reset-site': {
      const target = await resolveTarget(command.url, command.tabId);
      if (!target) return fail(t('pageChanged'));
      await updateStore((store) => {
        const sites = { ...store.sites };
        delete sites[target.parsed.siteId];
        return { result: null, changes: { sites } };
      });
      await reconcileRegistrations();
      await sendToTab(target.tabId, { type: 'reset' });
      return ok({ reset: true });
    }

    case 'start-edit': {
      if (command.tabId === undefined) return fail(t('openPageFirst'));
      const target = await resolveTarget(command.url, command.tabId);
      if (!target) return fail(t('pageChanged'));

      const store = await readStore();
      const config = getSiteConfig(store.sites, target.parsed.siteId);
      if (!config || !config.enabled || !store.settings.enabledEverywhere) {
        return fail(t('enableFirst'));
      }
      if (!adapterForUrl(target.url)) return fail(t('noAdapter'));
      if (!(await hasPermission(target.parsed.originPattern))) {
        return fail(t('needsAccess'));
      }

      let started = await startEditInTab(command.tabId);
      if (!started) {
        const injected = await inject(command.tabId);
        if (!injected) return fail(t('cannotEditNow'));
        started = await startEditInTab(command.tabId);
      }
      if (!started) return fail(t('cannotEditNow'));
      return ok({ started: true });
    }

    case 'set-enabled-everywhere': {
      await updateStore((store) => ({
        result: null,
        changes: {
          settings: { ...store.settings, enabledEverywhere: command.enabled },
        },
      }));
      await syncAllTabs();
      return ok({ enabledEverywhere: command.enabled });
    }

    case 'get-sync-status':
      return ok(await syncStatus());

    case 'set-sync-themes': {
      if (command.enabled) return ok(await enableThemeSync());
      await updateStore((store) => ({
        result: null,
        changes: { settings: { ...store.settings, syncThemes: false } },
      }));
      return ok(await syncStatus());
    }

    case 'get-themes': {
      const store = await readStore();
      return ok({ themes: allThemes(store.themes) });
    }

    case 'get-sites': {
      const store = await readStore();
      return ok({
        sites: Object.values(store.sites).sort((a, b) => a.siteId.localeCompare(b.siteId)),
      });
    }

    case 'get-settings': {
      const store = await readStore();
      return ok({ settings: store.settings });
    }

    case 'save-theme': {
      await updateStore((store) => {
        const themes = store.themes.filter((theme) => theme.id !== command.theme.id);
        themes.push({ ...command.theme, builtin: false, schemaVersion: SCHEMA_VERSION });
        return { result: null, changes: { themes } };
      });
      await afterThemesChanged();
      // A theme that was just edited must repaint the sites already using it.
      await syncAllTabs();
      return ok({ saved: true });
    }

    case 'delete-theme': {
      await updateStore((store) => {
        const themes = store.themes.filter((theme) => theme.id !== command.themeId);
        const sites = { ...store.sites };
        for (const [key, config] of Object.entries(sites)) {
          if (config.themeId === command.themeId) {
            sites[key] = { ...config, themeId: 'system', updatedAt: Date.now() };
          }
        }
        return { result: null, changes: { themes, sites } };
      });
      await afterThemesChanged();
      await syncAllTabs();
      return ok({ deleted: true });
    }

    case 'preview-theme': {
      const version = ++previewVersion;
      const store = await readStore();
      const tabs = await browser.tabs.query({});
      let previewed = 0;

      for (const tab of tabs) {
        if (version !== previewVersion) break;
        if (tab.id === undefined || !tab.url) continue;
        const parsed = parseSiteUrl(tab.url);
        if (!parsed) continue;

        const config = getSiteConfig(store.sites, parsed.siteId);
        if (!config || !config.enabled || !store.settings.enabledEverywhere) continue;
        if (!(await hasPermission(parsed.originPattern))) continue;
        if (version !== previewVersion) break;

        const payload: ApplyPayload = {
          config,
          theme: command.theme,
          system: null,
          adapter: adapterForUrl(tab.url),
          layout: resolveLayout(config.layout, store.settings.defaultLayout),
        };
        let delivered = await sendToTab(tab.id, { type: 'apply', payload });
        if (!delivered) {
          const injected = await inject(tab.id);
          if (injected) delivered = await sendToTab(tab.id, { type: 'apply', payload });
        }
        if (delivered) previewed += 1;
      }

      return ok({ previewed });
    }

    case 'end-preview': {
      await syncAllTabs();
      return ok({ restored: true });
    }

    case 'delete-site': {
      await updateStore((store) => {
        const sites = { ...store.sites };
        delete sites[command.siteId];
        return { result: null, changes: { sites } };
      });
      await reconcileRegistrations();
      await syncAllTabs();
      return ok({ deleted: true });
    }

    case 'export-data': {
      const store = await readStore();
      const json = JSON.stringify(
        makeEnvelope({ themes: store.themes, sites: store.sites, settings: store.settings }),
        null,
        2,
      );
      return ok({ json });
    }

    case 'import-data': {
      const parsed = parseEnvelope(command.json);
      if (!parsed.ok) return fail(parsed.error);

      const summary = await updateStore((store) => {
        const themes: Theme[] =
          command.mode === 'merge'
            ? [
                ...store.themes.filter((t) => !parsed.value.themes.some((i) => i.id === t.id)),
                ...parsed.value.themes,
              ]
            : parsed.value.themes;
        const sites =
          command.mode === 'merge' ? { ...store.sites, ...parsed.value.sites } : parsed.value.sites;
        const changes: StoreChanges = { themes, sites };
        if (parsed.value.settings) {
          // Theme sync stays an explicit opt-in on this device, never imported.
          changes.settings = {
            ...parsed.value.settings,
            syncThemes: store.settings.syncThemes,
          };
        }
        return {
          result: { themes: themes.length, sites: Object.keys(sites).length },
          changes,
        };
      });

      await afterThemesChanged();
      await reconcileRegistrations();
      await syncAllTabs();
      return ok(summary);
    }

    case 'delete-all': {
      const permissions = await browser.permissions.getAll();
      const origins = (permissions.origins ?? []).filter((origin) => origin.startsWith('http'));
      if (origins.length > 0) {
        try {
          await browser.permissions.remove({ origins });
        } catch {
          // Data deletion must not be blocked by a permission the browser treats
          // as required (for example, a host granted by an enterprise policy).
        }
      }
      await clearSyncSnapshot();
      await unregisterAll();
      await clearAll();
      await clearLog();
      await syncAllTabs();
      return ok({ deleted: true });
    }

    case 'get-log':
      return ok(await exportLog());

    case 'clear-log':
      await clearLog();
      return ok({ cleared: true });

    case 'get-diagnostics': {
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      const tab = tabs[0];
      const parsed = parseSiteUrl(tab?.url);
      const adapter = adapterForUrl(tab?.url);
      const reported = tab?.id === undefined ? undefined : sectionReports.get(tab.id);
      const report = reported && reported.siteId === parsed?.siteId ? reported.report : undefined;
      const missingLabels =
        adapter && report
          ? adapter.sections
              .filter((section) => report.missingKeys.includes(section.key))
              .map((section) => section.label)
          : [];
      const current = await readStore();
      const layout = parsed
        ? resolveLayout(
            getSiteConfig(current.sites, parsed.siteId)?.layout,
            current.settings.defaultLayout,
          )
        : 'single';

      return ok<Diagnostics>({
        version: browser.runtime.getManifest().version,
        siteId: parsed?.siteId ?? null,
        adapterId: adapter?.id ?? null,
        adapterVersion: adapter?.schemaVersion ?? null,
        layout,
        hasReport: report !== undefined,
        sectionsFound: report?.found ?? 0,
        sectionsMissing: missingLabels,
        createdAt: Date.now(),
      });
    }

    case 'complete-welcome': {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      const target = tab?.url ? await resolveTarget(tab.url, tab.id) : null;

      const outcome = await updateStore<
        { settings: Settings; updatedSite: boolean } | { error: string }
      >((store) => {
        if (
          command.themeId !== null &&
          command.themeId !== 'system' &&
          !findTheme(command.themeId, store.themes)
        ) {
          return { result: { error: t('themeNoLongerExists') } };
        }

        const settings: Settings = {
          ...store.settings,
          onboarded: true,
          ...(command.themeId === null ? {} : { defaultThemeId: command.themeId }),
        };
        const changes: StoreChanges = { settings };
        let updatedSite = false;
        if (target && command.themeId !== null) {
          const config = getSiteConfig(store.sites, target.parsed.siteId);
          if (config?.enabled) {
            changes.sites = {
              ...store.sites,
              [target.parsed.siteId]: {
                ...config,
                themeId: command.themeId,
                updatedAt: Date.now(),
              },
            };
            updatedSite = true;
          }
        }
        return { result: { settings, updatedSite }, changes };
      });

      if ('error' in outcome) return fail(outcome.error);
      if (outcome.updatedSite && target) await syncTab(target.tabId, target.url);
      return ok(outcome.settings);
    }

    default:
      return fail(t('unknownCommand'));
  }
}

async function handleLayoutSave(
  sender: Browser.runtime.MessageSender,
  data: LayoutSave,
): Promise<Result<{ saved: true }>> {
  const target = await resolveTarget(sender.url ?? '', sender.tab?.id);
  if (!target) return fail(t('cannotSavePage'));

  const adapter = adapterForUrl(target.url);
  if (!adapter) return fail(t('noAdapter'));
  if (!(await hasPermission(target.parsed.originPattern))) {
    return fail(t('needsAccess'));
  }

  const keys = adapter.sections.map((section) => section.key);
  const order = resolveOrder(keys, data.order);
  const hidden = resolveHidden(order, data.hidden);
  // An order equal to the adapter declaration means "no custom order". Storing
  // [] keeps the CSS order rules off until the user actually moves something,
  // so undeclared siblings are never rearranged by accident.
  const naturalOrder =
    order.length === keys.length && order.every((key, index) => key === keys[index]);

  const saved = await mutateSite(
    target,
    (config) => ({
      ...config,
      order: naturalOrder ? [] : order,
      hidden,
      contentWidthPx: data.contentWidthPx,
    }),
    {
      validate: (store) => {
        const existing = getSiteConfig(store.sites, target.parsed.siteId);
        return !existing || !existing.enabled || !store.settings.enabledEverywhere
          ? t('enableFirst')
          : null;
      },
      // Other tabs for this site should show the new layout immediately.
      after: async () => syncAllTabs(),
    },
  );

  return saved.ok ? ok({ saved: true }) : saved;
}

async function handleHello(
  sender: Browser.runtime.MessageSender,
): Promise<Result<ApplyPayload | null>> {
  if (!sender.tab) return fail(t('notAPage'));
  const parsed = parseSiteUrl(sender.url);
  if (!parsed) return fail(t('pageCannotBeThemed'));

  const store = await readStore();
  const config = getSiteConfig(store.sites, parsed.siteId);
  if (!config) return ok(null);

  const allowed = await hasPermission(parsed.originPattern);
  if (!allowed) return ok(null);

  return ok(buildPayload(store, config, sender.url ?? ''));
}

async function seedIfNeeded(): Promise<void> {
  const raw = await browser.storage.local.get([STORAGE_KEYS.meta, STORAGE_KEYS.settings]);
  if (!raw[STORAGE_KEYS.meta]) {
    await browser.storage.local.set({
      [STORAGE_KEYS.meta]: { schemaVersion: SCHEMA_VERSION },
      [STORAGE_KEYS.settings]: raw[STORAGE_KEYS.settings] ?? defaultSettings(),
    });
  }
}

export default defineBackground(() => {
  void seedIfNeeded()
    .then(reconcileRegistrations)
    .catch(() => undefined);

  browser.runtime.onInstalled.addListener(() => {
    void seedIfNeeded()
      .then(reconcileRegistrations)
      .catch(() => undefined);
  });

  browser.commands.onCommand.addListener((command) => {
    void handleCommand(command).catch(() => undefined);
  });

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (isExtensionPage(sender)) {
      const parsed = UiCommandSchema.safeParse(message);
      if (!parsed.success) {
        sendResponse(fail(t('malformedCommand')));
        return false;
      }
      void handleUi(parsed.data, sender)
        .then(sendResponse)
        .catch((error) => sendResponse(fail(toMessage(error))));
      return true;
    }

    const report = SectionReportSchema.safeParse(message);
    if (report.success) {
      const tabId = sender.tab?.id;
      const siteId = parseSiteUrl(sender.url)?.siteId;
      if (tabId !== undefined) {
        if (siteId && report.data.adapterId !== null) {
          sectionReports.set(tabId, { siteId, report: report.data });
          logEvent('detect', sender.url, report.data.adapterId);
        } else {
          sectionReports.delete(tabId);
        }
      }
      sendResponse(ok({ recorded: tabId !== undefined && siteId !== undefined }));
      return false;
    }

    const hello = ContentHelloSchema.safeParse(message);
    if (hello.success) {
      void handleHello(sender)
        .then(sendResponse)
        .catch(() => sendResponse(fail(t('loadSettingsFailed'))));
      return true;
    }

    const layout = LayoutSaveSchema.safeParse(message);
    if (layout.success) {
      void handleLayoutSave(sender, layout.data)
        .then(sendResponse)
        .catch((error) => sendResponse(fail(toMessage(error))));
      return true;
    }

    return false;
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    sectionReports.delete(tabId);
  });

  browser.permissions.onAdded.addListener(() => {
    void reconcileRegistrations().catch(() => undefined);
  });

  browser.permissions.onRemoved.addListener((removed) => {
    const origins = removed.origins ?? [];
    if (origins.length === 0) return;
    const removedOrigins = new Set(
      origins
        .map((origin) => originFromMatchPattern(origin))
        .filter((origin): origin is string => origin !== null),
    );

    void (async () => {
      try {
        const tabs = await browser.tabs.query({});
        for (const tab of tabs) {
          if (tab.id === undefined || !tab.url) continue;
          let tabOrigin: string;
          try {
            tabOrigin = new URL(tab.url).origin;
          } catch {
            continue;
          }
          if (removedOrigins.has(tabOrigin)) {
            await sendToTab(tab.id, { type: 'reset' });
          }
        }
        await reconcileRegistrations();
      } catch {
        // Permission revocation cleanup is best effort.
      }
    })();
  });

  // Optional theme sync (FR-42): another device published a newer snapshot.
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !changes[SYNC_KEY]) return;
    void applySyncedThemes(changes[SYNC_KEY]?.newValue).catch(() => undefined);
  });

  // Cross-tab live sync (FR-37).
  let timer: ReturnType<typeof setTimeout> | undefined;
  onStoreChanged(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      void syncAllTabs();
    }, 100);
  });
});
