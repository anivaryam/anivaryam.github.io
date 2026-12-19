import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PROC_COMPOSE_URL_WEB_HTTP;
const artifacts = process.env.PROC_COMPOSE_ARTIFACT_DIR;
assert(base && artifacts, 'Run with the word-to-html proc-compose configuration.');
assert(process.env.AXE_SCRIPT, 'Supply a local axe-core script through AXE_SCRIPT.');
const passes = [];
const scans = [];
const headingBadgeContrast = [];
const sharedAccessibilityFindings = new Map();
const errors = [];
const external = [];
const checks = [];
let gate = 'browser preflight';
let browser;
let page;
let linkMode = 'results';
let releaseCheck;
let image;
const worker = 'https://link-checker.rosettascript.workers.dev';
const source = '<h2>Key Takeaways:</h2><ul><li>Keep the useful formatting.</li></ul>'
  + '<p class="MsoTitle">A clean workspace</p>'
  + '<p style="color:black">Read <a href="https://example.test/guide" style="color:black;text-decoration:none">our <span style="color:#1155cc;text-decoration:underline">guide</span></a> today.</p>'
  + '<h2>Products</h2><ol><li><em>Best</em> option: compare the details.</li></ol>';
const passed = () => passes.push(gate);
const dialog = name => page.getByRole('dialog', { name, exact: true });
const input = () => page.getByRole('textbox', { name: 'Word document content' });
const main = () => page.getByRole('region', { name: 'Output', exact: true });
const siteHeader = () => page.getByRole('banner');
const settingsPanel = () => page.getByRole('region', { name: 'Settings', exact: true });

async function closeDialog(name) {
  await dialog(name).getByRole('button', { name: 'Close', exact: true }).click();
  await dialog(name).waitFor({ state: 'hidden' });
}

async function settings() {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await settingsPanel().waitFor();
}

async function closeSettings() {
  await settingsPanel().getByRole('button', { name: 'Back to document', exact: true }).click();
  await settingsPanel().waitFor({ state: 'hidden' });
}

async function group(name) {
  const trigger = settingsPanel().getByRole('button', { name, exact: true });
  if (await trigger.getAttribute('aria-expanded') !== 'true') await trigger.click();
}

async function paste(html, replace = true) {
  await page.evaluate(async html => navigator.clipboard.write([
    new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob(['Clipboard document'], { type: 'text/plain' }) }),
  ]), html);
  await input().click();
  if (replace) await input().press('Control+a');
  await input().press('Control+v');
}

async function code() {
  return main().locator('pre code').textContent();
}

async function checkHeadingBadge(heading, theme, view) {
  const result = await heading.evaluate(element => {
    const badge = getComputedStyle(element, '::before');
    const palette = getComputedStyle(document.documentElement);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d');
    const rgba = color => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data];
    };
    const luminance = color => rgba(color).slice(0, 3)
      .map(value => value / 255)
      .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
      .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
    const foreground = luminance(badge.color);
    const background = luminance(badge.backgroundColor);
    const baseToken = {
      H1: '--destructive', H2: '--syntax-orange', H3: '--syntax-yellow',
      H4: '--syntax-green', H5: '--syntax-blue', H6: '--syntax-purple',
    }[element.tagName];
    const baseColor = `hsl(${palette.getPropertyValue(baseToken)})`;
    return {
      heading: element.tagName,
      label: badge.content,
      display: badge.display,
      dark: document.documentElement.classList.contains('dark'),
      ratio: (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
      color: badge.color, background: badge.backgroundColor,
      darker: background < luminance(baseColor),
      lightBackgroundUnchanged: JSON.stringify(rgba(badge.backgroundColor)) === JSON.stringify(rgba(baseColor)),
    };
  });
  assert.equal(result.dark, theme === 'dark');
  assert.equal(result.label, `"${result.heading}"`, `${theme} ${view}: measure the rendered heading badge`);
  assert.notEqual(result.display, 'none', `${theme} ${view}: heading labels must be enabled`);
  assert(theme === 'dark' || result.heading === 'H1' ? result.darker : result.lightBackgroundUnchanged, `${theme} ${view} ${result.heading}: shade failing fills; preserve the other light-mode colors`);
  headingBadgeContrast.push({ heading: result.heading, theme, view, ratio: Number(result.ratio.toFixed(2)), passes: result.ratio >= 4.5 });
}

