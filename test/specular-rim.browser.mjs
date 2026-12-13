import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { transform } from 'esbuild';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { checkAffineRimPixels } from './affine-rim-pixels.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixturePath = '/test/fixtures/specular-rim-browser.html';
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    const path = resolve(root, `.${pathname}`);
    if (path !== root && !path.startsWith(`${root}${sep}`)) throw new Error('Path outside project root');
    if (extname(path) === '.ts') {
      const transformed = await transform(await readFile(path, 'utf8'), {
        loader: 'ts',
        format: 'esm',
        sourcefile: pathname,
      });
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
      response.end(transformed.code);
      return;
    }
    const body = await readFile(path);
    response.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end('not found');
  }
});

function roundedRectDistance(x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const px = x - width / 2;
  const py = y - height / 2;
  const qx = Math.abs(px) - (width / 2 - r);
  const qy = Math.abs(py) - (height / 2 - r);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(ox, oy) - r;
}

function pixel(image, x, y) {
  const px = Math.max(0, Math.min(image.width - 1, Math.floor(x)));
  const py = Math.max(0, Math.min(image.height - 1, Math.floor(y)));
  const channels = image.data.length / (image.width * image.height);
  const offset = (py * image.width + px) * channels;
  return [image.data[offset], image.data[offset + 1], image.data[offset + 2]];
}

function maximumRed(image, x, y, radius) {
  let maximum = 0;
  const left = Math.max(0, Math.floor(x - radius));
  const right = Math.min(image.width - 1, Math.ceil(x + radius));
  const top = Math.max(0, Math.floor(y - radius));
  const bottom = Math.min(image.height - 1, Math.ceil(y + radius));
  for (let py = top; py <= bottom; py += 1) {
    for (let px = left; px <= right; px += 1) maximum = Math.max(maximum, pixel(image, px, py)[0]);
  }
  return maximum;
}

function calibratedAlpha(actual, calibration, actualX, actualY, calibrationX, calibrationY) {
  const actualRed = pixel(actual, Math.floor(actualX), Math.floor(actualY))[0];
  const maskCoverage = pixel(calibration, Math.floor(calibrationX), Math.floor(calibrationY))[0];
  assert.ok(maskCoverage > 0, 'the calibration mask exposes the corresponding peak pixel');
  return actualRed / maskCoverage;
}

function calibratedAlphaNear(actual, calibration, x, y, radius) {
  let best = { x: 0, y: 0, coverage: 0 };
  const left = Math.max(0, Math.floor(x - radius));
  const right = Math.min(calibration.width - 1, Math.ceil(x + radius));
  const top = Math.max(0, Math.floor(y - radius));
  const bottom = Math.min(calibration.height - 1, Math.ceil(y + radius));
  for (let py = top; py <= bottom; py += 1) {
    for (let px = left; px <= right; px += 1) {
      const coverage = pixel(calibration, px, py)[0];
      if (coverage > best.coverage) best = { x: px, y: py, coverage };
    }
  }
  assert.ok(best.coverage > 0, 'a nearby point has measurable calibration coverage');
  return pixel(actual, best.x, best.y)[0] / best.coverage;
}

async function capture(page, selector) {
  return PNG.sync.read(await page.locator(selector).screenshot());
}

function cssAlphaOver(background, output) {
  const span = 255 - background;
  return span === 0 ? 0 : (output - background) / span;
}

