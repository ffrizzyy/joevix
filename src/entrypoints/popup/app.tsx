import { useEffect, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { t } from '../../core/i18n';
import type { Diagnostics, SiteState } from '../../core/messaging';
import type { Density, LayoutPreset, SiteConfig } from '../../core/model';
import { activeTab, copyText, openOptions, send } from '../../ui/api';
import {
  IconAlert,
  IconCheck,
  IconDuplicate,
  IconGear,
  IconInfo,
  IconLayout,
  IconMark,
  IconMinus,
  IconPalette,
  IconPlus,
  IconPower,
  IconReset,
  IconShield,
  IconSparkle,
  IconX,
} from '../../ui/icons';
import { themeLabel } from '../../ui/theme-name';

type Phase = 'loading' | 'unsupported' | 'ready';
type Notice = { kind: 'info' | 'warning' | 'error'; text: string };

const MIN_SIZE = 12;
const MAX_SIZE = 40;

function clampSize(value: number): number {
  return Math.min(MAX_SIZE, Math.max(MIN_SIZE, value));
}

function layoutLabel(layout: LayoutPreset): string {
  if (layout === 'two') return t('layoutTwo');
  if (layout === 'focus') return t('layoutFocus');
  return t('layoutSingle');
}

const LAYOUT_CHOICES: ReadonlyArray<LayoutPreset | null> = [null, 'single', 'two', 'focus'];

function densityLabel(density: Density): string {
  if (density === 'compact') return t('densityCompact');
  if (density === 'roomy') return t('densityRoomy');
  return t('densityCozy');
}

const DENSITY_CHOICES: readonly Density[] = ['compact', 'cozy', 'roomy'];

export function App() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [state, setState] = useState<SiteState | null>(null);
  const [url, setUrl] = useState('');
  const [tabId, setTabId] = useState<number | undefined>(undefined);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(): Promise<void> {
    const tab = await activeTab();
    setTabId(tab.id);
    if (!tab.url) {
      setPhase('unsupported');
      return;
    }

    const response = await send<SiteState>({
      type: 'get-site-state',
      url: tab.url,
      tabId: tab.id,
    });

    if (!response.ok) {
      setPhase('unsupported');
      return;
    }

    setUrl(tab.url);
    setState(response.data);
    setPhase('ready');

    if (response.data.missingTheme) {
      setNotice({ kind: 'warning', text: t('missingTheme') });
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function chooseTheme(themeId: string): Promise<void> {
    if (!state || !url) return;
    setBusy(true);
    setState({ ...state, config: { ...state.config, themeId } });
    const response = await send({
      type: 'set-theme',
      url,
      themeId,
      tabId,
    });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      await load();
    }
  }

  async function toggleSite(): Promise<void> {
    if (!state || !url) return;
    const nextEnabled = !state.config.enabled;

    if (nextEnabled) {
      // Must be the first await in the click handler: the gesture cannot survive one.
      let granted = false;
      try {
        granted = await browser.permissions.request({ origins: [state.originPattern] });
      } catch {
        granted = false;
      }
      if (!granted) {
        setNotice({ kind: 'error', text: t('permissionDenied') });
        return;
      }
    }

    setBusy(true);
    const response = await send({
      type: 'set-enabled',
      url,
      enabled: nextEnabled,
      tabId,
    });
    setBusy(false);

    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    await load();
    setNotice(null);
  }

  async function changeSize(delta: number): Promise<void> {
    if (!state || !url) return;
    const current = state.config.fontSizePx ?? 18;
    const next = clampSize(current + delta);
    if (next === current) return;

    setState({ ...state, config: { ...state.config, fontSizePx: next } });
    const response = await send({ type: 'set-font-size', url, sizePx: next, tabId });
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
    }
  }

  async function chooseLayout(layout: LayoutPreset | null): Promise<void> {
    if (!state || !url || state.config.layout === layout) return;
    setBusy(true);
    const response = await send<SiteConfig>({ type: 'set-layout', url, layout, tabId });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    setState({ ...state, config: response.data });
    setNotice(null);
    await load();
  }

  async function chooseDensity(density: Density): Promise<void> {
    if (!state || !url || state.config.density === density) return;
    setBusy(true);
    const response = await send<SiteConfig>({ type: 'set-density', url, density, tabId });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    setState({ ...state, config: response.data });
    setNotice(null);
  }

  async function resetSite(): Promise<void> {
    if (!url) return;
    setBusy(true);
    const response = await send({ type: 'reset-site', url, tabId });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    setNotice(null);
    await load();
  }

  async function startEdit(): Promise<void> {
    if (!url) return;
    setBusy(true);
    const response = await send({ type: 'start-edit', url, tabId });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    window.close();
  }

  async function completeWelcome(themeId: string | null): Promise<void> {
    setBusy(true);
    const response = await send({ type: 'complete-welcome', themeId });
    setBusy(false);
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }
    setNotice(null);
    await load();
  }

  async function copyDiagnostics(): Promise<void> {
    const response = await send<Diagnostics>({ type: 'get-diagnostics' });
    if (!response.ok) {
      setNotice({ kind: 'error', text: response.error });
      return;
    }

    const data = response.data;
    const adapter = data.adapterId
      ? `${data.adapterId}${data.adapterVersion ? ` v${data.adapterVersion}` : ''}`
      : t('diagNone');
    const lines = [
      `Joevix ${data.version}`,
      `${t('diagSite')}: ${data.siteId ?? t('diagNone')}`,
      `${t('diagAdapter')}: ${adapter}`,
      `${t('diagLayout')}: ${layoutLabel(data.layout)}`,
      `${t('diagSections')}: ${data.sectionsFound}`,
      data.sectionsMissing.length > 0
        ? `${t('diagMissing')}: ${data.sectionsMissing.join(', ')}`
        : null,
      data.adapterId && !data.hasReport ? t('diagNoReport') : null,
      new Date(data.createdAt).toISOString(),
    ].filter((line): line is string => line !== null);

    const copied = await copyText(lines.join('\n'));
    setNotice({
      kind: copied ? 'info' : 'error',
      text: copied ? t('diagnosticsCopied') : t('copyFailed'),
    });
  }

  const onboarding = phase === 'ready' && state !== null && !state.settings.onboarded;
  const welcomeThemes = state ? state.themes.filter((theme) => theme.builtin).slice(0, 3) : [];
  const totalSections = state?.sections ? state.sections.found + state.sections.missing : 0;
  const effectiveLayout = state ? (state.config.layout ?? state.settings.defaultLayout) : 'single';
  const layoutNotice =
    state && effectiveLayout !== 'single' && state.adapterAvailable && state.sections
      ? !state.sections.layoutApplied
        ? t('layoutNotEnough')
        : state.sections.layoutSkipped > 0
          ? t('layoutSkipped')
          : null
      : null;
  const banner: Notice | null =
    notice ?? (layoutNotice ? { kind: 'warning', text: layoutNotice } : null);

  return (
    <main class="app">
      <header class="header">
        <div class="identity">
          <span class="mark">
            <IconMark size={34} />
          </span>
          <div class="identity-text">
            <h1 class="brand">{t('appName')}</h1>
            <p class="host">{hostLabel(url)}</p>
          </div>
        </div>
        {phase === 'ready' && state ? (
          <button
            type="button"
            role="switch"
            class="switch"
            aria-checked={state.config.enabled}
            aria-label={t('onThisSite')}
            title={t('onThisSite')}
            disabled={busy}
            onClick={() => void toggleSite()}
          >
            <span class="switch-track" aria-hidden="true">
              <span class="switch-knob" />
            </span>
          </button>
        ) : null}
      </header>

      {phase === 'loading' ? <p class="muted pad">{t('loading')}</p> : null}

      {phase === 'unsupported' ? (
        <section class="empty">
          <h2 class="heading">{t('unsupportedTitle')}</h2>
          <p class="muted">{t('unsupportedBody')}</p>
        </section>
      ) : null}

      {phase === 'ready' && state ? (
        <>
          {banner ? (
            <p class={`notice notice-${banner.kind} banner`} role="status">
              {banner.kind === 'info' ? <IconInfo size={14} /> : <IconAlert size={14} />}
              <span>{banner.text}</span>
            </p>
          ) : null}

          {!state.config.enabled ? (
            <section class="section">
              <div class="enable">
                <p class="enable-text">{t('offOnThisSite')}</p>
                <button
                  type="button"
                  class="btn btn-primary"
                  disabled={busy}
                  onClick={() => void toggleSite()}
                >
                  <IconPower size={15} />
                  {t('enableSite')}
                </button>
              </div>
            </section>
          ) : null}

          {onboarding ? (
            <section class="section welcome" aria-labelledby="welcome-title">
              <div class="section-head">
                <h2 id="welcome-title" class="heading">
                  <IconSparkle size={14} />
                  {t('welcomeTitle')}
                </h2>
                <button
                  type="button"
                  class="icon-btn"
                  aria-label={t('welcomeSkip')}
                  title={t('welcomeSkip')}
                  disabled={busy}
                  onClick={() => void completeWelcome(null)}
                >
                  <IconX size={15} />
                </button>
              </div>
              <p class="hint welcome-hint">{t('welcomeBody')}</p>
              <div class="themes">
                {welcomeThemes.map((theme) => (
                  <ThemeTile
                    key={theme.id}
                    name={themeLabel(theme)}
                    colors={[theme.colors.background, theme.colors.text, theme.colors.accent]}
                    selected={state?.settings.defaultThemeId === theme.id}
                    disabled={busy}
                    onSelect={() => void completeWelcome(theme.id)}
                  />
                ))}
              </div>
            </section>
          ) : (
            <section class="section" aria-labelledby="theme-label">
              <div class="section-head">
                <h2 id="theme-label" class="label">
                  {t('theme')}
                </h2>
                <button
                  type="button"
                  class="icon-btn"
                  aria-label={t('manageThemes')}
                  title={t('manageThemes')}
                  onClick={() => void openOptions('themes')}
                >
                  <IconPalette size={15} />
                </button>
              </div>
              <div class="themes">
                <ThemeTile
                  name={t('systemTheme')}
                  colors={systemColors(state)}
                  selected={state.config.themeId === 'system'}
                  disabled={busy || !state.config.enabled}
                  onSelect={() => void chooseTheme('system')}
                />
                {state.themes.map((theme) => (
                  <ThemeTile
                    key={theme.id}
                    name={themeLabel(theme)}
                    colors={[theme.colors.background, theme.colors.text, theme.colors.accent]}
                    selected={state.config.themeId === theme.id}
                    disabled={busy || !state.config.enabled}
                    onSelect={() => void chooseTheme(theme.id)}
                  />
                ))}
                <button
                  type="button"
                  class="theme theme-add"
                  aria-label={t('customTheme')}
                  title={t('customTheme')}
                  onClick={() => void openOptions('themes')}
                >
                  <IconPlus size={16} />
                </button>
              </div>
            </section>
          )}

          <section class="section" aria-labelledby="size-label">
            <div class="section-head">
              <h2 id="size-label" class="label">
                {t('textSize')}
              </h2>
            </div>
            <div class="stepper">
              <button
                type="button"
                class="icon-btn"
                aria-label={t('decreaseText')}
                title={t('decreaseText')}
                disabled={busy || !state.config.enabled}
                onClick={() => void changeSize(-1)}
              >
                <IconMinus size={15} />
              </button>
              <span class="size-value" aria-live="polite">
                {state.config.fontSizePx ?? 18}px
              </span>
              <button
                type="button"
                class="icon-btn"
                aria-label={t('increaseText')}
                title={t('increaseText')}
                disabled={busy || !state.config.enabled}
                onClick={() => void changeSize(1)}
              >
                <IconPlus size={15} />
              </button>
            </div>
          </section>

          <section class="section" aria-labelledby="layout-label">
            <div class="section-head">
              <h2 id="layout-label" class="label">
                {t('layoutTitle')}
              </h2>
            </div>
            <div class="layout-options" role="group" aria-labelledby="layout-label">
              {LAYOUT_CHOICES.map((value) => (
                <button
                  key={value ?? 'default'}
                  type="button"
                  class="layout-option"
                  aria-pressed={state.config.layout === value}
                  disabled={busy || !state.config.enabled}
                  title={
                    value === null
                      ? `${t('layoutDefault')} (${layoutLabel(state.settings.defaultLayout)})`
                      : layoutLabel(value)
                  }
                  onClick={() => void chooseLayout(value)}
                >
                  {value === null ? t('layoutDefault') : layoutLabel(value)}
                </button>
              ))}
            </div>
          </section>

          <section class="section" aria-labelledby="density-label">
            <div class="section-head">
              <h2 id="density-label" class="label">
                {t('densityTitle')}
              </h2>
            </div>
            <div
              class="layout-options density-options"
              role="group"
              aria-labelledby="density-label"
            >
              {DENSITY_CHOICES.map((value) => (
                <button
                  key={value}
                  type="button"
                  class="layout-option"
                  aria-pressed={state.config.density === value}
                  disabled={busy || !state.config.enabled}
                  title={densityLabel(value)}
                  onClick={() => void chooseDensity(value)}
                >
                  {densityLabel(value)}
                </button>
              ))}
            </div>
          </section>

          <section class="section actions">
            <button
              type="button"
              class="btn btn-primary"
              disabled={busy || !state.config.enabled || !state.adapterAvailable}
              title={
                !state.config.enabled
                  ? t('editNeedsEnabled')
                  : state.adapterAvailable
                    ? t('editLayout')
                    : t('editUnavailable')
              }
              onClick={() => void startEdit()}
            >
              <IconLayout size={15} />
              {t('editLayout')}
            </button>
            <button
              type="button"
              class="btn btn-square"
              aria-label={t('resetSite')}
              title={t('resetSite')}
              disabled={busy}
              onClick={() => void resetSite()}
            >
              <IconReset size={16} />
            </button>
            {state.config.enabled && state.adapterAvailable && state.sections ? (
              <p class={state.sections.missing > 0 ? 'status-chip warn' : 'status-chip'}>
                {state.sections.missing > 0 ? <IconAlert size={12} /> : <IconCheck size={12} />}
                <span aria-hidden="true">
                  {state.sections.found}/{totalSections}
                </span>
                <span class="sr-only">
                  {state.sections.missing > 0
                    ? t('sectionsMissing')
                    : `${state.sections.found} of ${totalSections} ${t('sectionsFound')}`}
                </span>
              </p>
            ) : null}
            {state.config.enabled && state.adapterAvailable && !state.sections ? (
              <p class="hint hint-span">{t('adapterReload')}</p>
            ) : null}
            {state.config.enabled && !state.adapterAvailable ? (
              <p class="hint hint-span">{t('editUnavailable')}</p>
            ) : null}
          </section>

          <footer class="footer">
            <button
              type="button"
              class="icon-btn"
              aria-label={t('settings')}
              title={t('settings')}
              onClick={() => void openOptions()}
            >
              <IconGear size={17} />
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label={t('privacy')}
              title={t('privacy')}
              onClick={() => void openOptions('privacy')}
            >
              <IconShield size={17} />
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label={t('copyDiagnostics')}
              title={t('copyDiagnostics')}
              onClick={() => void copyDiagnostics()}
            >
              <IconDuplicate size={17} />
            </button>
          </footer>
        </>
      ) : null}
    </main>
  );
}

function hostLabel(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

function systemColors(state: SiteState): string[] {
  const light = state.themes.find((theme) => theme.id === 'builtin:light');
  const dark = state.themes.find((theme) => theme.id === 'builtin:dark');
  return [light?.colors.background ?? '#ffffff', dark?.colors.background ?? '#111111'];
}

function ThemeTile(props: {
  name: string;
  colors: string[];
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      class="theme"
      aria-pressed={props.selected}
      title={props.name}
      disabled={props.disabled}
      onClick={props.onSelect}
    >
      <span class="swatch" aria-hidden="true">
        {props.colors.map((color, index) => (
          <span key={index} style={{ background: color }} />
        ))}
        {props.selected ? (
          <span class="check-badge">
            <IconCheck size={11} />
          </span>
        ) : null}
      </span>
      <span class="theme-name">{props.name}</span>
    </button>
  );
}
