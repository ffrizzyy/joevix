import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  command,
  enableSite,
  launchExtension,
  openCommands,
  openFixture,
  openInactivePopup,
  PAGE_URL,
  waitForTheme,
  type Session,
} from './helpers';

type SiteStateData = { config: { density: string } };
type Spacing = { gap: string; pad: string };

function spacing(page: Page): Promise<Spacing> {
  return page.locator('main').evaluate((main) => ({
    gap: getComputedStyle(main).rowGap,
    pad: getComputedStyle(main.firstElementChild!).paddingTop,
  }));
}

test.describe('spacing density (FR-25)', () => {
  let session: Session;
  let fixture: Page;
  let commands: Page;
  let tabId: number;

  test.beforeEach(async () => {
    session = await launchExtension();
    fixture = await openFixture(session.context);
    commands = await openCommands(session.context, session.extensionId);
    tabId = await enableSite(commands, session.worker);
    await waitForTheme(fixture);
  });

  test.afterEach(async () => {
    await session.dispose();
  });

  test('three-step density persists per site and resets', async () => {
    expect(await spacing(fixture)).toEqual({ gap: '8px', pad: '8px' });
    const initial = await command(commands, { type: 'get-site-state', url: PAGE_URL, tabId });
    expect(initial.ok && (initial.data as SiteStateData).config.density).toBe('cozy');

    const roomy = await command(commands, {
      type: 'set-density',
      url: PAGE_URL,
      density: 'roomy',
      tabId,
    });
    expect(roomy.ok).toBe(true);
    await expect.poll(() => spacing(fixture)).toEqual({ gap: '16px', pad: '12px' });
    const saved = await command(commands, { type: 'get-site-state', url: PAGE_URL, tabId });
    expect(saved.ok && (saved.data as SiteStateData).config.density).toBe('roomy');

    const popup = await openInactivePopup(session, tabId);
    const options = popup.locator('.density-options button');
    await expect(options).toHaveCount(3);
    await expect(options.nth(2)).toHaveAttribute('aria-pressed', 'true');
    await options.nth(0).click();
    await expect.poll(() => spacing(fixture)).toEqual({ gap: '4px', pad: '4px' });
    await expect(options.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await popup.close();

    await fixture.reload();
    await waitForTheme(fixture);
    await expect.poll(() => spacing(fixture)).toEqual({ gap: '4px', pad: '4px' });

    await command(commands, { type: 'reset-site', url: PAGE_URL, tabId });
    await expect.poll(() => spacing(fixture)).toEqual({ gap: '8px', pad: '8px' });
  });
});
