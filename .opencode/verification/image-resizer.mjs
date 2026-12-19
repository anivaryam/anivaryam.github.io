import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';

// Use a locally installed Playwright, or an explicitly supplied tool installation.
// No browser/test dependency is added to the application.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PROC_COMPOSE_URL_WEB_HTTP;
assert(base, 'Run this check with the image-resizer proc-compose configuration.');
const artifacts = process.env.PROC_COMPOSE_ARTIFACT_DIR;
assert(artifacts, 'A manager-owned artifact directory is required.');
const filename = 'Café 商品__ photo 01.PNG';
const passes = [];
let gate = 'browser preflight';
let browser;
let mainPage;
const errors = [];
const methods = [];

function passed(name) { passes.push(name); }

async function waitForResult(page) {
  await page.getByRole('region', { name: 'Resized images' }).waitFor();
}

async function resize(page, multiple = false) {
  await page.getByRole('button', { name: multiple ? 'Resize images' : 'Resize image', exact: true }).click();
  await waitForResult(page);
}

async function download(page, button, expectedName, tag) {
  const pending = page.waitForEvent('download');
  await button.click();
  const item = await pending;
  assert.equal(item.suggestedFilename(), expectedName);
  const target = path.join(artifacts, tag);
  await item.saveAs(target);
  assert.equal(await item.failure(), null);
  return fs.readFile(target);
}

async function imageInfo(page, buffer, type) {
  return page.evaluate(async ({ base64, type }) => {
    const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    const center = [...context.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data];
    const corner = [...context.getImageData(0, 0, 1, 1).data];
    bitmap.close();
    return { width: canvas.width, height: canvas.height, center, corner };
  }, { base64: buffer.toString('base64'), type });
}

async function makeImage(page, width, height, kind = 'color') {
  return page.evaluate(async ({ width, height, kind }) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (kind === 'noise') {
      const pixels = context.createImageData(width, height);
      let seed = 42;
      for (let i = 0; i < pixels.data.length; i += 4) {
        for (let channel = 0; channel < 3; channel++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          pixels.data[i + channel] = seed >>> 24;
        }
        pixels.data[i + 3] = 255;
      }
      context.putImageData(pixels, 0, 0);
    } else if (kind !== 'transparent') {
      const vertical = kind === 'vertical';
      context.fillStyle = '#ef4444';
      context.fillRect(0, 0, vertical ? width : width / 2, vertical ? height / 2 : height);
      context.fillStyle = '#2563eb';
      context.fillRect(vertical ? 0 : width / 2, vertical ? height / 2 : 0, vertical ? width : width / 2, vertical ? height / 2 : height);
    }
    const encode = quality => new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    const minimum = await encode(0.1);
    const maximum = await encode(0.85);
    return {
      png: canvas.toDataURL('image/png').split(',')[1],
      budgetKB: Math.ceil((minimum.size + maximum.size) / 2 / 1024),
    };
  }, { width, height, kind });
}

async function upload(page, payloads) {
  await page.getByLabel('Upload images', { exact: true }).setInputFiles(payloads);
  await page.getByRole('list', { name: 'Selected images' }).waitFor();
  await page.waitForFunction(() => !document.querySelector('input[aria-label="Upload images"]').disabled);
}

async function assertComparison(page, outputAlt) {
  const original = await page.getByAltText('Original image', { exact: true }).boundingBox();
  const output = await page.getByAltText(outputAlt, { exact: true }).boundingBox();
  const actions = await page.getByRole('group', { name: 'Resize and download actions', exact: true }).boundingBox();
  const preview = await page.getByRole('region', { name: 'Image preview and results', exact: true }).boundingBox();
  const viewport = page.viewportSize();
  assert(original && output && actions && preview, 'Both comparison images and actions must be rendered');
  assert(original.width > 0 && output.width > 0);
  assert(original.x + original.width <= output.x, 'Original and output must be side by side');
  assert(Math.abs(original.y - output.y) < 1, 'Comparison images must share a top edge');
  for (const image of [original, output]) {
    assert(image.y >= Math.max(0, preview.y));
    assert(image.y + image.height <= Math.min(actions.y, viewport.height), 'Comparison images must not be clipped by actions or the viewport');
    assert(image.x >= 0 && image.x + image.width <= viewport.width);
  }
}

