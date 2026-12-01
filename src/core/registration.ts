export const SCRIPT_ID_PREFIX = 'joevix-';

function hash64(value: string): string {
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= BigInt(value.charCodeAt(index));
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, '0');
}

/**
 * One registration per origin. The origin hash keeps http/https and
 * www/non-www apart even though they share one site config (ADR-5).
 */
export function contentScriptId(siteId: string, originPattern: string): string {
  const label =
    siteId
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 39) || 'site';
  return `${SCRIPT_ID_PREFIX}${label}-${hash64(originPattern)}`;
}