function assertNear(actual, expected, tolerance, label) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected.toFixed(3)} ± ${tolerance}, got ${actual.toFixed(3)}`);
}

async function canvasInfo(page, selector) {
  return page.locator(selector).evaluate(element => {
    const canvas = element.querySelector(':scope > canvas.qf-specular-rim');
    if (!canvas) return null;
    return { width: canvas.width, height: canvas.height, dataUrl: canvas.toDataURL('image/png') };
  });
}

function pngSummary(info) {
  if (!info?.dataUrl) return 'no canvas';
  const encoded = info.dataUrl.match(/base64,(.+)$/)?.[1] || '';
  const bytes = Buffer.from(encoded, 'base64');
  return `${info.width}x${info.height}/${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}`;
}

async function verifySearchBar(browser) {
  const baseCss = await readFile(resolve(root, 'src/styles.css'), 'utf8');
  const searchCss = await readFile(resolve(root, 'src/search-bar.css'), 'utf8');
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>${baseCss}\n${searchCss}</style></head>
    <body><header class="bar">
      <div class="brand glass rim"><div class="mark">ت</div><b>تَرتيل</b></div>
      <div class="tabs glass rim"><button>المكتبة</button><button>المفضلة</button></div>
      <div class="tools">
        <button class="circle glass btn rim search-toggle" type="button" aria-label="فتح البحث" aria-expanded="false"><svg class="i"></svg></button>
        <label id="library-search" class="search glass rim" aria-hidden="true"><svg class="i"></svg><input aria-label="بحث" tabindex="-1"><button class="search-close" type="button" aria-label="إغلاق البحث" tabindex="-1"><svg class="i"></svg></button></label>
        <button class="circle glass btn rim folder">مجلد</button><button class="circle glass btn rim settings">إعدادات</button>
      </div>
    </header><main style="min-height:1800px"></main>
    <script>
      const bar = document.querySelector('.bar');
      const toggle = document.querySelector('.search-toggle');
      const search = document.querySelector('#library-search');
      const input = search.querySelector('input');
      const close = search.querySelector('.search-close');
      const setOpen = open => {
        bar.classList.toggle('search-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        search.setAttribute('aria-hidden', String(!open));
        input.tabIndex = close.tabIndex = open ? 0 : -1;
        requestAnimationFrame(() => (open ? input : toggle).focus());
      };
      toggle.addEventListener('click', () => setOpen(true));
      close.addEventListener('click', () => setOpen(false));
      bar.addEventListener('keydown', event => {
        if (event.key === 'Escape' && bar.classList.contains('search-open')) {
          event.preventDefault();
          setOpen(false);
        }
      });
    </script></body></html>`;
  const context = await browser.newContext({ viewport: { width: 1100, height: 800 } });
  const page = await context.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  const closed = await page.locator('#library-search').evaluate(element => ({
    width: element.getBoundingClientRect().width,
    visibility: getComputedStyle(element).visibility,
    toggleVisibility: getComputedStyle(document.querySelector('.search-toggle')).visibility,
  }));
  assert.equal(closed.width, 0, 'collapsed search does not reserve toolbar width');
  assert.equal(closed.visibility, 'hidden');
  assert.equal(closed.toggleVisibility, 'visible');

  await page.locator('.search-toggle').click();
  await page.waitForTimeout(520);
  const expanded = await page.evaluate(() => {
    const search = document.querySelector('#library-search');
    const tools = document.querySelector('.tools');
    return {
      searchWidth: search.getBoundingClientRect().width,
      toolsWidth: tools.getBoundingClientRect().width,
      visibility: getComputedStyle(search).visibility,
      brandVisibility: getComputedStyle(document.querySelector('.brand')).visibility,
      tabsVisibility: getComputedStyle(document.querySelector('.tabs')).visibility,
      folderVisibility: getComputedStyle(document.querySelector('.folder')).visibility,
      inputFocused: document.activeElement === search.querySelector('input'),
      closeTabIndex: search.querySelector('.search-close').tabIndex,
    };
  });
  assert.equal(expanded.visibility, 'visible');
  assert.ok(expanded.searchWidth >= expanded.toolsWidth - 2, `search expands across the toolbar: ${expanded.searchWidth}/${expanded.toolsWidth}`);
  assert.equal(expanded.brandVisibility, 'hidden');
  assert.equal(expanded.tabsVisibility, 'hidden');
  assert.equal(expanded.folderVisibility, 'hidden');
  assert.equal(expanded.inputFocused, true, 'opening focuses the search field');
  assert.equal(expanded.closeTabIndex, 0, 'the close control becomes keyboard accessible');

  await page.locator('.search-close').click();
  await page.waitForTimeout(520);
  const closedAgain = await page.evaluate(() => ({
    width: document.querySelector('#library-search').getBoundingClientRect().width,
    visibility: getComputedStyle(document.querySelector('#library-search')).visibility,
    brandVisibility: getComputedStyle(document.querySelector('.brand')).visibility,
    toggleFocused: document.activeElement === document.querySelector('.search-toggle'),
  }));
  assert.equal(closedAgain.width, 0);
  assert.equal(closedAgain.visibility, 'hidden');
  assert.equal(closedAgain.brandVisibility, 'visible');
  assert.equal(closedAgain.toggleFocused, true, 'closing returns keyboard focus to the search icon');

  await page.locator('.search-toggle').click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(520);
  assert.equal(await page.locator('.bar').getAttribute('class'), 'bar', 'Escape closes the expanded search');

  await page.evaluate(() => window.scrollTo(0, 500));
  await page.waitForFunction(() => window.scrollY >= 400);
  const scrolling = await page.evaluate(() => ({
    scrollY: window.scrollY,
    scrollbarWidth: getComputedStyle(document.documentElement).scrollbarWidth,
    webkitScrollbarDisplay: getComputedStyle(document.documentElement, '::-webkit-scrollbar').display,
  }));
  assert.ok(scrolling.scrollY >= 400, 'the page continues to scroll when the scrollbar is hidden');
  assert.equal(scrolling.scrollbarWidth, 'none');
  assert.equal(scrolling.webkitScrollbarDisplay, 'none');

  await page.setViewportSize({ width: 780, height: 800 });
  await page.locator('.search-toggle').click();
  await page.waitForTimeout(520);
  assert.equal(await page.locator('#library-search').evaluate(element => getComputedStyle(element).display), 'flex',
    'the expanded search remains available at the compact toolbar breakpoint');
  await context.close();
  console.log('PASS browser search: smooth full-width expand/collapse, focus and Escape handling, hidden scrollbar with working scroll, and compact viewport.');
}

