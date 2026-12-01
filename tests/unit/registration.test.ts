import { describe, expect, it } from 'vitest';
import { contentScriptId, SCRIPT_ID_PREFIX } from '../../src/core/registration';

describe('contentScriptId', () => {
  it('keeps previously colliding origins distinct', () => {
    const ids = [
      contentScriptId('a-b.com', 'https://a-b.com/*'),
      contentScriptId('a.b.com', 'https://a.b.com/*'),
      contentScriptId('example.com', 'http://example.com/*'),
      contentScriptId('example.com', 'https://example.com/*'),
      contentScriptId('example.com', 'https://www.example.com/*'),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('is deterministic and fits the browser id limit', () => {
    const first = contentScriptId(
      'a.very.long.subdomain.example.com',
      'https://a.very.long.subdomain.example.com/*',
    );
    const second = contentScriptId(
      'a.very.long.subdomain.example.com',
      'https://a.very.long.subdomain.example.com/*',
    );
    expect(first).toBe(second);
    expect(first.startsWith(SCRIPT_ID_PREFIX)).toBe(true);
    expect(first.length).toBeLessThanOrEqual(64);
    expect(first).toMatch(/^[a-z0-9-]+$/);
  });
});