async function assertCommonControls(page, { allowVerticalScroll = false } = {}) {
  for (const name of ['Size controls', 'Crop and export controls']) {
    const metrics = await page.getByRole('region', { name, exact: true }).evaluate(element => ({
      height: element.clientHeight, contentHeight: element.scrollHeight,
      width: element.clientWidth, contentWidth: element.scrollWidth,
      top: element.scrollTop,
      groups: Array.from(element.querySelectorAll('fieldset > section > div'), group => ({
        height: group.getBoundingClientRect().height,
        children: Array.from(group.children, child => ({
          tag: child.tagName, height: child.getBoundingClientRect().height,
        })),
      })),
    }));
    assert(metrics.height > 0);
    if (!allowVerticalScroll) assert(metrics.contentHeight <= metrics.height + 1, `${name} must fit without scrolling: ${JSON.stringify(metrics)}`);
    assert(metrics.contentWidth <= metrics.width + 1, `${name} must not overflow horizontally`);
    if (!allowVerticalScroll) assert.equal(metrics.top, 0);
  }
}

try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1365, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
  context.on('request', request => methods.push(request.method()));
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  await context.addInitScript(() => {
    if (location.origin === 'null') return;
    if (!localStorage.getItem('image-resizer-presets')) {
      localStorage.setItem('image-resizer-presets', JSON.stringify([{
        id: 'existing', name: 'Private client name', placements: [
          { id: 'hero', name: 'Hero', width: 300, height: 200 },
          { id: 'square', name: 'Square', width: 100, height: 100 },
        ],
      }]));
    }
  });
  const page = await context.newPage();
  mainPage = page;
  page.setDefaultTimeout(10000);

  gate = 'direct production route and SEO parity';
  const response = await fetch(`${base}/tools/image-resizer/`);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.equal(html, await fs.readFile('dist/tools/image-resizer/index.html', 'utf8'));
  const staticTitle = html.match(/<title>([^<]+)<\/title>/)[1];
  await page.goto(`${base}/tools/image-resizer/`);
  await page.getByRole('heading', { name: 'Free Online Image Resizer', exact: true }).waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  await page.waitForFunction(expected => document.title === expected, staticTitle);
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://anivaryam.github.io/tools/image-resizer');
  assert.equal(await page.getByRole('region', { name: 'Image resizing guides' }).getByRole('article').count(), 3);
  await fs.writeFile(process.env.PROC_COMPOSE_ENVIRONMENT_REPORT, JSON.stringify({
    observations: [{
      name: 'image-resizer production artifact', status: 'matched',
      expected: 'HTTP 200 serving this worktree dist page with working resize controls',
      observed: 'Exact static HTML match, expected runtime title, canonical and guides',
    }],
  }));
  passed(gate);

  const landscape = await makeImage(page, 600, 400);
  const payload = { name: filename, mimeType: 'image/png', buffer: Buffer.from(landscape.png, 'base64') };
  gate = 'quick resize, keyboard navigation, and exact uploaded filename';
  await upload(page, [payload]);
  assert(await page.getByLabel('Horizontal crop position', { exact: false }).isDisabled());
  assert(await page.getByLabel('Vertical crop position', { exact: false }).isDisabled());
  assert.equal(await page.getByLabel('Width (px)', { exact: true }).inputValue(), '600');
  await page.getByLabel('Width (px)', { exact: true }).focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'resize-height');
  await page.getByLabel('Width (px)', { exact: true }).fill('300');
  assert.equal(await page.getByLabel('Height (px)', { exact: true }).inputValue(), '200');
  await resize(page);
  const original = await download(page, page.getByRole('button', { name: 'Download image', exact: true }), filename, 'quick.png');
  const quickInfo = await imageInfo(page, original, 'image/png');
  assert.deepEqual([quickInfo.width, quickInfo.height], [300, 200]);
  await page.getByRole('button', { name: 'Result', exact: true, pressed: true }).waitFor();
  await page.getByAltText('Encoded result preview', { exact: true }).waitFor();
  passed(gate);

  gate = 'desktop grouped panels and simultaneous original/result comparison';
  const settingsPane = page.getByRole('region', { name: 'Crop and export controls', exact: true });
  const imageWorkspace = page.getByRole('region', { name: 'Image workspace', exact: true });
  const sidebarBox = await page.getByRole('complementary', { name: 'Size settings', exact: true }).boundingBox();
  const exportBox = await page.getByRole('complementary', { name: 'Crop and export settings', exact: true }).boundingBox();
  const workspaceBox = await imageWorkspace.boundingBox();
  assert(sidebarBox.x + sidebarBox.width <= workspaceBox.x);
  assert(workspaceBox.x + workspaceBox.width <= exportBox.x);
  assert(workspaceBox.width > sidebarBox.width);
  assert(await page.getByRole('region', { name: 'Size controls', exact: true }).getByLabel('Width (px)', { exact: true }).isVisible());
  assert(await settingsPane.getByRole('region', { name: 'Framing', exact: true }).getByLabel('Horizontal crop position', { exact: false }).isVisible());
  assert(await settingsPane.getByRole('region', { name: 'Export', exact: true }).getByLabel('Output format', { exact: true }).isVisible());
  await assertCommonControls(page);
  await assertComparison(page, 'Encoded result preview');
  await page.screenshot({ path: path.join(artifacts, 'desktop-editor.png') });
  passed(gate);

  gate = 'short desktop shows both images, actions and common settings without scrolling';
  await page.setViewportSize({ width: 1365, height: 768 });
  await assertCommonControls(page);
  await assertComparison(page, 'Encoded result preview');
  const shortActionsBox = await page.getByRole('group', { name: 'Resize and download actions', exact: true }).boundingBox();
  assert(shortActionsBox.y + shortActionsBox.height <= 769);
  await page.screenshot({ path: path.join(artifacts, 'desktop-short.png') });
  passed(gate);

  gate = 'advanced help scrolls independently without moving the comparison or actions';
  const previewBeforeScroll = await page.getByAltText('Encoded result preview', { exact: true }).boundingBox();
  const pageScrollBefore = await page.evaluate(() => scrollY);
  await page.getByText('Format & file help', { exact: true }).click();
  await settingsPane.hover();
  const pageScrollAfterHover = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 650);
  await page.waitForFunction(() => document.querySelector('[aria-label="Crop and export controls"]').scrollTop > 0);
  const previewAfterScroll = await page.getByAltText('Encoded result preview', { exact: true }).boundingBox();
  assert(Math.abs(previewBeforeScroll.y - previewAfterScroll.y) < 1, JSON.stringify({
    previewBeforeScroll, previewAfterScroll, pageScrollBefore, pageScrollAfterHover,
    pageScrollAfterWheel: await page.evaluate(() => scrollY), sidebarBox, workspaceBox,
  }));
  assert.equal(await page.evaluate(() => scrollY), pageScrollBefore);
  const desktopActionsBox = await page.getByRole('group', { name: 'Resize and download actions', exact: true }).boundingBox();
  assert(desktopActionsBox.y >= 0 && desktopActionsBox.y + desktopActionsBox.height <= 769);
  assert(previewAfterScroll.y + previewAfterScroll.height <= desktopActionsBox.y, 'The action bar must not clip the result image');
  await page.getByText('Format & file help', { exact: true }).click();
  await settingsPane.evaluate(element => { element.scrollTop = 0; });
  await page.setViewportSize({ width: 1365, height: 1000 });
  passed(gate);

  gate = 'stale output invalidation';
  await page.getByLabel('Width (px)', { exact: true }).fill('240');
  await page.getByRole('button', { name: 'Live preview', exact: true, pressed: true }).waitFor();
  assert.equal(await page.getByRole('region', { name: 'Resized images' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Download image', exact: true }).count(), 0);
  passed(gate);

  gate = 'common size modes and framing options fit the short desktop panels';
  await page.setViewportSize({ width: 1365, height: 768 });
  for (const mode of ['percent', 'preset', 'client', 'pixels']) {
    await page.getByLabel('Resize for', { exact: true }).selectOption(mode);
    await assertCommonControls(page);
  }
  for (const mode of ['fit', 'exact', 'fill']) {
    await page.getByLabel('How to fit the image', { exact: true }).selectOption(mode);
    await assertCommonControls(page);
    await assertComparison(page, 'Crop preview');
  }
  await page.setViewportSize({ width: 1365, height: 1000 });
  passed(gate);

  gate = 'advanced client editor fits the narrower size panel without horizontal scrolling';
  await page.getByLabel('Resize for', { exact: true }).selectOption('client');
  await page.getByText('Manage client presets', { exact: true }).click();
  await page.getByLabel('New client name', { exact: true }).fill('Unsaved draft');
  await assertCommonControls(page, { allowVerticalScroll: true });
  await page.getByRole('button', { name: 'Rename Private client name', exact: true }).click();
  await page.getByLabel('Client name', { exact: true }).fill('Unsaved rename');
  await assertCommonControls(page, { allowVerticalScroll: true });
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Add placement', exact: true }).click();
  await page.getByLabel('Placement name', { exact: true }).fill('Unsaved placement');
  await assertCommonControls(page, { allowVerticalScroll: true });
  const placementWidth = await page.getByLabel('Width (px)', { exact: true }).boundingBox();
  assert(placementWidth.width >= 64, 'Placement dimensions must remain readable in the narrow panel');
  await page.screenshot({ path: path.join(artifacts, 'desktop-preset-editor.png') });
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByText('Manage client presets', { exact: true }).click();
  await page.getByLabel('Resize for', { exact: true }).selectOption('pixels');
  passed(gate);

  gate = 'JavaScript and CSS agree at the desktop panel breakpoint, with focus recovery';
  await page.getByLabel('Output format', { exact: true }).focus();
  await page.setViewportSize({ width: 1023, height: 768 });
  await page.waitForFunction(() => document.activeElement.getAttribute('aria-label') === 'Toggle crop and export settings');
  assert.equal(await page.getByRole('button', { name: 'Toggle size settings', exact: true }).getAttribute('aria-expanded'), 'false');
  assert.equal(await page.getByRole('button', { name: 'Toggle crop and export settings', exact: true }).getAttribute('aria-expanded'), 'false');
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByLabel('Output format', { exact: true }).waitFor({ state: 'visible' });
  assert(!(await page.getByRole('button', { name: 'Toggle crop and export settings', exact: true }).isVisible()));
  await assertCommonControls(page);
  await assertComparison(page, 'Crop preview');
  await page.setViewportSize({ width: 1365, height: 1000 });
  passed(gate);

  gate = 'crop preview and actual output agree at both extremes';
  await page.getByLabel('Resize for', { exact: true }).selectOption('preset');
  await page.getByLabel('Popular size', { exact: true }).selectOption('profile');
  assert(await page.getByLabel('Vertical crop position', { exact: false }).isDisabled());
  const crop = page.getByLabel('Horizontal crop position', { exact: false });
  await crop.focus();
  await crop.press('Home');
  assert.equal(await page.getByAltText('Crop preview', { exact: true }).evaluate(element => element.style.objectPosition), '0% 50%');
  const unchangedOriginal = await page.getByAltText('Original image', { exact: true }).screenshot();
  const visibleLeftCrop = await page.getByAltText('Crop preview', { exact: true }).screenshot();
  await resize(page);
  const left = await download(page, page.getByRole('button', { name: 'Download image', exact: true }), filename, 'crop-left.png');
  assert.deepEqual((await imageInfo(page, left, 'image/png')).center, [239, 68, 68, 255]);
  await crop.focus();
  await crop.press('End');
  const visibleRightCrop = await page.getByAltText('Crop preview', { exact: true }).screenshot();
  assert(!visibleLeftCrop.equals(visibleRightCrop), 'Live horizontal crop must visibly change before encoding');
  assert(unchangedOriginal.equals(await page.getByAltText('Original image', { exact: true }).screenshot()), 'Cropping must not change the original comparison');
  await assertComparison(page, 'Crop preview');
  await resize(page);
  const right = await download(page, page.getByRole('button', { name: 'Download image', exact: true }), filename, 'crop-right.png');
  assert.deepEqual((await imageInfo(page, right, 'image/png')).center, [37, 99, 235, 255]);
  passed(gate);

  gate = 'portrait vertical crop changes the live preview before resizing';
  const vertical = await makeImage(page, 400, 600, 'vertical');
  await upload(page, [{ ...payload, buffer: Buffer.from(vertical.png, 'base64') }]);
  assert(await page.getByLabel('Horizontal crop position', { exact: false }).isDisabled());
  const verticalCrop = page.getByLabel('Vertical crop position', { exact: false });
  assert(!(await verticalCrop.isDisabled()));
  await verticalCrop.focus();
  await verticalCrop.press('Home');
  const visibleTopCrop = await page.getByAltText('Crop preview', { exact: true }).screenshot();
  await verticalCrop.focus();
  await verticalCrop.press('End');
  const visibleBottomCrop = await page.getByAltText('Crop preview', { exact: true }).screenshot();
  assert(!visibleTopCrop.equals(visibleBottomCrop), 'Live vertical crop must visibly change before encoding');
  passed(gate);

  gate = 'format conversion changes only extension and JPEG handles transparency';
  const transparent = await makeImage(page, 40, 40, 'transparent');
  await upload(page, [{ ...payload, buffer: Buffer.from(transparent.png, 'base64') }]);
  await page.getByLabel('Output format', { exact: true }).selectOption('jpeg');
  await resize(page);
  const jpgName = filename.slice(0, -3) + 'jpg';
  const jpg = await download(page, page.getByRole('button', { name: 'Download image', exact: true }), jpgName, 'transparent.jpg');
  assert.deepEqual([...jpg.subarray(0, 2)], [255, 216]);
  const jpgInfo = await imageInfo(page, jpg, 'image/jpeg');
  assert(jpgInfo.corner.slice(0, 3).every(channel => channel >= 254));
  await page.getByLabel('Output format', { exact: true }).selectOption('webp');
  await resize(page);
  const webp = await download(page, page.getByRole('button', { name: 'Download image', exact: true }), filename.slice(0, -3) + 'webp', 'transparent.webp');
  assert.equal(webp.subarray(0, 4).toString(), 'RIFF');
  assert.equal((await imageInfo(page, webp, 'image/webp')).corner[3], 0);
  passed(gate);

  gate = 'actual KB limit enforcement with fixed dimensions';
  const noise = await makeImage(page, 800, 600, 'noise');
  await upload(page, [{ ...payload, buffer: Buffer.from(noise.png, 'base64') }]);
  await page.getByLabel('Resize for', { exact: true }).selectOption('pixels');
  await page.getByLabel('Width (px)', { exact: true }).fill('800');
  await page.getByLabel('Height (px)', { exact: true }).fill('600');
  await page.getByLabel('Output format', { exact: true }).selectOption('jpeg');
  await page.getByLabel('Maximum file size (KB)', { exact: true }).fill(String(noise.budgetKB));
  await resize(page);
  const limited = await download(page, page.getByRole('button', { name: 'Download image', exact: true }), jpgName, 'budget.jpg');
  assert(limited.length <= noise.budgetKB * 1024);
  const limitedInfo = await imageInfo(page, limited, 'image/jpeg');
  assert.deepEqual([limitedInfo.width, limitedInfo.height], [800, 600]);
  passed(gate);

  gate = 'unattainable JPG and PNG budgets never expose oversized downloads';
  await page.getByLabel('Maximum file size (KB)', { exact: true }).fill('1');
  await page.getByRole('button', { name: 'Resize image', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Cannot meet this file-size limit' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Download image', exact: true }).count(), 0);
  await page.getByLabel('Output format', { exact: true }).selectOption('png');
  await page.getByRole('button', { name: 'Resize image', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'PNG cannot meet this file-size limit' }).waitFor();
  assert.equal(await page.getByRole('region', { name: 'Resized images' }).count(), 0);
  passed(gate);

  gate = 'percentage batch ZIP preserves duplicate names and each original ratio';
  await page.getByLabel('Maximum file size (KB)', { exact: true }).fill('');
  await page.getByLabel('Output format', { exact: true }).selectOption('original');
  await page.getByLabel('Resize for', { exact: true }).selectOption('percent');
  await page.getByLabel('Scale (%)', { exact: true }).fill('50');
  const portrait = await makeImage(page, 400, 600);
  await upload(page, [payload, { ...payload, buffer: Buffer.from(portrait.png, 'base64') }]);
  await resize(page, true);
  const zipBytes = await download(page, page.getByRole('button', { name: 'Download ZIP (2)', exact: true }), 'resized-images.zip', 'percentage.zip');
  const zip = await JSZip.loadAsync(zipBytes);
  const entries = Object.values(zip.files).filter(entry => !entry.dir);
  assert.deepEqual(entries.map(entry => entry.name), [`1-300x200/${filename}`, `2-200x300/${filename}`]);
  const firstInfo = await imageInfo(page, await entries[0].async('nodebuffer'), 'image/png');
  const secondInfo = await imageInfo(page, await entries[1].async('nodebuffer'), 'image/png');
  assert.deepEqual([firstInfo.width, firstInfo.height, secondInfo.width, secondInfo.height], [300, 200, 200, 300]);
  passed(gate);

  gate = 'saved client placements export all combinations without renaming';
  await page.getByLabel('Resize for', { exact: true }).selectOption('client');
  assert.equal(await page.getByLabel('Client', { exact: true }).inputValue(), 'existing');
  await page.getByLabel('Generate every placement for this client', { exact: true }).check();
  await resize(page, true);
  const clientZip = await download(page, page.getByRole('button', { name: 'Download ZIP (4)', exact: true }), 'resized-images.zip', 'placements.zip');
  const clientFiles = Object.values((await JSZip.loadAsync(clientZip)).files).filter(entry => !entry.dir);
  assert.equal(clientFiles.length, 4);
  assert(clientFiles.every(entry => entry.name.endsWith(`/${filename}`)));
  passed(gate);

  gate = 'settings share link excludes private data and restores in a fresh tab';
  await page.getByRole('button', { name: 'Share settings', exact: true }).click();
  await page.getByRole('button', { name: 'Link copied', exact: true }).waitFor();
  const share = await page.evaluate(() => navigator.clipboard.readText());
  assert(!decodeURIComponent(share).includes(filename));
  assert(!share.includes('Private') && !share.includes('existing') && !share.includes('client'));
  const sharedPage = await context.newPage();
  await sharedPage.goto(share);
  await sharedPage.getByLabel('Width (px)', { exact: true }).waitFor();
  assert.equal(await sharedPage.getByLabel('Width (px)', { exact: true }).inputValue(), '300');
  assert.equal(await sharedPage.getByLabel('Height (px)', { exact: true }).inputValue(), '200');
  assert.equal(await sharedPage.getByRole('list', { name: 'Selected images' }).count(), 0);
  await sharedPage.getByLabel('Width (px)', { exact: true }).focus();
  await sharedPage.setViewportSize({ width: 390, height: 844 });
  await sharedPage.waitForFunction(() => document.activeElement.getAttribute('aria-label') === 'Toggle size settings');
  assert.equal(await sharedPage.getByRole('button', { name: 'Toggle size settings', exact: true }).getAttribute('aria-expanded'), 'false');
  await sharedPage.getByRole('button', { name: 'Toggle size settings', exact: true }).click();
  assert.equal(await sharedPage.getByLabel('Width (px)', { exact: true }).inputValue(), '300');
  await sharedPage.setViewportSize({ width: 820, height: 1000 });
  await sharedPage.getByLabel('Width (px)', { exact: true }).waitFor({ state: 'visible' });
  assert.equal(await sharedPage.getByLabel('Width (px)', { exact: true }).inputValue(), '300');
  assert(await sharedPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await sharedPage.getByRole('button', { name: 'Toggle size settings', exact: true }).click();
  await upload(sharedPage, [payload]);
  await assertComparison(sharedPage, 'Crop preview');
  await sharedPage.screenshot({ path: path.join(artifacts, 'tablet-editor.png') });
  await sharedPage.close();
  passed(gate);

  gate = 'mobile sample, responsive layout, accessible actions and original filename';
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  mobile.on('request', request => methods.push(request.method()));
  const mobilePage = await mobile.newPage();
  mobilePage.on('pageerror', error => errors.push(error.message));
  await mobilePage.goto(`${base}/tools/image-resizer/`);
  const settingsToggle = mobilePage.getByRole('button', { name: 'Toggle size settings', exact: true });
  const exportToggle = mobilePage.getByRole('button', { name: 'Toggle crop and export settings', exact: true });
  await settingsToggle.waitFor();
  await mobilePage.waitForFunction(() => document.querySelector('[aria-label="Toggle size settings"]').getAttribute('aria-expanded') === 'false');
  assert.equal(await exportToggle.getAttribute('aria-expanded'), 'false');
  await mobilePage.getByRole('button', { name: 'Try a sample image', exact: true }).click();
  await mobilePage.getByRole('list', { name: 'Selected images' }).waitFor();
  const mobileLivePreview = await mobilePage.getByAltText('Crop preview', { exact: true }).boundingBox();
  const mobileInitialActions = await mobilePage.getByRole('group', { name: 'Resize and download actions', exact: true }).boundingBox();
  assert(mobileLivePreview.y + mobileLivePreview.height <= mobileInitialActions.y, 'The mobile action bar must not clip the live preview');
  await assertComparison(mobilePage, 'Crop preview');
  await mobilePage.screenshot({ path: path.join(artifacts, 'mobile-collapsed.png') });
  await settingsToggle.click();
  await mobilePage.getByLabel('Width (px)', { exact: true }).fill('600');
  await settingsToggle.click();
  assert.equal(await settingsToggle.getAttribute('aria-expanded'), 'false');
  await settingsToggle.click();
  assert.equal(await mobilePage.getByLabel('Width (px)', { exact: true }).inputValue(), '600');
  await exportToggle.click();
  await mobilePage.getByLabel('Maximum file size (KB)', { exact: true }).fill('2000');
  await exportToggle.click();
  assert.equal(await settingsToggle.getAttribute('aria-expanded'), 'true');
  await exportToggle.click();
  assert.equal(await mobilePage.getByLabel('Maximum file size (KB)', { exact: true }).inputValue(), '2000');
  await exportToggle.click();
  await settingsToggle.click();
  await resize(mobilePage);
  assert.equal(await settingsToggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await exportToggle.getAttribute('aria-expanded'), 'false');
  await assertComparison(mobilePage, 'Encoded result preview');
  await download(mobilePage, mobilePage.getByRole('button', { name: 'Download image', exact: true }), 'Sample image.png', 'mobile.png');
  assert(await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await mobilePage.getByRole('button', { name: 'Resize image', exact: true }).scrollIntoViewIfNeeded();
  const actionBox = await mobilePage.getByRole('button', { name: 'Download image', exact: true }).boundingBox();
  assert(actionBox && actionBox.x >= 0 && actionBox.x + actionBox.width <= 391);
  await mobilePage.screenshot({ path: path.join(artifacts, 'mobile.png.preview.png') });
  await page.getByRole('region', { name: 'Resized images' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(artifacts, 'desktop.png') });
  await mobile.close();
  passed(gate);

  gate = 'local processing and browser runtime errors';
  assert.equal(methods.filter(method => !['GET', 'HEAD'].includes(method)).length, 0);
  assert.deepEqual(errors, []);
  passed(gate);

  console.log(JSON.stringify({ status: 'passed', checks: passes, count: passes.length }));
} catch (error) {
  const pageState = mainPage && !mainPage.isClosed() ? await mainPage.evaluate(() => ({
    title: document.title,
    headings: Array.from(document.querySelectorAll('h1'), heading => heading.textContent.trim()),
    rootChildren: document.getElementById('root')?.childElementCount,
  })).catch(() => null) : null;
  console.error(JSON.stringify({ status: 'failed', firstFailedGate: gate, cause: String(error.message).slice(0, 1200), runtimeErrors: errors.slice(0, 3), pageState, passed: passes }));
  process.exitCode = 1;
} finally {
  await browser?.close();
}
