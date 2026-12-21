import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentType, JSX } from 'preact';
import { browser } from 'wxt/browser';
import { t } from '../../core/i18n';
import type { LayoutPreset, Settings, SiteConfig, Theme } from '../../core/model';
import type { SyncStatus } from '../../core/storage/sync';
import { downloadJson, downloadText, send } from '../../ui/api';
import {
  IconAlert,
  IconCheck,
  IconDownload,
  IconDuplicate,
  IconGlobe,
  IconInfo,
  IconMark,
  IconPalette,
  IconPencil,
  IconPlus,
  IconShield,
  IconTrash,
  IconUpload,
} from '../../ui/icons';
import { themeLabel } from '../../ui/theme-name';
import { ThemeEditor, draftFromTheme, draftToTheme, type Draft } from './theme-editor';

const LAYOUT_PRESETS: readonly LayoutPreset[] = ['single', 'two', 'focus'];

function layoutLabel(layout: LayoutPreset): string {
  if (layout === 'two') return t('layoutTwo');
  if (layout === 'focus') return t('layoutFocus');
  return t('layoutSingle');
}

type TabKey = 'themes' | 'sites' | 'data' | 'about';
type Notice = { kind: 'info' | 'success' | 'error'; text: string };

const TABS: Array<{ key: TabKey; label: () => string; Icon: ComponentType<{ size?: number }> }> = [
  { key: 'themes', label: () => t('tabThemes'), Icon: IconPalette },
  { key: 'sites', label: () => t('tabSites'), Icon: IconGlobe },
  { key: 'data', label: () => t('tabData'), Icon: IconShield },
  { key: 'about', label: () => t('tabAbout'), Icon: IconInfo },
];

function initialTab(): TabKey {
  const hash = location.hash.replace('#', '');
  if (hash === 'privacy' || hash === 'data') return 'data';
  if (hash === 'sites') return 'sites';
  if (hash === 'about') return 'about';
  return 'themes';
}