async function layout() {
  const result = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const selectors = '.w2h-app-header,.w2h-toolbar,.w2h-editor,.w2h-surface[role="dialog"],.w2h-surface button,.w2h-mode-option';
    const documentToolbar = document.querySelector('[aria-label="Document toolbar"]');
    const configuring = !!document.querySelector('.w2h-workspace.is-configuring');
    const output = document.querySelector('.w2h-output');
    const outputBox = output.getBoundingClientRect();
    const settingsBody = document.querySelector('.w2h-settings-body');
    return {
      width, page: document.documentElement.scrollWidth,
      headerHeight: document.querySelector('header').getBoundingClientRect().height,
      mainPadding: parseFloat(getComputedStyle(document.querySelector('main')).paddingTop),
      workspaceTop: document.querySelector('.w2h-workspace').getBoundingClientRect().top + scrollY,
      workspaceHeight: document.querySelector('.w2h-workspace').getBoundingClientRect().height,
      configuration: configuring ? {
        insideDocument: !!document.querySelector('.w2h-document #w2h-settings'),
        inputHidden: document.getElementById('word-document').hidden,
        outputUncovered: output.contains(document.elementFromPoint(outputBox.x + outputBox.width / 2, outputBox.y + outputBox.height / 2)),
        outputInert: !!output.closest('[aria-hidden="true"],[inert]'),
        outputTop: outputBox.top, outputBottom: outputBox.bottom,
        settingsBottom: document.getElementById('w2h-settings').getBoundingClientRect().bottom,
        bodyHeight: settingsBody.clientHeight,
        overlays: document.querySelectorAll('body > .fixed.inset-0[data-state="open"]').length,
      } : null,
      documentControls: [...documentToolbar.querySelectorAll('.w2h-mode-selector,[data-orientation="vertical"],button')].map(element => {
        const box = element.getBoundingClientRect();
        return {
          name: element.getAttribute('aria-label') || (element.tagName === 'FIELDSET' ? 'Modes' : 'Divider'),
          left: box.left, right: box.right, centerY: box.y + box.height / 2,
        };
      }),
      clipped: [...document.querySelectorAll(selectors)]
        .filter(element => element.getClientRects().length && !element.closest('[aria-hidden="true"]'))
        .flatMap(element => {
          const box = element.getBoundingClientRect();
          const parent = element.closest('.w2h-toolbar, [role="dialog"]')?.getBoundingClientRect();
          return box.left < -1 || box.right > width + 1 || (parent && (box.left < parent.left - 1 || box.right > parent.right + 1))
            ? [{ element: element.getAttribute('aria-label') || element.className, left: box.left, right: box.right }] : [];
        }),
    };
  });
  assert(result.page <= result.width + 1, JSON.stringify(result));
  assert.deepEqual(result.clipped, [], JSON.stringify(result));
  assert.deepEqual(result.documentControls.map(control => control.name), ['Modes', 'Divider', 'Settings', 'Clear document']);
  for (let index = 1; index < result.documentControls.length; index++) {
    const previous = result.documentControls[index - 1];
    const current = result.documentControls[index];
    assert(current.left >= previous.right, 'Document toolbar controls must not overlap');
    assert(Math.abs(current.centerY - previous.centerY) < 1, 'Document toolbar controls must align vertically');
  }
  assert(result.documentControls[2].left - result.documentControls[0].right <= 40, 'Settings must stay adjacent to the modes, with Clear at the far right');
  if (result.configuration) {
    const configuration = result.configuration;
    assert(configuration.insideDocument && configuration.inputHidden, 'Settings must occupy the Document pane without unmounting the editor');
    assert(configuration.outputUncovered && !configuration.outputInert && configuration.overlays === 0, `Live output must remain uncovered and interactive: ${JSON.stringify(configuration)}`);
    assert(configuration.bodyHeight >= 24, 'Settings must retain a usable independent scroll area');
    assert(configuration.outputBottom <= page.viewportSize().height + 1, 'Live output must fit the viewport while configuring');
    if (result.width < 760) assert(configuration.outputTop >= configuration.settingsBottom, 'Mobile settings and output must stack without overlap');
  }
  assert(Math.abs(result.headerHeight - result.mainPadding) <= 1, 'Shared Header height and Layout padding must agree within its one-pixel border');
  assert(result.workspaceTop >= result.headerHeight - 1, 'Shared header must not cover the tool');
  if (result.width >= 760) assert(result.workspaceHeight + result.headerHeight <= page.viewportSize().height + 1, 'Desktop workspace must reserve the shared header height');
}

