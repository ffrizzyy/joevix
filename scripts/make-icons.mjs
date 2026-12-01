import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

const variants = [
  { size: 16, source: 'joevix-icon-small.svg' },
  { size: 32, source: 'joevix-icon-small.svg' },
  { size: 48, source: 'joevix-icon.svg' },
  { size: 128, source: 'joevix-icon.svg' },
];
const outputDir = resolve('public', 'icon');
mkdirSync(outputDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 128, height: 128 } });

for (const { size, source } of variants) {
  const svg = readFileSync(resolve('scripts', 'brand', source), 'utf8');
  await page.setViewportSize({ width: size, height: size });
  // Crisp edges keep each packaged icon under ~1.4 KB; NFR-01 has no room for
  // anti-aliased PNGs at this size.
  await page.setContent(
    `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px;shape-rendering:crispEdges}</style>${svg}`,
  );
  const png = await page.screenshot({
    omitBackground: true,
    clip: { x: 0, y: 0, width: size, height: size },
  });
  writeFileSync(resolve(outputDir, `${size}.png`), png);
  console.log(`public/icon/${size}.png`);
}

await browser.close();