export function App() {
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [sites, setSites] = useState<SiteConfig[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [previewed, setPreviewed] = useState(0);
  const previewRequest = useRef(0);

  const builtins = themes.filter((theme) => theme.builtin);
  const custom = themes.filter((theme) => !theme.builtin);
  const syncNote =
    syncStatus && (syncStatus.error || !syncStatus.available) ? t('syncError') : null;

  async function load(): Promise<void> {
    const [themesResponse, sitesResponse, settingsResponse, syncResponse] = await Promise.all([
      send<{ themes: Theme[] }>({ type: 'get-themes' }),
      send<{ sites: SiteConfig[] }>({ type: 'get-sites' }),
      send<{ settings: Settings }>({ type: 'get-settings' }),
      send<SyncStatus>({ type: 'get-sync-status' }),
    ]);
    if (themesResponse.ok) setThemes(themesResponse.data.themes);
    if (sitesResponse.ok) setSites(sitesResponse.data.sites);
    if (settingsResponse.ok) setSettings(settingsResponse.data.settings);
    if (syncResponse.ok) setSyncStatus(syncResponse.data);
  }

  async function toggleThemeSync(): Promise<void> {
    if (!syncStatus || busy) return;
    setBusy(true);
    const response = await send<SyncStatus>({
      type: 'set-sync-themes',
      enabled: !syncStatus.enabled,
    });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    setSyncStatus(response.data);
    setNotice(response.data.error ? { kind: 'error', text: t('syncError') } : null);
    await load();
  }

  useEffect(() => {
    void load();
    const onHash = () => setTab(initialTab());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Live preview: every draft change is pushed to open Joevix pages, debounced.
  // The draft is kept when another tab is opened, but the pages are restored.
  useEffect(() => {
    if (!draft || tab !== 'themes') return;
    const request = ++previewRequest.current;
    const timer = setTimeout(() => {
      void send<{ previewed: number }>({
        type: 'preview-theme',
        theme: draftToTheme(draft),
      }).then((response) => {
        if (response.ok && request === previewRequest.current) {
          setPreviewed(response.data.previewed);
        }
      });
    }, 120);
    return () => {
      clearTimeout(timer);
      previewRequest.current += 1;
    };
  }, [draft, tab]);

  useEffect(() => {
    if (tab === 'themes' || !draft) return;
    void send({ type: 'end-preview' });
  }, [tab, draft]);

  // Closing the options page must not leave a preview applied.
  useEffect(() => {
    const end = () => void send({ type: 'end-preview' });
    window.addEventListener('pagehide', end);
    return () => {
      window.removeEventListener('pagehide', end);
      end();
    };
  }, []);

  function startNew(base?: Theme): void {
    const source = base ?? themes.find((theme) => theme.id === 'builtin:light') ?? themes[0];
    if (!source) return;
    const next = draftFromTheme(source, base !== undefined);
    setDraft(base ? next : { ...next, name: t('newTheme') });
    setDraftError(null);
    setPreviewed(0);
  }

  function startEdit(theme: Theme): void {
    setDraft(draftFromTheme({ ...theme, builtin: false }));
    setDraftError(null);
    setPreviewed(0);
  }

  async function saveDraft(): Promise<void> {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) {
      setDraftError(t('nameRequired'));
      return;
    }

    setSavingDraft(true);
    setDraftError(null);
    const id = draft.id ?? `custom:${crypto.randomUUID()}`;
    const response = await send({
      type: 'save-theme',
      theme: draftToTheme({ ...draft, name }, id),
    });
    setSavingDraft(false);

    if (!response.ok) {
      setDraftError(response.error);
      return;
    }

    setDraft(null);
    await send({ type: 'end-preview' });
    await load();
    setNotice({ kind: 'success', text: t('themeSaved') });
  }

  async function cancelDraft(): Promise<void> {
    setDraft(null);
    setDraftError(null);
    setPreviewed(0);
    await send({ type: 'end-preview' });
  }

  async function removeTheme(themeId: string): Promise<void> {
    if (!window.confirm(t('confirmDeleteTheme'))) return;
    setBusy(true);
    const response = await send({ type: 'delete-theme', themeId });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    await load();
    setNotice({ kind: 'success', text: t('deleted') });
  }

  async function toggleGlobal(): Promise<void> {
    if (!settings) return;
    setBusy(true);
    const response = await send({
      type: 'set-enabled-everywhere',
      enabled: !settings.enabledEverywhere,
    });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    setSettings({ ...settings, enabledEverywhere: !settings.enabledEverywhere });
  }

  async function changeDefaultLayout(layout: LayoutPreset): Promise<void> {
    if (!settings || settings.defaultLayout === layout) return;
    setBusy(true);
    const response = await send<{ defaultLayout: LayoutPreset }>({
      type: 'set-default-layout',
      layout,
    });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    setSettings({ ...settings, defaultLayout: layout });
  }

  async function deleteSite(siteId: string): Promise<void> {
    setBusy(true);
    const response = await send({ type: 'delete-site', siteId });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    setSites((current) => current.filter((site) => site.siteId !== siteId));
    setNotice({ kind: 'success', text: t('deleted') });
  }

  async function exportData(): Promise<void> {
    setBusy(true);
    const response = await send<{ json: string }>({ type: 'export-data' });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    downloadJson(`joevix-backup-${stamp}.json`, response.data.json);
  }

  async function exportLog(format: 'json' | 'text'): Promise<void> {
    setBusy(true);
    const response = await send<{ json: string; text: string }>({ type: 'get-log' });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      downloadJson(`joevix-log-${stamp}.json`, response.data.json);
    } else {
      downloadText(`joevix-log-${stamp}.txt`, response.data.text);
    }
  }

  async function clearLog(): Promise<void> {
    setBusy(true);
    const response = await send({ type: 'clear-log' });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    setNotice({ kind: 'success', text: t('logCleared') });
  }

  async function importData(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (file.size > 256 * 1024) {
      setNotice({ kind: 'error', text: t('importFailed') });
      return;
    }

    const text = await file.text();
    setBusy(true);
    const response = await send<{ themes: number; sites: number }>({
      type: 'import-data',
      json: text,
      mode: 'replace',
    });
    setBusy(false);

    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error || t('importFailed') });
      return;
    }

    setNotice({ kind: 'success', text: t('importDone') });
    await load();
  }

  async function deleteAll(): Promise<void> {
    if (!window.confirm(t('confirmDeleteAll'))) return;
    setBusy(true);
    const response = await send({ type: 'delete-all' });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    setNotice({ kind: 'success', text: t('deleted') });
    await load();
  }

  function onTabKeyDown(event: JSX.TargetedKeyboardEvent<HTMLButtonElement>): void {
    const index = TABS.findIndex((item) => item.key === tab);
    let next = -1;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    else return;

    event.preventDefault();
    const nextTab = TABS[next];
    if (!nextTab) return;
    setTab(nextTab.key);
    document.getElementById(`tab-${nextTab.key}`)?.focus();
  }

  return (
    <main class="page">
      <header class="masthead">
        <div class="brandline">
          <IconMark size={36} />
          <h1>{t('optionsTitle')}</h1>
        </div>
        <div class="counts">
          <span class="chip" title={`${themes.length} ${t('themeCount')}`}>
            <IconPalette size={13} />
            <span>{themes.length}</span>
            <span class="sr-only">{t('themeCount')}</span>
          </span>
          <span class="chip" title={`${sites.length} ${t('siteCount')}`}>
            <IconGlobe size={13} />
            <span>{sites.length}</span>
            <span class="sr-only">{t('siteCount')}</span>
          </span>
        </div>
      </header>

      <nav class="tabs" role="tablist" aria-label={t('optionsTitle')}>
        {TABS.map((item) => {
          const TabIcon = item.Icon;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              id={`tab-${item.key}`}
              aria-selected={tab === item.key}
              aria-controls={`panel-${item.key}`}
              tabIndex={tab === item.key ? 0 : -1}
              class="tab"
              onClick={() => setTab(item.key)}
              onKeyDown={onTabKeyDown}
            >
              <TabIcon size={15} />
              <span>{item.label()}</span>
            </button>
          );
        })}
      </nav>

      {notice ? (
        <p class={`notice notice-${notice.kind}`} role="status">
          {notice.kind === 'success' ? (
            <IconCheck size={14} />
          ) : notice.kind === 'info' ? (
            <IconInfo size={14} />
          ) : (
            <IconAlert size={14} />
          )}
          <span>{notice.text}</span>
        </p>
      ) : null}

      {tab === 'themes' ? (
        <section id="panel-themes" role="tabpanel" aria-labelledby="tab-themes" class="panel">
          {draft ? (
            <ThemeEditor
              draft={draft}
              isNew={draft.id === null}
              saving={savingDraft}
              error={draftError}
              previewed={previewed}
              onChange={setDraft}
              onSave={() => void saveDraft()}
              onCancel={() => void cancelDraft()}
            />
          ) : (
            <>
              <div class="row">
                <h2 class="section-title tight">{t('builtInThemes')}</h2>
                <button
                  type="button"
                  class="btn btn-primary btn-square"
                  aria-label={t('newTheme')}
                  title={t('newTheme')}
                  onClick={() => startNew()}
                >
                  <IconPlus size={16} />
                </button>
              </div>

              <div class="theme-grid">
                {builtins.map((theme) => (
                  <article class="card theme-card" key={theme.id}>
                    <ThemeSwatch theme={theme} />
                    <div class="card-heading">
                      <div class="card-meta-text">
                        <h3 class="card-title">{themeLabel(theme)}</h3>
                      </div>
                      <div class="card-actions">
                        <button
                          type="button"
                          class="btn btn-quiet btn-square"
                          aria-label={`${t('duplicate')}: ${themeLabel(theme)}`}
                          title={t('duplicate')}
                          onClick={() => startNew(theme)}
                        >
                          <IconDuplicate size={15} />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>

              <h2 class="section-title">{t('yourThemes')}</h2>
              {custom.length === 0 ? (
                <p class="muted empty-note">{t('noCustomThemes')}</p>
              ) : (
                <div class="theme-grid">
                  {custom.map((theme) => (
                    <article class="card theme-card" key={theme.id}>
                      <ThemeSwatch theme={theme} />
                      <div class="card-heading">
                        <div class="card-meta-text">
                          <h3 class="card-title">{theme.name}</h3>
                          <p class="meta">
                            <span
                              class="mode-dot"
                              aria-hidden="true"
                              style={{ background: theme.colors.accent }}
                            />
                            {theme.font.sizePx}px
                          </p>
                        </div>
                        <div class="card-actions">
                          <button
                            type="button"
                            class="btn btn-quiet btn-square"
                            aria-label={`${t('edit')}: ${theme.name}`}
                            title={t('edit')}
                            onClick={() => startEdit(theme)}
                          >
                            <IconPencil size={15} />
                          </button>
                          <button
                            type="button"
                            class="btn btn-quiet btn-square"
                            aria-label={`${t('duplicate')}: ${theme.name}`}
                            title={t('duplicate')}
                            onClick={() => startNew(theme)}
                          >
                            <IconDuplicate size={15} />
                          </button>
                          <button
                            type="button"
                            class="btn btn-quiet btn-square btn-danger"
                            aria-label={`${t('delete')}: ${theme.name}`}
                            title={t('delete')}
                            disabled={busy}
                            onClick={() => void removeTheme(theme.id)}
                          >
                            <IconTrash size={15} />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      ) : null}

      {tab === 'sites' ? (
        <section id="panel-sites" role="tabpanel" aria-labelledby="tab-sites" class="panel">
          <div class="card row-card">
            <div>
              <h2 class="card-title">{t('globalOff')}</h2>
              <p class="meta">{t('globalOffHint')}</p>
            </div>
            <button
              type="button"
              role="switch"
              class="switch"
              aria-checked={settings?.enabledEverywhere ?? true}
              aria-label={t('globalOff')}
              disabled={busy || !settings}
              onClick={() => void toggleGlobal()}
            >
              <span class="switch-track" aria-hidden="true">
                <span class="switch-knob" />
              </span>
            </button>
          </div>

          <div class="card row-card">
            <div>
              <h2 id="default-layout-title" class="card-title">
                {t('defaultLayoutTitle')}
              </h2>
              <p class="meta">{t('layoutDefaultHint')}</p>
            </div>
            <div class="segmented" role="group" aria-labelledby="default-layout-title">
              {LAYOUT_PRESETS.map((layout) => (
                <button
                  key={layout}
                  type="button"
                  class="segment"
                  aria-pressed={(settings?.defaultLayout ?? 'single') === layout}
                  disabled={busy || !settings}
                  onClick={() => void changeDefaultLayout(layout)}
                >
                  {layoutLabel(layout)}
                </button>
              ))}
            </div>
          </div>

          <h2 class="section-title">{t('sitesTitle')}</h2>
          {sites.length === 0 ? <p class="muted empty-note">{t('sitesEmpty')}</p> : null}
          {sites.length > 0 ? (
            <ul class="list">
              {sites.map((site) => (
                <li class="list-row" key={site.siteId}>
                  <span class="site-badge" aria-hidden="true">
                    <IconGlobe size={15} />
                  </span>
                  <span class="site-name">{site.siteId}</span>
                  <span class={`tag ${site.enabled ? 'tag-on' : 'tag-off'}`}>
                    <span class="tag-dot" aria-hidden="true" />
                    {site.enabled ? t('siteEnabled') : t('siteDisabled')}
                  </span>
                  <button
                    type="button"
                    class="btn btn-quiet btn-square btn-danger"
                    aria-label={`${t('deleteData')}: ${site.siteId}`}
                    title={t('deleteData')}
                    disabled={busy}
                    onClick={() => void deleteSite(site.siteId)}
                  >
                    <IconTrash size={15} />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {tab === 'data' ? (
        <section id="panel-data" role="tabpanel" aria-labelledby="tab-data" class="panel">
          <div class="card">
            <div class="section-head">
              <h2 class="card-title">{t('privacyTitle')}</h2>
              <IconShield size={18} />
            </div>
            <p>{t('privacyBody')}</p>
            <p class="mono muted">{t('privacyKeys')}</p>
          </div>

          <div class="card row-card">
            <div>
              <h2 class="card-title">{t('syncThemesTitle')}</h2>
              <p class="meta">{t('syncThemesHint')}</p>
              {syncNote ? (
                <p class="meta sync-warning" role="status">
                  {syncNote}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              role="switch"
              class="switch"
              aria-checked={syncStatus?.enabled ?? false}
              aria-label={t('syncThemesTitle')}
              disabled={busy || !syncStatus || (!syncStatus.enabled && !syncStatus.available)}
              onClick={() => void toggleThemeSync()}
            >
              <span class="switch-track" aria-hidden="true">
                <span class="switch-knob" />
              </span>
            </button>
          </div>

          <div class="card row-card">
            <div>
              <h2 class="card-title">{t('logTitle')}</h2>
              <p class="meta">{t('logHint')}</p>
            </div>
            <div class="actions">
              <button
                type="button"
                class="btn"
                disabled={busy}
                onClick={() => void exportLog('json')}
              >
                <IconDownload size={15} />
                {t('logExportJson')}
              </button>
              <button
                type="button"
                class="btn"
                disabled={busy}
                onClick={() => void exportLog('text')}
              >
                <IconDownload size={15} />
                {t('logExportText')}
              </button>
              <button
                type="button"
                class="btn btn-danger"
                disabled={busy}
                onClick={() => void clearLog()}
              >
                <IconTrash size={15} />
                {t('logClear')}
              </button>
            </div>
          </div>

          <div class="actions">
            <button type="button" class="btn" disabled={busy} onClick={() => void exportData()}>
              <IconDownload size={15} />
              {t('exportData')}
            </button>

            <label class="btn file-btn">
              <IconUpload size={15} />
              <span>{t('importData')}</span>
              <input
                type="file"
                accept=".json,application/json"
                disabled={busy}
                onChange={(event) => void importData(event)}
              />
            </label>

            <button
              type="button"
              class="btn btn-danger"
              disabled={busy}
              onClick={() => void deleteAll()}
            >
              <IconTrash size={15} />
              {t('deleteAll')}
            </button>
          </div>
        </section>
      ) : null}

      {tab === 'about' ? (
        <section id="panel-about" role="tabpanel" aria-labelledby="tab-about" class="panel">
          <div class="card">
            <div class="section-head">
              <div class="about-brand">
                <IconMark size={30} />
                <h2 class="card-title">{t('appName')}</h2>
              </div>
              <span class="chip" title={`${t('version')} ${browser.runtime.getManifest().version}`}>
                v{browser.runtime.getManifest().version}
              </span>
            </div>
            <p>{t('aboutBody')}</p>
          </div>
        </section>
      ) : null}
    </main>
  );
}

function ThemeSwatch({ theme }: { theme: Theme }) {
  return (
    <div class="swatch" aria-hidden="true">
      <span style={{ background: theme.colors.background }} />
      <span style={{ background: theme.colors.surface }} />
      <span style={{ background: theme.colors.text }} />
      <span style={{ background: theme.colors.accent }} />
    </div>
  );
}