async function axe(name) {
  const dark = name.startsWith('dark');
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('dark')), dark, `${name}: expected theme before scan`);
  const palette = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const tokens = ['--background', '--foreground', '--card', '--popover', '--primary', '--primary-foreground', '--secondary', '--accent', '--muted', '--muted-foreground', '--border', '--input', '--ring'];
    return [...document.querySelectorAll('.w2h-surface')].flatMap(element => {
      const style = getComputedStyle(element);
      return tokens.flatMap(token => {
        const expected = root.getPropertyValue(token).trim();
        const actual = style.getPropertyValue(token).trim();
        return expected === actual ? [] : [{ surface: element.className, token, expected, actual }];
      });
    });
  });
  assert.deepEqual(palette, [], `${name}: converter surfaces must inherit the site palette`);
  if (!await page.evaluate(() => !!window.axe)) await page.addScriptTag({ path: process.env.AXE_SCRIPT });
  const results = await page.evaluate(async () => (await window.axe.run(document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
  })).violations.map(item => ({
    id: item.id, impact: item.impact,
    nodes: item.nodes.map(node => {
      const element = typeof node.target[0] === 'string' ? document.querySelector(node.target[0]) : null;
      return {
        target: node.target, cause: node.failureSummary,
        sharedShell: !!element?.closest('header, footer') && !element.closest('.w2h-surface'),
      };
    }),
  })));
  // Reuse the shared shell unchanged. Report its existing findings separately;
  // converter, dialog, page-level and unknown findings still fail this check.
  for (const result of results) for (const node of result.nodes.filter(node => node.sharedShell)) {
    sharedAccessibilityFindings.set(`${result.id}:${JSON.stringify(node.target)}`, { id: result.id, target: node.target, cause: node.cause });
  }
  const violations = results.filter(result => result.nodes.some(node => !node.sharedShell)).map(result => ({
    id: result.id, impact: result.impact,
    affectedNodes: result.nodes.filter(node => !node.sharedShell).length,
    nodes: result.nodes.filter(node => !node.sharedShell).slice(0, 3),
  }));
  assert.deepEqual(violations, [], `${name}: ${JSON.stringify(violations).slice(0, 5000)}`);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('dark')), dark, `${name}: theme must remain unchanged during scan`);
  scans.push(name);
}

