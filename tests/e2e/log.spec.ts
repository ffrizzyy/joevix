import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  command,
  enableSite,
  launchExtension,
  openCommands,
  openFixture,
  waitForTheme,
  type Session,
} from './helpers';

type LogEvent = {
  at: number;
  kind: string;
  origin: string | null;
  adapter: string | null;
};

type LogExport = { json: string; text: string };

async function readLog(page: Page): Promise<{ data: LogExport; events: LogEvent[] }> {
  const response = await command(page, { type: 'get-log' });
  if (!response.ok) throw new Error(response.error);
  const data = response.data as LogExport;
  const parsed = JSON.parse(data.json) as { events: LogEvent[] };
  return { data, events: parsed.events };
}

async function readLocal(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(async () => {
    const chromeApi = (
      globalThis as unknown as {
        chrome: { storage: { local: { get: (keys: null) => Promise<Record<string, unknown>> } } };
      }
    ).chrome;
    return chromeApi.storage.local.get(null);
  });
}

async function exportedDownload(
  page: Page,
  button: string,
): Promise<{
  filename: string;
  text: string;
}> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: button }).click(),
  ]);
  const text = await readFile(await download.path(), 'utf8');
  return { filename: download.suggestedFilename(), text };
}

/** A valid envelope whose parsed sites exceed the 200 KB store cap. */
function oversizedEnvelope(): string {
  const order = Array.from({ length: 100 }, (_, index) => `section-${index}`.padEnd(64, 'x'));
  const sites: Record<string, unknown> = {};
  for (let index = 0; index < 32; index += 1) {
    const siteId = `s${index}.example`;
    sites[siteId] = { siteId, order };
  }
  return JSON.stringify({
    kind: 'joevix-export',
    schemaVersion: 1,
    exportedAt: Date.now(),
    themes: [],
    sites,
  });
}

test.describe('diagnostic log (A09)', () => {
  let session: Session;
  let fixture: Page;
  let commands: Page;

  test.beforeEach(async () => {
    session = await launchExtension();
    fixture = await openFixture(session.context);
    commands = await openCommands(session.context, session.extensionId);
    await enableSite(commands, session.worker);
    await waitForTheme(fixture);
  });

  test.afterEach(async () => {
    await session.dispose();
  });

  test('records adapter detection metadata and exports JSON and text', async () => {
    await expect
      .poll(async () => (await readLog(commands)).events.some((event) => event.kind === 'detect'))
      .toBe(true);

    const { data, events } = await readLog(commands);
    const detect = events.find((event) => event.kind === 'detect');
    expect(detect?.origin).toBe('https://genius.com');
    expect(detect?.adapter).toBe('genius');
    for (const event of events) {
      expect(Object.keys(event).sort()).toEqual(['adapter', 'at', 'kind', 'origin']);
    }
    expect(data.text).toContain('detect');
    expect(data.text).toContain('origin=https://genius.com');
    expect(data.text).toContain('adapter=genius');
    for (const content of [data.json, data.text]) {
      expect(content).not.toContain('bohemian');
      expect(content).not.toContain('Is this the real life');
    }

    const local = await readLocal(commands);
    expect(local['joevix:log']).toEqual(events);

    await commands.locator('#tab-data').click();
    const jsonDownload = await exportedDownload(commands, 'Export JSON');
    expect(jsonDownload.filename).toMatch(/^joevix-log-\d{4}-\d{2}-\d{2}\.json$/);
    const exported = JSON.parse(jsonDownload.text) as { events: LogEvent[] };
    expect(exported.events).toEqual(events);

    const textDownload = await exportedDownload(commands, 'Export text');
    expect(textDownload.filename).toMatch(/^joevix-log-\d{4}-\d{2}-\d{2}\.txt$/);
    expect(textDownload.text).toBe(data.text);
  });

  test('logs quota failures and the clear button empties the log', async () => {
    const result = await command(commands, {
      type: 'import-data',
      json: oversizedEnvelope(),
      mode: 'replace',
    });
    expect(result.ok).toBe(false);

    await expect
      .poll(async () => (await readLog(commands)).events.map((event) => event.kind))
      .toContain('quota');
    const { events } = await readLog(commands);
    expect(events.find((event) => event.kind === 'quota')).toMatchObject({
      origin: null,
      adapter: null,
    });

    await commands.locator('#tab-data').click();
    await commands.getByRole('button', { name: 'Clear log' }).click();
    await expect(commands.locator('.notice')).toContainText('Diagnostic log cleared.');
    await expect.poll(async () => (await readLog(commands)).events).toEqual([]);
    expect(await readLocal(commands)).not.toHaveProperty('joevix:log');
  });

  test('Delete all my data clears the diagnostic log too', async () => {
    await expect.poll(async () => (await readLog(commands)).events.length).toBeGreaterThan(0);

    commands.once('dialog', (dialog) => void dialog.accept());
    await commands.locator('#tab-data').click();
    await commands
      .locator('#panel-data button.btn-danger')
      .filter({ hasText: 'Delete all my data' })
      .click();
    await expect.poll(async () => (await readLog(commands)).events).toEqual([]);
    expect(await readLocal(commands)).not.toHaveProperty('joevix:log');
  });
});