async function verifyProgressiveBlur(browser) {
  const css = await readFile(resolve(root, 'src/styles.css'), 'utf8');
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>${css}</style></head>
    <body style="margin:0;min-height:2000px;background:#0A0B0D">
      <div class="progressive-blur progressive-blur-top" aria-hidden="true"><i></i><i></i></div>
      <header class="bar"><div class="brand glass rim"><div class="mark">ت</div><b>تَرتيل</b></div></header>
    </body></html>`;
  const context = await browser.newContext({ viewport: { width: 1100, height: 800 } });
  const page = await context.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  const metrics = await page.evaluate(() => {
    const blur = document.querySelector('.progressive-blur');
    const bar = document.querySelector('.bar');
    const passes = [...blur.querySelectorAll('i')];
    const blurStyle = getComputedStyle(blur);
    const barStyle = getComputedStyle(bar);
    const passStyles = passes.map(p => ({
      display: getComputedStyle(p).display,
      backdropFilter: getComputedStyle(p).backdropFilter,
      maskImage: getComputedStyle(p).maskImage,
      height: p.getBoundingClientRect().height,
    }));
    return {
      position: blurStyle.position,
      top: blurStyle.top,
      zIndex: Number(blurStyle.zIndex),
      barZIndex: Number(barStyle.zIndex),
      pointerEvents: blurStyle.pointerEvents,
      height: blur.getBoundingClientRect().height,
      passCount: passes.length,
      passStyles,
    };
  });
  assert.equal(metrics.position, 'fixed');
  assert.equal(metrics.top, '0px');
  assert.equal(metrics.zIndex, 18);
  assert.ok(metrics.barZIndex > metrics.zIndex, 'topbar sits above progressive blur');
  assert.equal(metrics.pointerEvents, 'none');
  assertNear(metrics.height, 104, 1, 'progressive blur height calc(16px + 88px)');
  assert.equal(metrics.passCount, 2);
  assert.match(metrics.passStyles[0].backdropFilter, /blur\(6px\)/);
  assert.match(metrics.passStyles[1].backdropFilter, /blur\(22px\)/);
  assert.match(metrics.passStyles[0].maskImage, /linear-gradient/);
  assert.match(metrics.passStyles[1].maskImage, /linear-gradient/);
  assertNear(metrics.passStyles[1].height / metrics.height, 0.7, 0.02, 'second pass covers top 70%');

  const session = await context.newCDPSession(page);
  await session.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
  });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.progressive-blur i')).display === 'none');
  const reduced = await page.evaluate(() => ({
    backgroundImage: getComputedStyle(document.querySelector('.progressive-blur')).backgroundImage,
    passDisplays: [...document.querySelectorAll('.progressive-blur i')].map(p => getComputedStyle(p).display),
  }));
  assert.match(reduced.backgroundImage, /linear-gradient/);
  assert.deepEqual(reduced.passDisplays, ['none', 'none']);
  await session.detach();
  await context.close();
  console.log('PASS browser ProgressiveBlur: fixed non-interactive z-index 18, two masked 6px/22px passes, and reduced-transparency fallback.');
}

async function verifyIslandAppearance(browser) {
  const source = await readFile(resolve(root, 'island.html'), 'utf8');
  const staticHtml = source.replace(/<script type="module">[\s\S]*?<\/script>/, '');
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const page = await context.newPage();
  await page.setContent(staticHtml, { waitUntil: 'load' });
  await page.locator('#isl').evaluate(element => {
    element.dataset.state = 'tools';
    element.style.width = '480px';
    element.style.height = '430px';
    element.style.borderRadius = '28px';
  });
  await page.waitForFunction(() => {
    const blur = getComputedStyle(document.querySelector('.g-blur')).backdropFilter;
    const radius = Number(blur.match(/blur\(([\d.]+)px\)/)?.[1] ?? NaN);
    return Number.isFinite(radius) && Math.abs(radius - 6) < 0.05;
  });
  const measure = () => page.evaluate(() => {
    const selectors = ['#isl', '.island-surface', '.layer.tools', '#tb', '#tback', '#chSpeed button', '#chSleep button'];
    const geometry = selectors.map(selector => {
      const element = document.querySelector(selector);
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return [selector, rect.x, rect.y, rect.width, rect.height, style.transform, style.borderRadius];
    });
    return {
      background: getComputedStyle(document.querySelector('.island-surface')).backgroundColor,
      glassDisplay: getComputedStyle(document.querySelector('.island-surface > .glass')).display,
      blur: getComputedStyle(document.querySelector('.g-blur')).backdropFilter,
      geometry,
      toolsButtonHasRim: document.querySelector('#tb').classList.contains('rim'),
      toolsRimCount: document.querySelectorAll('.tools .rim').length,
      glassLayers: [...document.querySelector('.glass').children].map(element => element.className),
    };
  });
  const glass = await measure();
  assert.equal(glass.background, 'rgba(0, 0, 0, 0)', 'glass mode preserves the original transparent surface');
  assert.notEqual(glass.glassDisplay, 'none', 'glass mode keeps the original layer visible');
  const blurRadius = Number(glass.blur.match(/blur\(([\d.]+)px\)/)?.[1] ?? NaN);
  assert.ok(Number.isFinite(blurRadius) && Math.abs(blurRadius - 6) < 0.05, `the original 6px glass blur remains active in expanded mode: ${glass.blur}`);
  assert.deepEqual(glass.glassLayers, ['g-blur', 'g-tint', 'g-black'], 'the original layered glass stack is intact');
  assert.equal(glass.toolsButtonHasRim, false, 'the tools button has no specular rim');
  assert.equal(glass.toolsRimCount, 0, 'no internal tools control has a specular rim');

  await page.locator('html').evaluate(element => { element.dataset.islandAppearance = 'black'; });
  const black = await measure();
  assert.equal(black.background, 'rgb(0, 0, 0)', 'black mode uses a solid black surface');
  assert.equal(black.glassDisplay, 'none', 'black mode hides the glass layer rather than restyling it');
  const blackBlurRadius = Number(black.blur.match(/blur\(([\d.]+)px\)/)?.[1] ?? NaN);
  assert.ok(Number.isFinite(blackBlurRadius) && Math.abs(blackBlurRadius - 6) < 0.05, `hidden glass layer retains the original 6px CSS rule: ${black.blur}`);
  assert.deepEqual(black.geometry, glass.geometry, 'switching material preserves island, tools, and control geometry');
  assert.deepEqual(black.glassLayers, glass.glassLayers, 'the hidden layer remains the same original stack');
  await context.close();
  console.log('PASS browser Dynamic appearance: original CSS glass remains intact; black mode changes material only; tool rims are absent.');
}

async function run() {
  await new Promise((resolveListen, reject) => server.listen(0, '127.0.0.1', error => error ? reject(error) : resolveListen()));
  const address = server.address();
  const executablePath = process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    await verifySearchBar(browser);
    await verifyIslandAppearance(browser);
    await verifyProgressiveBlur(browser);
    for (const dpr of [1, 2, 3]) {
      const context = await browser.newContext({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: dpr });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`http://127.0.0.1:${address.port}${fixturePath}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.rimTestReady === true);
      await page.waitForTimeout(60);
      assert.deepEqual(errors, [], `Chromium page errors at DPR ${dpr}×`);

      const mounting = await page.evaluate(() => ({
        blackDataset: document.getElementById('blackProbe').getAttribute('data-qf-rim'),
        blackCanvas: Boolean(document.querySelector('#blackProbe > canvas.qf-specular-rim')),
        nestedDataset: document.getElementById('nestedProbe').getAttribute('data-qf-rim'),
        nestedCanvas: Boolean(document.querySelector('#nestedProbe > canvas.qf-specular-rim')),
        glassDataset: document.getElementById('glassTest').getAttribute('data-qf-rim'),
        glassCanvas: Boolean(document.querySelector('#glassTest > canvas.qf-specular-rim')),
      }));
      assert.equal(mounting.blackDataset, 'single');
      assert.equal(mounting.blackCanvas, true);
      assert.equal(mounting.nestedDataset, 'nested');
      assert.equal(mounting.nestedCanvas, true);
      assert.equal(mounting.glassDataset, null);
      assert.equal(mounting.glassCanvas, false);

      const black = await capture(page, '#blackHost');
      const light = await capture(page, '#lightHost');
      const scale = dpr;
      const topX = (10 + 175) * scale;
      const topY = (10 + 0.5) * scale;
      const centerX = (10 + 175) * scale;
      const centerY = (10 + 30) * scale;
      const blackRim = pixel(black, topX, topY)[0];
      const blackBase = pixel(black, centerX, centerY)[0];
      const lightRim = pixel(light, topX, topY)[0];
      const lightBase = pixel(light, centerX, centerY)[0];
      const blackAlpha = cssAlphaOver(blackBase, blackRim);
      const lightAlpha = cssAlphaOver(lightBase, lightRim);
      assertNear(blackAlpha, 0.1275, 0.035, `black-background upper-straight I(n) pixel at DPR ${dpr}×`);
      assertNear(lightAlpha, blackAlpha, 0.035, `light-background alpha invariance at DPR ${dpr}×`);
      assert.ok(Math.max(...pixel(black, centerX, centerY)) <= 1, `black interior remains clean at DPR ${dpr}×`);
      assertNear(lightBase, 192, 2, `light-background interior at DPR ${dpr}×`);

      let lineRows = 0;
      for (let row = 0; row < 2 * dpr; row += 1) {
        if (pixel(black, centerX, (10 + (row + 0.5) / dpr) * scale)[0] > 8) lineRows += 1;
      }
      assert.equal(lineRows, dpr, `one CSS-pixel straight stroke spans exactly ${dpr} device pixels at DPR ${dpr}×`);

      const pill = await capture(page, '#blackHost');
      const calibrationPill = await capture(page, '#calPillHost');
      const peakAt = (x, y) => calibratedAlpha(pill, calibrationPill,
        (10 + x) * scale, (10 + y) * scale, (10 + x) * scale, (10 + y) * scale);
      const offset = 30 * (1 - 1 / Math.sqrt(2)) + 0.5 / Math.sqrt(2);
      const upperPeak = peakAt(offset, offset);
      const lowerPeak = peakAt(350 - offset, 60 - offset);
      const upperRight = calibratedAlphaNear(pill, calibrationPill, (10 + 350 - offset) * scale, (10 + offset) * scale, 0.75 * scale);
      const bottomLeft = calibratedAlphaNear(pill, calibrationPill, (10 + offset) * scale, (10 + 60 - offset) * scale, 0.75 * scale);
      assertNear(upperPeak, 0.60, 0.08, `upper-left rounded-corner peak at DPR ${dpr}×`);
      assertNear(lowerPeak, 0.34, 0.08, `lower-right rounded-corner peak at DPR ${dpr}×`);
      assertNear(upperRight, 0.06, 0.035, `upper-right minimum I(n) at DPR ${dpr}×`);
      assertNear(bottomLeft, 0.06, 0.035, `lower-left minimum I(n) at DPR ${dpr}×`);
      const upperStraightMidpoint = calibratedAlphaNear(
        pill, calibrationPill, centerX, (10 + 0.5) * scale, 0.75 * scale);
      const lowerStraightMidpoint = calibratedAlphaNear(
        pill, calibrationPill, centerX, (10 + 59.5) * scale, 0.75 * scale);
      assertNear(upperStraightMidpoint, 0.1275, 0.035, `I(n) at upper straight midpoint at DPR ${dpr}×`);
      assertNear(lowerStraightMidpoint, 0.095, 0.035, `I(n) at lower straight midpoint at DPR ${dpr}×`);

      const circle44 = await capture(page, '#circle44');
      const circle36 = await capture(page, '#circle36');
      const smallOffset44 = 22 * (1 - 1 / Math.sqrt(2)) + 0.5 / Math.sqrt(2);
      const smallOffset36 = 18 * (1 - 1 / Math.sqrt(2)) + 0.5 / Math.sqrt(2);
      const calCircle44 = await capture(page, '#calCircle44Host');
      const calCircle36 = await capture(page, '#calCircle36Host');
      const circle44Peak = calibratedAlpha(circle44, calCircle44, smallOffset44 * scale, smallOffset44 * scale,
        (10 + smallOffset44) * scale, (10 + smallOffset44) * scale);
      const circle36Peak = calibratedAlpha(circle36, calCircle36, smallOffset36 * scale, smallOffset36 * scale,
        (10 + smallOffset36) * scale, (10 + smallOffset36) * scale);
      assertNear(circle44Peak, 0.60, 0.10, `44×44 corner peak at DPR ${dpr}×`);
      assertNear(circle36Peak, 0.60, 0.10, `36×36 corner peak at DPR ${dpr}×`);
      assertNear(circle44Peak, circle36Peak, 0.10, `small-control peak consistency at DPR ${dpr}×`);

      await page.evaluate(() => window.setRedRim());
      const red = await capture(page, '#redHost');
      const redEdge = pixel(red, topX, topY);
      const redCenter = pixel(red, centerX, centerY);
      const redInner = pixel(red, centerX, (10 + 2.5) * scale);
      assert.ok(redEdge[0] - redEdge[1] > 8, `the rendered 1px edge uses the temporary red at DPR ${dpr}×`);
      assert.ok(Math.max(...redCenter.map((v, i) => Math.abs(v - [192, 192, 192][i]))) <= 2,
        `red does not leak into the element interior at DPR ${dpr}×`);
      assert.ok(Math.max(...redInner.map((v, i) => Math.abs(v - [192, 192, 192][i]))) <= 2,
        `red does not leak past the 1px rim at DPR ${dpr}×`);
      const channels = red.data.length / (red.width * red.height);
      let redLeaksOutsideRim = 0;
      const redLeakSamples = [];
      const aaHalfPixel = 0.5 / scale;
      for (let py = 0; py < red.height; py += 1) {
        const y = (py + 0.5) / scale - 10;
        for (let px = 0; px < red.width; px += 1) {
          const offset = (py * red.width + px) * channels;
          if (red.data[offset] - red.data[offset + 1] <= 4) continue;
          const x = (px + 0.5) / scale - 10;
          const distance = roundedRectDistance(x, y, 350, 60, 30);
          if (distance < -1 - aaHalfPixel || distance > aaHalfPixel) {
            redLeaksOutsideRim += 1;
            if (redLeakSamples.length < 8) redLeakSamples.push({ x, y, distance, rgb: [...red.data.slice(offset, offset + 3)] });
          }
        }
      }
      assert.equal(redLeaksOutsideRim, 0,
        `temporary red remains within the 1 CSS-pixel SDF stroke and its half-device-pixel AA at DPR ${dpr}×; ${redLeaksOutsideRim} outside pixels ${JSON.stringify(redLeakSamples)}`);
      console.log(`MEASURED pixels DPR ${dpr}× ${JSON.stringify({ peaks: [upperPeak, lowerPeak, upperRight, bottomLeft], midpoints: [upperStraightMidpoint, lowerStraightMidpoint], smallPeaks: [circle44Peak, circle36Peak], strokePx: lineRows / dpr, redOutsidePixels: redLeaksOutsideRim })}`);

      const nested = await capture(page, '#nestedHost');
      const nestedAlpha = cssAlphaOver(pixel(nested, centerX, centerY)[0], pixel(nested, topX, topY)[0]);
      assertNear(nestedAlpha, blackAlpha * 0.85, 0.015, `nested glass scales the actual rim pixels by 0.85 at DPR ${dpr}×`);
      await checkAffineRimPixels(page, dpr);

      const movingBeforeInfo = await canvasInfo(page, '#moveProbe');
      const backgroundSample = async () => {
        const image = await capture(page, '#motionHost');
        const edge = pixel(image, topX, topY)[0];
        const base = pixel(image, centerX, centerY)[0];
        return { alpha: cssAlphaOver(base, edge), base };
      };
      const movingBefore = await backgroundSample();
      await page.evaluate(() => window.animateBackdrop());
      await page.waitForTimeout(200);
      const movingDuring = await backgroundSample();
      const movingDuringInfo = await canvasInfo(page, '#moveProbe');
      await page.waitForTimeout(250);
      const movingAfter = await backgroundSample();
      const movingAfterInfo = await canvasInfo(page, '#moveProbe');
      for (const [name, sample] of [['before', movingBefore], ['during', movingDuring], ['after', movingAfter]]) {
        assertNear(sample.alpha, 0.1275, 0.035, `${name} animated-background rim alpha at DPR ${dpr}×`);
      }
      assert.ok(movingAfter.base > movingBefore.base + 25, `the moving background visibly changed at DPR ${dpr}×`);
      assert.equal(movingDuringInfo.dataUrl, movingBeforeInfo.dataUrl, `background motion does not regenerate or shift the rim at DPR ${dpr}×`);
      assert.equal(movingAfterInfo.dataUrl, movingBeforeInfo.dataUrl, `the final moving background retains the same rim field at DPR ${dpr}×`);

      const rtlInfo = await canvasInfo(page, '#rtlProbe');
      const ltrInfo = await canvasInfo(page, '#blackProbe');
      assert.equal(rtlInfo.dataUrl, ltrInfo.dataUrl, `RTL must not mirror the screen-fixed light at DPR ${dpr}×`);

      const rotated = await capture(page, '#rotProbe');
      const rotatedOff = 30 * (1 - 1 / Math.sqrt(2)) + 0.5 / Math.sqrt(2);
      const rotatedUpperLeft = maximumRed(rotated, rotatedOff * scale, rotatedOff * scale, 1.5 * scale) / 255;
      const rotatedUpperRight = maximumRed(rotated, (60 - rotatedOff) * scale, rotatedOff * scale, 1.5 * scale) / 255;
      assert.ok(rotatedUpperLeft > 0.34, `screen upper-left highlight follows the rotated shape at DPR ${dpr}×`);
      assert.ok(rotatedUpperRight < 0.18, `screen upper-right is not illuminated by a rotating light at DPR ${dpr}×`);

      const beforeMove = await canvasInfo(page, '#moveProbe');
      await page.mouse.move((20 + 10 + 175), (220 + 10 + 30));
      await page.mouse.down();
      await page.evaluate(() => {
        const element = document.getElementById('moveProbe');
        window.rimMotionEvents = [];
        for (const type of ['transitionrun', 'transitionend', 'transitioncancel']) {
          document.getElementById('app').addEventListener(type, event => {
            if (event.target === element) window.rimMotionEvents.push(`${type}:${event.propertyName}`);
          }, true);
        }
        element.style.width = '250px';
        element.style.height = '80px';
        element.style.borderRadius = '40px';
        element.style.scale = '0.965';
      });
      await page.waitForTimeout(115);
      const duringState = await page.locator('#moveProbe').evaluate(element => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        const canvas = element.querySelector(':scope > canvas.qf-specular-rim');
        return { width: rect.width, cssWidth: Number.parseFloat(style.width), active: element.matches(':active'),
          transform: style.transform, dataUrl: canvas.toDataURL('image/png'), cw: canvas.width, ch: canvas.height };
      });
      assert.ok(duringState.cssWidth < 349 && duringState.cssWidth > 250 && duringState.active && duringState.transform !== 'none',
        `geometry is sampled during a real active press/resize at DPR ${dpr}×; CSS width ${duringState.cssWidth.toFixed(2)}, visual width ${duringState.width.toFixed(2)}, active ${duringState.active}`);
      assert.notEqual(duringState.dataUrl, beforeMove.dataUrl, `the rim canvas is regenerated during geometry motion at DPR ${dpr}×`);
      await page.mouse.up();
      await page.waitForTimeout(280);
      const finalState = await page.locator('#moveProbe').evaluate(element => {
        const rect = element.getBoundingClientRect();
        const canvas = element.querySelector(':scope > canvas.qf-specular-rim');
        return { width: rect.width, dataUrl: canvas.toDataURL('image/png'), cw: canvas.width, ch: canvas.height };
      });
      const motionEvents = await page.evaluate(() => window.rimMotionEvents);
      assert.ok(finalState.dataUrl !== duringState.dataUrl,
        `the rim canvas follows final geometry at DPR ${dpr}×; width ${duringState.width.toFixed(2)} → ${finalState.width.toFixed(2)} CSS px; PNG ${pngSummary(beforeMove)} → ${pngSummary({ width: duringState.cw, height: duringState.ch, dataUrl: duringState.dataUrl })} → ${pngSummary({ width: finalState.cw, height: finalState.ch, dataUrl: finalState.dataUrl })}; events ${motionEvents.join(',')}`);

      const beforeScroll = await canvasInfo(page, '#scrollProbe');
      await page.evaluate(() => window.scrollTo(0, 800));
      await page.waitForTimeout(80);
      const afterScroll = await canvasInfo(page, '#scrollProbe');
      assert.equal(afterScroll.dataUrl, beforeScroll.dataUrl, `scroll preserves the local rim and pixel-stable canvas at DPR ${dpr}×`);
      const scrollShot = await capture(page, '#scrollHost');
      const scrollTop = pixel(scrollShot, (10 + 175) * scale, (10 + 0.5) * scale)[0] / 255;
      assertNear(scrollTop, 0.1275, 0.035, `scrolled edge I(n) pixel at DPR ${dpr}×`);

      if (dpr === 1) {
        const session = await context.newCDPSession(page);
        let reducedMediaSupported = true;
        try {
          await session.send('Emulation.setEmulatedMedia', {
            features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
          });
        } catch {
          reducedMediaSupported = false;
        }
        if (!reducedMediaSupported) {
          throw new Error('Chromium could not emulate prefers-reduced-transparency; the browser pixel gate cannot verify the required OS preference path.');
        }
        await page.waitForFunction(() => matchMedia('(prefers-reduced-transparency: reduce)').matches);
        await page.waitForFunction(() => getComputedStyle(document.querySelector('#blackProbe > .qf-specular-rim')).opacity === '0.5');
        const reduced = await page.evaluate(() => ({
          alpha: getComputedStyle(document.getElementById('glassTest')).backgroundColor,
          blur: getComputedStyle(document.getElementById('glassTest')).backdropFilter,
          rimOpacity: getComputedStyle(document.querySelector('#blackProbe > .qf-specular-rim')).opacity,
        }));
        const opaqueColor = reduced.alpha.match(/[0-9.]+/g) || [];
        assert.deepEqual(opaqueColor.slice(0, 3).map(Number), [30, 32, 37], 'reduced-transparency glass fill uses the specified opaque RGB');
        assert.ok(opaqueColor.length === 3 || Number(opaqueColor[3]) === 1, 'reduced-transparency glass fill has alpha 1');
        assert.equal(reduced.blur, 'none', 'reduced-transparency removes backdrop blur');
        assert.equal(reduced.rimOpacity, '0.5', 'reduced-transparency keeps the rim at half intensity');
        const normalAlpha = cssAlphaOver(blackBase, blackRim);
        const halfScreenshot = await capture(page, '#blackHost');
        const halfRim = pixel(halfScreenshot, topX, topY)[0];
        assertNear(cssAlphaOver(blackBase, halfRim), normalAlpha * 0.5, 0.03, 'reduced-transparency screenshot renders half-strength rim');
        console.log('PASS browser reduced-transparency: opaque fill, no blur, and half-intensity rim verified in Chromium pixels.');
        await session.detach();
      }

      await context.close();
    }
  } finally {
    await browser.close();
    await new Promise(resolveClose => server.close(resolveClose));
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