try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce',
    permissions: ['clipboard-read', 'clipboard-write'], serviceWorkers: 'block',
  });
  // Axe can create same-origin frames; their initialization must not reset the
  // parent theme through a localStorage event halfway through a dark-mode scan.
  await context.addInitScript(() => { if (window.top === window) localStorage.setItem('theme', 'light'); });
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === new URL(base).origin) return route.continue();
    if (url.origin === worker) {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type' } });
      checks.push(request.postDataJSON());
      if (linkMode === 'pending') await new Promise(resolve => { releaseCheck = resolve; });
      if (linkMode === 'error') return route.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': '*' } });
      return route.fulfill({
        status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ total: 4, good: 1, broken: 1, serverErrors: 1, blocked: 1,
          goodLinks: [{ url: 'https://example.test/guide', status: 200 }],
          brokenLinks: [{ url: 'https://example.test/missing', status: 404 }],
          serverErrorLinks: [{ url: 'https://example.test/unavailable', status: 503 }],
          blockedLinks: [{ url: 'https://example.test/protected', error: 'blocked', errorMessage: 'Bot protection' }],
        }),
      });
    }
    if (['cdn.shopify.com', 'draft.test'].includes(url.hostname)) {
      return route.fulfill({ status: 200, contentType: 'image/png', body: image, headers: { 'Access-Control-Allow-Origin': '*' } });
    }
    // Fonts and analytics are unnecessary for a deterministic local UI check.
    external.push(`${request.method()} ${url.origin}`);
    return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
  });
  page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.on('pageerror', error => errors.push(error.message));
  image = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ddd'; ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#235'; ctx.fillRect(0, 0, 32, 64);
    return canvas.toDataURL().split(',')[1];
  }), 'base64');

  gate = 'production artifact, SEO and minimalist defaults';
  const html = await (await fetch(`${base}/tools/word-to-html/`)).text();
  assert.equal(html, await fs.readFile('dist/tools/word-to-html/index.html', 'utf8'));
  await page.goto(`${base}/tools/word-to-html/`);
  await input().waitFor();
  assert.equal(await page.title(), 'Word to HTML Converter - Clean HTML Online | Anivaryam');
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://anivaryam.github.io/tools/word-to-html');
  assert(await page.getByRole('radio', { name: 'Regular', exact: true }).isChecked());
  assert.equal(await main().getByTitle('Code', { exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.equal(await page.getByText('About This Tool', { exact: true }).count(), 0);
  assert(await siteHeader().getByRole('link', { name: 'Anivaryam', exact: true }).isVisible());
  assert.equal(await siteHeader().getByRole('link', { name: 'Tools', exact: true }).getAttribute('href'), '/tools');
  assert.equal(await page.getByRole('main').count(), 1);
  assert.equal(await siteHeader().getByRole('button', { name: 'Toggle theme', exact: true }).count(), 1);
  assert.equal(await page.locator('.w2h-workspace').getByRole('button', { name: /theme/i }).count(), 0);
  assert.equal(await page.locator('.w2h-app-header').getByRole('button', { name: 'Settings', exact: true }).count(), 0);
  await layout();
  await axe('light-empty');
  await page.screenshot({ path: path.join(artifacts, 'light-empty.png') });
  await fs.writeFile(process.env.PROC_COMPOSE_ENVIRONMENT_REPORT, JSON.stringify({ observations: [{
    name: 'word-to-html production artifact', status: 'matched',
    expected: 'current worktree dist/tools/word-to-html/index.html', observed: 'HTTP response equals that artifact',
  }] }));
  passed();

  gate = 'H1-H6 badge contrast in light/dark Preview, Blocks and maximized output';
  const headingLevels = [1, 2, 3, 4, 5, 6];
  await paste(headingLevels.map(level => `<h${level}>Readable H${level} badge</h${level}>`).join('') + '<p>Body.</p>');
  await main().getByTitle('Preview', { exact: true }).click();
  await main().getByTitle('Show Heading Labels').click();
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await siteHeader().getByRole('button', { name: 'Toggle theme', exact: true }).click();
    await main().getByTitle('Preview', { exact: true }).click();
    for (const level of headingLevels) await checkHeadingBadge(main().locator(`.output-preview:visible h${level}`), theme, 'Preview');
    await main().screenshot({ path: path.join(artifacts, `heading-badges-${theme}.png`) });
    await main().getByTitle('Maximize Output').click();
    for (const level of headingLevels) await checkHeadingBadge(dialog('Output - Preview').locator(`.output-preview h${level}`), theme, 'Maximized');
    await closeDialog('Output - Preview');
    await main().getByTitle('Copy blocks').click();
    for (const level of headingLevels) await checkHeadingBadge(main().locator(`.output-preview:visible h${level}`), theme, 'Blocks');
  }
  await siteHeader().getByRole('button', { name: 'Toggle theme', exact: true }).click();
  await main().getByTitle('Hide Heading Labels').click();
  await main().getByTitle('Code', { exact: true }).click();
  const badgeSummary = headingLevels.map(level => {
    const samples = headingBadgeContrast.filter(sample => sample.heading === `H${level}`);
    const light = samples.filter(sample => sample.theme === 'light');
    const dark = samples.filter(sample => sample.theme === 'dark');
    assert.equal(light.length, 3);
    assert.equal(dark.length, 3);
    assert(light.every(sample => sample.ratio === light[0].ratio && sample.passes === light[0].passes), 'Light badge contrast must match across output views');
    assert(dark.every(sample => sample.ratio === dark[0].ratio && sample.passes === dark[0].passes), 'Dark badge contrast must match across output views');
    return { heading: `H${level}`, light: light[0].ratio, dark: dark[0].ratio, lightPasses: light[0].passes, darkPasses: dark[0].passes };
  });
  console.log(JSON.stringify({ headingBadgeAudit: badgeSummary, measurements: headingBadgeContrast.length, views: ['Preview', 'Maximized', 'Blocks'], minimumContrast: 4.5 }));
  const firstBadgeFailure = headingBadgeContrast.find(sample => !sample.passes);
  assert(!firstBadgeFailure, `Heading badge contrast below 4.5:1; first failure: ${JSON.stringify(firstBadgeFailure)}. See headingBadgeAudit for all results.`);
  passed();

  gate = 'long-document scroll, DOM and native undo survive inline settings';
  const previousDraft = await input().textContent();
  await paste('<h2>Long draft</h2>' + Array.from({ length: 80 }, (_, index) => `<p>Preserved paragraph ${index + 1}.</p>`).join(''));
  const longEditor = await input().elementHandle();
  const longDraft = await input().innerHTML();
  const draftScroll = await input().evaluate(element => {
    element.scrollTop = 250;
    return element.scrollTop;
  });
  assert(draftScroll > 0, 'Exercise a genuinely scrollable document');
  await settings();
  await layout();
  await closeSettings();
  assert(await longEditor.evaluate(element => element === document.getElementById('word-document')));
  assert.equal(await input().innerHTML(), longDraft);
  assert.equal(await input().evaluate(element => element.scrollTop), draftScroll);
  await input().press('Control+z');
  await page.waitForFunction(text => document.querySelector('.input-editable')?.textContent === text, previousDraft);
  passed();

  gate = 'trusted Word paste, real mode conversion, undo and redo';
  await input().fill('Original editable draft');
  await paste(source);
  await page.waitForFunction(() => document.querySelector('.input-editable h1')?.textContent === 'A clean workspace');
  assert.equal(await input().locator('a').textContent(), 'guide');
  assert((await code()).includes('A clean workspace'));
  await input().press('Control+z');
  await page.waitForFunction(() => document.querySelector('.input-editable')?.textContent === 'Original editable draft');
  await input().press('Control+Shift+z');
  await page.waitForFunction(() => !!document.querySelector('.input-editable h1'));
  await page.getByRole('radio', { name: 'Blogs', exact: true }).check();
  await page.waitForFunction(() => !document.querySelector('.output-preview h1'));
  assert(!(await code()).includes('A clean workspace'));
  assert((await code()).includes('target="_blank"'));
  await main().getByTitle('Preview', { exact: true }).click();
  assert.equal(await main().getByTitle('Hide Heading Labels').getAttribute('aria-pressed'), 'true', 'Blogs must enable heading labels by default');
  assert.equal(await main().locator('.w2h-view.output-preview h2').first().evaluate(element => getComputedStyle(element, '::before').display), 'block');
  await main().getByTitle('Code', { exact: true }).click();
  passed();

  gate = 'non-modal live settings, keyboard focus, toolbar CSS and preserved native undo';
  const settingsButton = page.getByRole('button', { name: 'Settings', exact: true });
  await page.getByRole('radio', { name: 'Blogs', exact: true }).focus();
  await page.keyboard.press('Tab');
  assert(await settingsButton.evaluate(element => document.activeElement === element), 'Settings must follow the mode selector in keyboard order');
  await page.getByRole('tooltip', { name: 'Settings', exact: true }).waitFor();
  const editor = await input().elementHandle();
  await settingsButton.press('Enter');
  await settingsPanel().waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert(await settingsPanel().getByRole('button', { name: 'Back to document' }).evaluate(element => document.activeElement === element));
  assert.equal(await settingsPanel().getByRole('checkbox', { name: 'Heading Strong Tags' }).getAttribute('aria-checked'), 'true');
  await main().getByTitle('Preview', { exact: true }).click();
  await settingsPanel().getByRole('checkbox', { name: 'Heading Strong Tags' }).click();
  await page.waitForFunction(() => !document.querySelector('.output-preview h2 strong'));
  await main().getByTitle('Code', { exact: true }).click();
  assert(await settingsPanel().isVisible(), 'Output actions must not close settings');
  await main().getByTitle('Preview', { exact: true }).click();
  await layout();
  assert.equal(await settingsPanel().getByRole('button', { name: 'Custom CSS', exact: true }).count(), 0);
  assert.equal(await settingsPanel().locator('.w2h-settings-footer').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Custom CSS', exact: true }).count(), 1);
  await main().getByRole('button', { name: 'Custom CSS', exact: true }).click();
  await dialog('Custom CSS').waitFor();
  await page.keyboard.press('Escape');
  await dialog('Custom CSS').waitFor({ state: 'hidden' });
  assert(await settingsPanel().isVisible(), 'Closing toolbar CSS must leave inline settings open');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Custom CSS');
  await settingsPanel().getByRole('button', { name: 'Back to document', exact: true }).focus();
  await page.keyboard.press('Escape');
  await settingsPanel().waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Settings');
  assert(await settingsButton.evaluate(element => document.activeElement === element));
  assert.equal(await main().locator('.output-preview h2 strong').count(), 0);
  assert(await editor.evaluate(element => element.isConnected && element === document.getElementById('word-document')));
  await input().press('Control+z');
  await page.waitForFunction(() => document.querySelector('.input-editable')?.textContent === 'Original editable draft');
  await input().press('Control+Shift+z');
  await page.waitForFunction(() => !!document.querySelector('.input-editable h1'));
  await settings();
  await settingsPanel().getByTitle('Reset mode defaults').click();
  await group('Spacing & layout');
  await settingsPanel().getByRole('textbox', { name: 'Custom Spacer' }).fill('<div style="height:10px;"></div>');
  assert((await code()).includes('height:10px;'), 'Spacer changes must reach live output before settings close');
  await closeSettings();
  assert((await code()).includes('height:10px;'));
  await settings();
  await group('Spacing & layout');
  assert.equal(await settingsPanel().getByRole('textbox', { name: 'Custom Spacer' }).inputValue(), '<div style="height:10px;"></div>');
  await axe('light-settings');
  await page.screenshot({ path: path.join(artifacts, 'light-settings.png') });
  await closeSettings();
  await main().getByTitle('Code', { exact: true }).click();
  passed();

  gate = 'CSS draft, wrapping, mouse resize, export and split copy menu';
  await main().getByTitle('Add Custom CSS').click();
  const css = dialog('Custom CSS').getByRole('textbox', { name: 'Custom CSS' });
  await css.fill('p { color: #333; }');
  const handle = dialog('Custom CSS').getByTitle('Drag to resize');
  const bounds = await handle.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down(); await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 100); await page.mouse.up();
  assert(await css.evaluate(element => element.getBoundingClientRect().height > 180));
  await axe('light-css');
  await closeDialog('Custom CSS');
  await main().getByTitle('Add Custom CSS').click();
  assert.equal(await css.inputValue(), 'p { color: #333; }');
  assert.equal(await dialog('Custom CSS').getByRole('checkbox').getAttribute('aria-checked'), 'true');
  await closeDialog('Custom CSS');
  await main().getByTitle('Copy HTML with CSS').click();
  const plain = await page.evaluate(() => navigator.clipboard.readText());
  assert(plain.includes('<style>') && plain.includes('p { color: #333; }') && plain.includes('height:10px;'));
  await main().getByTitle('Copy options').click();
  await page.getByRole('menuitem', { name: 'Copy formatted HTML', exact: true }).click();
  await page.getByText('Formatted HTML copied to clipboard', { exact: true }).waitFor();
  const rich = await page.evaluate(async () => {
    const item = (await navigator.clipboard.read())[0];
    return { types: item.types, html: await (await item.getType('text/html')).text() };
  });
  assert(rich.types.includes('text/html') && rich.html.includes('guide'));
  assert(!rich.html.includes('data-warning') && !rich.html.includes('data-w2h-spacer'));
  await main().getByTitle('Copy options').focus();
  await page.keyboard.press('ArrowDown');
  await page.getByRole('menu').waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'menuitem');
  await page.keyboard.press('End');
  await page.waitForFunction(() => document.activeElement?.textContent === 'Copy HTML with CSS');
  await page.keyboard.press('Enter');
  await page.getByText('HTML with CSS copied to clipboard', { exact: true }).waitFor();
  assert((await page.evaluate(() => navigator.clipboard.readText())).includes('<style>'));
  passed();

  gate = 'preview, selection copy, validation and shared maximized Blocks actions';
  await main().getByTitle('Preview', { exact: true }).click();
  assert.equal(await main().getByTitle('Hide Heading Labels').getAttribute('aria-pressed'), 'true');
  await main().getByTitle('Hide Heading Labels').click();
  assert.equal(await main().locator('.w2h-view.output-preview h2').first().evaluate(element => getComputedStyle(element, '::before').display), 'none');
  await main().getByTitle('Show Heading Labels').click();
  assert.equal(await main().locator('.w2h-view.output-preview h2').first().evaluate(element => getComputedStyle(element, '::before').display), 'block');
  const preview = main().locator('.w2h-view.output-preview');
  await preview.evaluate(element => { const range = document.createRange(); range.selectNodeContents(element); const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); });
  await page.keyboard.press('Control+c');
  const selectionHtml = await page.evaluate(async () => (await (await navigator.clipboard.read())[0].getType('text/html')).text());
  assert(selectionHtml.includes('<h2') && selectionHtml.includes('Products'));
  assert(!selectionHtml.includes('data-warning') && !selectionHtml.includes('data-w2h-spacer'));
  await main().getByTitle('Validation', { exact: true }).click();
  await dialog('Validation').getByText('Failed:', { exact: false }).waitFor();
  assert((await dialog('Validation').textContent()).includes('OL Bold Labels'));
  await axe('light-validation');
  await closeDialog('Validation');
  await main().getByTitle('Copy blocks').click();
  await main().getByTitle('Copy as HTML code with CSS').first().click();
  assert((await page.evaluate(() => navigator.clipboard.readText())).includes('<style>'));
  await main().getByTitle('Maximize Output').click();
  await dialog('Output - Blocks').getByTitle('Copy as HTML code with CSS').first().click();
  await axe('light-maximized-blocks');
  await closeDialog('Output - Blocks');
  await page.waitForFunction(() => document.activeElement?.getAttribute('title') === 'Maximize Output');
  assert(await main().getByTitle('Maximize Output').evaluate(element => document.activeElement === element));
  passed();

  gate = 'link-check loading, grouped results, nested dialog focus, failure and stale responses';
  assert.equal(checks.length, 0, 'No link checks before the explicit action');
  await main().getByTitle('Maximize Output').click();
  await dialog('Output - Blocks').getByTitle('Check Links').click();
  await dialog('Link Check Results').waitFor();
  assert.equal(checks.length, 1);
  assert.deepEqual(checks[0], { links: ['https://example.test/guide'] });
  for (const text of ['Working Links', 'Client Errors (4xx)', 'Server Errors (5xx)', 'Blocked (CORS/Bot Protection)']) {
    assert((await dialog('Link Check Results').textContent()).includes(text));
  }
  await axe('light-link-results');
  await closeDialog('Link Check Results');
  await page.waitForFunction(() => document.activeElement?.getAttribute('title') === 'Check Links');
  assert(await dialog('Output - Blocks').getByTitle('Check Links').evaluate(element => document.activeElement === element));
  await closeDialog('Output - Blocks');
  linkMode = 'error';
  await main().getByTitle('Check Links').click();
  await page.getByText('Error checking links', { exact: true }).waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  linkMode = 'pending';
  await main().getByTitle('Check Links').click();
  await page.waitForFunction(() => document.querySelector('[title="Check Links"]')?.getAttribute('aria-busy') === 'true');
  await input().fill('A replacement document');
  await page.waitForFunction(() => document.querySelector('[title="Check Links"]')?.getAttribute('aria-busy') === 'false');
  releaseCheck?.();
  assert.equal(await dialog('Link Check Results').count(), 0);
  passed();

  gate = 'saved-image library draft, save, import/export, real picture matching and opt-out';
  linkMode = 'results';
  await settings();
  await settingsPanel().getByTitle('Manage image library').click();
  await dialog('Image library').getByRole('textbox', { name: 'Shopify HTML' }).fill('<a href="https://store.test/products/item"><img src="https://cdn.shopify.com/banner.png" alt="Banner"></a>');
  await closeDialog('Image library');
  await settingsPanel().getByTitle('Manage image library').click();
  assert((await dialog('Image library').getByRole('textbox', { name: 'Shopify HTML' }).inputValue()).includes('banner.png'));
  await dialog('Image library').getByRole('button', { name: 'Save images', exact: true }).click();
  await page.waitForFunction(() => !!JSON.parse(localStorage.getItem('word-to-html:image-library') || '[]')[0]?.fp);
  const downloadWait = page.waitForEvent('download');
  await dialog('Image library').getByTitle('Export saved images').click();
  const download = await downloadWait;
  const exported = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
  assert.equal(exported.length, 1);
  assert.equal(exported[0].host, 'store.test');
  await dialog('Image library').getByTitle('Remove "Banner"').click();
  await dialog('Image library').getByLabel('Image library JSON files', { exact: true }).setInputFiles({
    name: 'library.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported)),
  });
  await dialog('Image library').getByText('Image Library (1)', { exact: true }).waitFor();
  await axe('light-library');
  await closeDialog('Image library');
  await closeSettings();
  await paste('<p>Body.</p><p><img src="https://draft.test/banner.png">Alt Image Text: Current description</p><p>Link to: <a href="https://store.test/products/item">Shop</a></p>');
  await page.waitForFunction(() => document.querySelector('.w2h-view.output-preview img')?.getAttribute('src') === 'https://cdn.shopify.com/banner.png');
  assert.equal(await main().locator('.w2h-view.output-preview img').getAttribute('alt'), 'Current description');
  await settings();
  await settingsPanel().getByRole('checkbox', { name: 'Image Library (Shopify)' }).click();
  assert.equal(await settingsPanel().getByTitle('Manage image library').count(), 0);
  await closeSettings();
  assert.equal(await main().locator('.w2h-view.output-preview img').count(), 0);
  passed();

  gate = 'Shoppables table decisions preserve tables or use real list conversion';
  await page.getByRole('radio', { name: 'Shoppables', exact: true }).check();
  await paste('<p>Catalogue</p><table><tr><th>Product</th><th>Price</th></tr><tr><td>Example</td><td>$18</td></tr></table>');
  await page.getByRole('alertdialog').getByRole('button', { name: 'No, keep tables' }).click();
  await page.getByRole('alertdialog').waitFor({ state: 'hidden' });
  assert((await code()).includes('<table>'));
  await paste('<p>Second catalogue</p><table><tr><th>Product</th><th>Price</th></tr><tr><td>Second</td><td>$24</td></tr></table>');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Yes, convert to lists' }).click();
  await page.getByRole('alertdialog').waitFor({ state: 'hidden' });
  assert(!(await code()).includes('<table>') && (await code()).includes('<h3>'));
  await main().getByTitle('Preview', { exact: true }).click();
  assert.equal(await main().getByTitle('Hide Heading Labels').getAttribute('aria-pressed'), 'true', 'Shoppables must enable heading labels by default');
  assert.equal(await main().locator('.w2h-view.output-preview h3').first().evaluate(element => getComputedStyle(element, '::before').display), 'block');
  passed();

  gate = 'responsive toolbars, short desktop, both themes and all on-demand surfaces';
  // Shared ToastClose has a pre-existing missing accessible name (toast.tsx).
  // Keep that unrelated component untouched; scan the settled workspace after
  // explicitly dismissing its already-verified transient notification.
  const toastClose = page.locator('[toast-close]');
  if (await toastClose.isVisible()) await toastClose.click();
  await toastClose.waitFor({ state: 'hidden' });
  await paste(source);
  await page.getByRole('radio', { name: 'Blogs', exact: true }).check();
  await main().getByTitle('Preview', { exact: true }).click();
  for (const [width, height] of [[1920, 1080], [1440, 900], [1024, 768], [820, 1000], [760, 800], [759, 800], [390, 844], [320, 740], [1440, 600]]) {
    await page.setViewportSize({ width, height });
    await layout();
    const panes = await page.locator('.w2h-editor').evaluateAll(elements => elements.map(element => {
      const box = element.getBoundingClientRect(); return { x: box.x, y: box.y, height: box.height, bottom: box.bottom };
    }));
    assert(width >= 760 ? panes[0].y === panes[1].y && panes[1].x > panes[0].x : panes[1].y >= panes[0].bottom);
    if (width >= 760) assert(panes.every(pane => pane.bottom <= height), `Desktop panels must fit ${width}×${height}`);
    const outputBefore = await main().boundingBox();
    await settings();
    await layout();
    const outputAfter = await main().boundingBox();
    assert.equal(outputBefore.width, outputAfter.width, 'Configuring must not reduce the output width');
    if (width >= 760) assert.deepEqual(outputAfter, outputBefore, 'Desktop output bounds must stay unchanged while configuring');
    await closeSettings();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await siteHeader().locator('button').filter({ has: page.locator('svg.lucide-menu') }).click();
  assert(await siteHeader().getByRole('link', { name: 'Tools', exact: true }).isVisible());
  await siteHeader().locator('button').filter({ has: page.locator('svg.lucide-x') }).click();
  await axe('light-mobile');
  await page.screenshot({ path: path.join(artifacts, 'light-mobile.png'), fullPage: true });
  await settings();
  await group('Spacing & layout');
  await layout(); await axe('light-mobile-settings');
  await page.screenshot({ path: path.join(artifacts, 'light-mobile-settings.png') });
  const mobileHeadingStrong = settingsPanel().getByRole('checkbox', { name: 'Heading Strong Tags' });
  const mobileHeadingBefore = await mobileHeadingStrong.getAttribute('aria-checked');
  await mobileHeadingStrong.click();
  await page.waitForFunction(checked => !!document.querySelector('.w2h-view.output-preview h2 strong') === checked, mobileHeadingBefore !== 'true');
  await main().getByTitle('Code', { exact: true }).click();
  assert(await settingsPanel().isVisible());
  await main().getByTitle('Preview', { exact: true }).click();
  await closeSettings();
  await siteHeader().getByRole('button', { name: 'Toggle theme', exact: true }).click();
  await axe('dark-mobile');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await layout(); await axe('dark-desktop');
  await page.screenshot({ path: path.join(artifacts, 'dark-desktop.png') });
  await main().getByTitle('Code', { exact: true }).click();
  await axe('dark-code');
  await main().getByTitle('Preview', { exact: true }).click();
  await settings(); await axe('dark-settings');
  await page.screenshot({ path: path.join(artifacts, 'dark-settings.png') });
  await settingsPanel().getByRole('checkbox', { name: 'Image Library (Shopify)' }).click();
  await settingsPanel().getByTitle('Manage image library').click();
  await axe('dark-library');
  await closeDialog('Image library'); await closeSettings();
  await main().getByTitle('Add Custom CSS').click(); await axe('dark-css'); await closeDialog('Custom CSS');
  await main().getByTitle('Validation', { exact: true }).click(); await axe('dark-validation'); await closeDialog('Validation');
  await page.getByTitle('Help', { exact: true }).click(); await axe('dark-help'); await closeDialog('Word to HTML');
  await main().getByTitle('Check Links').click();
  await dialog('Link Check Results').waitFor();
  await axe('dark-link-results');
  await closeDialog('Link Check Results');
  await siteHeader().getByRole('button', { name: 'Toggle theme', exact: true }).click();
  await page.screenshot({ path: path.join(artifacts, 'light-desktop.png') });
  passed();

  gate = 'clear action, no runtime errors and intercepted network boundaries';
  await page.getByRole('button', { name: 'Clear document', exact: true }).click();
  assert.equal(await input().textContent(), '');
  assert.equal(await main().getByTitle('Validation', { exact: true }).count(), 0);
  assert(await main().getByTitle('Copy Formatted HTML').isDisabled());
  assert.deepEqual(errors, []);
  assert.equal(checks.length, 4);
  passed();
  console.log(JSON.stringify({ status: 'passed', count: passes.length, checks: passes, headingBadgeMeasurements: headingBadgeContrast.length, accessibilityScans: scans, sharedAccessibilityFindings: [...sharedAccessibilityFindings.values()].map(({ id, target }) => ({ id, target })), linkRequestsIntercepted: checks.length, externalRequestsStubbed: [...new Set(external)] }));
} catch (error) {
  const state = page && !page.isClosed() ? await page.evaluate(() => ({
    focus: document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName,
    dialogs: [...document.querySelectorAll('[role="dialog"]')].map(element => ({ state: element.dataset.state, label: element.getAttribute('aria-labelledby') })),
    tooltips: [...document.querySelectorAll('[role="tooltip"]')].map(element => element.textContent),
  })).catch(() => null) : null;
  await page?.screenshot({ path: path.join(artifacts, 'failure.png'), fullPage: true }).catch(() => {});
  console.error(JSON.stringify({ status: 'failed', firstFailedGate: gate, cause: String(error.message).slice(0, 5500), passed: passes, accessibilityScans: scans, runtimeErrors: errors.slice(0, 3), state }));
  process.exitCode = 1;
} finally {
  releaseCheck?.();
  await browser?.close();
}
