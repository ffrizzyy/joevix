import { describe, expect, it } from 'vitest';
import { z } from '../../src/core/zod';

describe('zod configuration', () => {
  it('runs jitless so the eval probe never fires under Trusted Types', () => {
    expect(z.config().jitless).toBe(true);
  });

  it('still parses schemas in jitless mode', () => {
    const schema = z.object({ name: z.string() });
    expect(schema.parse({ name: 'ok' })).toEqual({ name: 'ok' });
  });
});
