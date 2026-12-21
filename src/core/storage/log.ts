import { browser } from 'wxt/browser';
import { STORAGE_KEYS } from '../model';

/** Persistent diagnostic ring buffer (A09): metadata only, never page text. */
export const LOG_MAX_EVENTS = 100;
export const LOG_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const LOG_SCHEMA_VERSION = 1;
export const LOG_KINDS = ['detect', 'apply', 'inject', 'storage', 'quota'] as const;

export type LogKind = (typeof LOG_KINDS)[number];

export type LogEvent = {
  at: number;
  kind: LogKind;
  origin: string | null;
  adapter: string | null;
};

export type LogExport = {
  json: string;
  text: string;
};

const ORIGIN_MAX = 512;
const ADAPTER_MAX = 64;

function cleanText(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= max ? value : null;
}

function isKind(value: unknown): value is LogKind {
  return typeof value === 'string' && (LOG_KINDS as readonly string[]).includes(value);
}

function parseEvent(value: unknown): LogEvent | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (!isKind(raw.kind)) return null;
  if (typeof raw.at !== 'number' || !Number.isInteger(raw.at) || raw.at < 0) return null;
  return {
    at: raw.at,
    kind: raw.kind,
    origin: cleanText(raw.origin, ORIGIN_MAX),
    adapter: cleanText(raw.adapter, ADAPTER_MAX),
  };
}

/** Validates stored events, drops anything older than 30 days, and keeps the last 100. */
export function parseLog(value: unknown, now = Date.now()): LogEvent[] {
  if (!Array.isArray(value)) return [];
  const cutoff = now - LOG_MAX_AGE_MS;
  const events: LogEvent[] = [];
  for (const item of value) {
    const event = parseEvent(item);
    if (event && event.at >= cutoff) events.push(event);
  }
  return events.slice(-LOG_MAX_EVENTS);
}

export async function readLog(now = Date.now()): Promise<LogEvent[]> {
  try {
    const raw = (await browser.storage.local.get(STORAGE_KEYS.log)) as Record<string, unknown>;
    return parseLog(raw?.[STORAGE_KEYS.log], now);
  } catch {
    return [];
  }
}

let queue: Promise<void> = Promise.resolve();

/**
 * Appends one metadata-only event. Logging is best effort and queued so
 * concurrent failures cannot overwrite each other; it never rejects.
 */
export function appendLog(input: {
  kind: LogKind;
  origin?: string | null;
  adapter?: string | null;
  at?: number;
}): Promise<void> {
  queue = queue.then(async () => {
    try {
      const at = input.at ?? Date.now();
      const events = await readLog(at);
      events.push({
        at,
        kind: input.kind,
        origin: cleanText(input.origin, ORIGIN_MAX),
        adapter: cleanText(input.adapter, ADAPTER_MAX),
      });
      await browser.storage.local.set({
        [STORAGE_KEYS.log]: events.slice(-LOG_MAX_EVENTS),
      });
    } catch {
      // A full or unavailable storage area must never break the main flow.
    }
  });
  return queue;
}

export function clearLog(): Promise<void> {
  queue = queue.then(() => browser.storage.local.remove(STORAGE_KEYS.log)).catch(() => undefined);
  return queue;
}

function eventLine(event: LogEvent): string {
  return `${new Date(event.at).toISOString()}\t${event.kind}\torigin=${event.origin ?? 'none'}\tadapter=${event.adapter ?? 'none'}`;
}

export function formatLog(events: readonly LogEvent[], now = Date.now()): LogExport {
  const json = JSON.stringify(
    {
      schemaVersion: LOG_SCHEMA_VERSION,
      exportedAt: new Date(now).toISOString(),
      events,
    },
    null,
    2,
  );
  const header = 'Joevix diagnostic log';
  const text = events.length === 0 ? header : [header, ...events.map(eventLine)].join('\n');
  return { json, text };
}

export async function exportLog(now = Date.now()): Promise<LogExport> {
  return formatLog(await readLog(now), now);
}
