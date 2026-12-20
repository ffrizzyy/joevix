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

type SiteStateData = {
  config: { layout: string | null };
  sections: { layoutApplied: boolean; layoutSkipped: number } | null;
};

type SettingsData = { settings: { defaultLayout: string } };

function tracks(page: Page): Promise<number> {
  return page
    .locator('main')
    .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length);
}

test.describe('layout presets (FR-24)', () => {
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

  test('per-site override, global default, and persistence', async () => {
    const two = await command(commands, { type: 'set-layout', url: PAGE_URL, layout: 'two', tabId });
    expect(two.ok).toBe(true);
    await expect.poll(() => tracks(fixture)).toBe(2);
    for (const selector of [
      '[data-testid="song-header"]',
      '[data-lyrics-container="true"]',
      '.SongCommentsWithAds__Container-test',
    ]) {
      expect(await fixture.locator(selector).evaluate((el) => getComputedStyle(el).display)).not.toBe(
        'none',
      );
    }
    const twoState = await command(commands, {
      type: 'get-site-state',
      url: PAGE_URL,
      tabId,
    });
    expect(twoState.ok && (twoState.data as SiteStateData).sections).toEqual({
      found: 4,
      missing: 0,
      reorderable: 4,
      layoutApplied: true,
      layoutSkipped: 0,
    });

    const popup = await openInactivePopup(session, tabId);
    const options = popup.locator('[role="group"][aria-labelledby="layout-label"] button');
    await expect(options).toHaveCount(4);
    await expect(options.nth(2)).toHaveAttribute('aria-pressed', 'true');
    await options.nth(3).click();
    await expect
      .poll(() => tracks(fixture))
      .toBe(12);
    await expect(options.nth(3)).toHaveAttribute('aria-pressed', 'true');
    // Focus keeps the first placeable section wide and centers the rest.
    expect(
      await fixture
        .locator('[data-testid="song-header"]')
        .evaluate((el) => getComputedStyle(el).gridColumnStart),
    ).toBe('2');
    expect(
      await fixture
        .locator('.SongCommentsWithAds__Container-test')
        .evaluate((el) => getComputedStyle(el).gridColumnStart),
    ).toBe('4');

    await options.nth(0).click();
    await expect.poll(() => fixture.locator('main').evaluate((el) => getComputedStyle(el).display)).toBe(
      'flex',
    );
    await expect(options.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await popup.close();

    const defaultTwo = await command(commands, { type: 'set-default-layout', layout: 'two' });
    expect(defaultTwo.ok).toBe(true);
    const settings = await command(commands, { type: 'get-settings' });
    expect(settings.ok && (settings.data as SettingsData).settings.defaultLayout).toBe('two');
    await expect.poll(() => tracks(fixture)).toBe(2);

    await command(commands, { type: 'set-layout', url: PAGE_URL, layout: 'single', tabId });
    await expect.poll(() => fixture.locator('main').evaluate((el) => getComputedStyle(el).display)).toBe(
      'flex',
    );
    // A site override does not follow a later global default.
    await command(commands, { type: 'set-default-layout', layout: 'focus' });
    expect(await fixture.locator('main').evaluate((el) => getComputedStyle(el).display)).toBe(
      'flex',
    );

    await fixture.reload();
    await waitForTheme(fixture);
    expect(await fixture.locator('main').evaluate((el) => getComputedStyle(el).display)).toBe(
      'flex',
    );

    await command(commands, { type: 'set-layout', url: PAGE_URL, layout: null, tabId });
    await expect.poll(() => tracks(fixture)).toBe(12);
    await fixture.reload();
    await waitForTheme(fixture);
    await expect.poll(() => tracks(fixture)).toBe(12);
  });

  test('keeps the natural flow and explains unsupported sections', async () => {
    await fixture.evaluate(() => {
      document.querySelector('[data-lyrics-container]')?.remove();
      document.querySelector('.RecommendedSongs__Container-test')?.remove();
      document.querySelector('.SongCommentsWithAds__Container-test')?.remove();
    });
    await command(commands, { type: 'set-layout', url: PAGE_URL, layout: 'two', tabId });

    expect(await fixture.locator('main').evaluate((el) => getComputedStyle(el).display)).toBe(
      'flex',
    );
    const tooFew = await command(commands, { type: 'get-site-state', url: PAGE_URL, tabId });
    expect(tooFew.ok && (tooFew.data as SiteStateData).sections).toEqual({
      found: 1,
      missing: 3,
      reorderable: 1,
      layoutApplied: false,
      layoutSkipped: 1,
    });
    let popup = await openInactivePopup(session, tabId);
    await expect(popup.locator('.notice')).toContainText(
      'does not have enough movable sections for this layout',
    );
    await popup.close();

    // Put a section back, but nested inside another so CSS cannot place it.
    await fixture.evaluate(() => {
      const main = document.querySelector('main')!;
      const lyrics = document.createElement('div');
      lyrics.setAttribute('data-lyrics-container', 'true');
      lyrics.textContent = 'Lyrics';
      const comments = document.createElement('section');
      comments.className = 'SongCommentsWithAds__Container-test';
      comments.textContent = 'Comments';
      lyrics.append(comments);
      main.append(lyrics);
    });
    await command(commands, { type: 'set-layout', url: PAGE_URL, layout: 'two', tabId });
    await expect.poll(() => tracks(fixture)).toBe(2);
    const partial = await command(commands, { type: 'get-site-state', url: PAGE_URL, tabId });
    expect(partial.ok && (partial.data as SiteStateData).sections).toMatchObject({
      layoutApplied: true,
      layoutSkipped: 1,
    });
    expect(
      await fixture
        .locator('.SongCommentsWithAds__Container-test')
        .evaluate((el) => getComputedStyle(el).display),
    ).not.toBe('none');
    popup = await openInactivePopup(session, tabId);
    await expect(popup.locator('.notice')).toContainText(
      'Some sections on this page cannot use this layout',
    );
    await popup.close();
  });
});
