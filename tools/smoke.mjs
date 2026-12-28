import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isAllowedPreviewFile } from './preview.mjs';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

async function checkRemoteUrl(baseUrl) {
  const expected = readFileSync(new URL('../version.js', import.meta.url), 'utf8').match(/RELEASE\s*=\s*'([^']+)'/)?.[1] || '';
  const target = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  const [home, ver, offline] = await Promise.all([
    fetch(target),
    fetch(target + 'version.js'),
    fetch(target + 'offline.html')
  ]);
  const issues = [];
  if (!home.ok) issues.push(`index HTTP ${home.status}`);
  if (!ver.ok) issues.push(`version.js HTTP ${ver.status}`);
  if (!offline.ok) issues.push(`offline.html HTTP ${offline.status}`);
  const verText = ver.ok ? await ver.text() : '';
  if (expected && !verText.includes(expected)) issues.push(`version mismatch: expected ${expected}`);
  if (issues.length) {
    console.error('FAIL pages-smoke:', issues.join('; '));
    process.exit(1);
  }
  console.log(`PASS pages-smoke: ${target} (${expected || 'ok'}, index/version/offline 200)`);
}

async function runBrowserSmoke() {
  let playwright;
  try {
    playwright = await import('playwright');
  } catch {
    console.error('FAIL smoke: playwright not installed. Run inside GitHub Actions or install playwright.');
    process.exit(1);
  }

  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (isAllowedPreviewFile(file)) {
      try {
        const data = await readFile(new URL('../' + file, import.meta.url));
        res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain; charset=utf-8' });
        res.end(data);
        return;
      } catch { /* fallthrough 404 */ }
    }
    res.writeHead(404).end();
  });

  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/`;
  const offlineUrl = pathToFileURL(resolve(new URL('../offline.html', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))).href;
  const browser = await playwright.chromium.launch();
  const failures = [];
  const viewports = [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 390, height: 844 }
  ];

  try {
    for (const vp of viewports) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      page.on('console', msg => { if (msg.type() === 'error') failures.push(`[${vp.name}] console.error: ${msg.text()}`); });
      page.on('pageerror', err => failures.push(`[${vp.name}] pageerror: ${err.message}`));
      page.on('response', res => { if (res.status() >= 400) failures.push(`[${vp.name}] HTTP ${res.status()}: ${res.url()}`); });
      await page.goto(url, { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (overflow) failures.push(`[${vp.name}] horizontal overflow detected`);
      const hasBoard = await page.locator('#boardSvg rect').count();
      if (hasBoard < 81) failures.push(`[${vp.name}] boardSvg did not render 81 tiles`);
      const shareVisible = await page.locator('#quickShareBtn').isVisible();
      if (!shareVisible) failures.push(`[${vp.name}] #quickShareBtn not visible`);
      await page.locator('#quickShareBtn').click();
      const qrCount = await page.locator('#shareQrBox svg').count();
      if (qrCount < 1) failures.push(`[${vp.name}] share QR svg missing`);
      await page.keyboard.press('Escape');
      await page.close();
    }

    const offPage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    offPage.on('console', msg => { if (msg.type() === 'error') failures.push(`[offline] console.error: ${msg.text()}`); });
    offPage.on('pageerror', err => failures.push(`[offline] pageerror: ${err.message}`));
    await offPage.goto(offlineUrl, { waitUntil: 'load' });
    const offTiles = await offPage.locator('#boardSvg rect').count();
    if (offTiles < 81) failures.push('[offline] boardSvg missing tiles');
    await offPage.close();
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length) {
    console.error(`FAIL smoke (${failures.length} issues):\n` + failures.join('\n'));
    process.exit(1);
  }
  console.log('PASS smoke: desktop(1280x800) + mobile(390x844) + offline file://, 0 errors, 0 overflow, QR rendered');
}

const urlFlag = process.argv.indexOf('--url');
if (urlFlag !== -1 && process.argv[urlFlag + 1]) {
  await checkRemoteUrl(process.argv[urlFlag + 1]);
} else {
  await runBrowserSmoke();
}
