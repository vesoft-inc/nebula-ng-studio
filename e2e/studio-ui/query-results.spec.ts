import { expect, test, type Locator } from '@playwright/test';
import { paintedColor } from '../support/explorer';

async function expectContained(view: Locator, height: number) {
  await expect(view).toHaveCSS('height', height + 'px');
  expect(await view.evaluate((el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight])).toEqual([
    0, 0,
  ]);
}

test('filters and pages the table independently of read-only JSON, then replaces both results', async ({ page }) => {
  await page.goto('/?rows');
  const table = page.locator('.embedded-table');
  const raw = page.locator('.embedded-raw');
  const json = raw.locator('.monaco-editor .view-lines');
  const id = '9223372036854775807';
  await expect(table.getByRole('columnheader', { name: /p\.name/ })).toBeVisible();
  await expect(table.getByRole('cell', { name: id })).toBeVisible();
  await expect(json).toContainText('"id": ' + id);
  await expectContained(table, 320);
  await expectContained(raw, 260);

  await page.getByRole('main').evaluate((el) => el.style.setProperty('width', '320px'));
  await expect(table).toHaveCSS('width', '320px');
  await expect(raw).toHaveCSS('width', '320px');
  const lastPage = table.getByRole('button', { name: 'Go to page 4' });
  await expect(lastPage).toBeInViewport({ ratio: 1 });
  await lastPage.click();
  await expect(table.getByRole('cell', { name: /Guest 33/ })).toBeVisible();
  const search = page.getByRole('textbox', { name: 'Search table' });
  await search.fill('ALICE');
  await expect(table.getByRole('cell', { name: /Alice/ })).toBeVisible();
  await expect(table.getByRole('cell', { name: /Guest/ })).toHaveCount(0);
  await expect(json).toContainText('Alice');
  await expect(json).toContainText('Guest 1');
  await search.clear();
  await lastPage.click();
  // A shorter replacement must discard the editor's previous scroll position and sticky lines.
  const editor = raw.getByRole('textbox');
  await editor.press('ControlOrMeta+a');
  await editor.press('ArrowRight');
  await expect(json).toContainText('Guest 33');
  await page.getByRole('button', { name: 'Replace rows' }).click();
  await expect(table.getByRole('cell', { name: /Bob/ })).toBeVisible();
  await expect(json).toContainText('"p.name": "Bob"');
  await expect(json).not.toContainText('Alice');
  await editor.press('Delete');
  await expect(page.getByRole('alert').filter({ hasText: 'Cannot edit in read-only editor' })).toHaveCount(1);
  await editor.press('Escape');
  await expectContained(table, 320);
  await expectContained(raw, 260);
  await page.getByRole('button', { name: 'Clear rows' }).click();
  await expect(table.getByText('No data to display')).toBeVisible();
  await expect(json).toHaveText('[]');
  expect(await page.pageErrors()).toEqual([]);
});

test('sorts numbers without rounding adjacent INT64s and respects a changed projection', async ({ page }) => {
  await page.goto('/?rows');
  const table = page.locator('.embedded-table');
  await page.getByRole('button', { name: 'Show numbers' }).click();
  const sort = table.getByRole('columnheader').last().getByRole('button');
  const ids = table.locator('tbody td:last-child');
  const ascending = ['-10', '-2', '2', '10', '9223372036854775806', '9223372036854775807'];
  await sort.click();
  await expect(ids).toHaveText(ascending);
  await sort.click();
  await expect(ids).toHaveText([...ascending].reverse());

  // The column count and the second column stay the same.
  await page.getByRole('button', { name: 'Replace first column' }).press('Enter');
  await expect(table.getByRole('columnheader')).toHaveText([/city/, /id/]);
  await expect(table.getByRole('cell')).toHaveText(['"Oslo"', '42']);
});

test('keeps scroll on host renders and resets both views for a shorter multi-screen result', async ({ page }) => {
  await page.goto('/?rows');
  const table = page.locator('.embedded-table');
  const raw = page.locator('.embedded-raw');
  const editor = raw.getByRole('textbox');
  const json = raw.locator('.view-lines');
  const viewport = table.locator('.MuiTableContainer-root');
  await editor.press('ControlOrMeta+a');
  await editor.press('ArrowRight');
  await expect(json).toContainText('Guest 33');
  await viewport.evaluate((el) => (el.scrollTop = el.scrollHeight));
  const scrolled = await viewport.evaluate((el) => el.scrollTop);
  expect(scrolled).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Toggle second table' }).click();
  await expect(page.locator('.second-table')).toBeVisible();
  await expect(viewport).toHaveJSProperty('scrollTop', scrolled);
  await expect(json).toContainText('Guest 33');

  await page.getByRole('button', { name: 'Shorter result' }).click();
  await expect(table.getByRole('cell', { name: /Member 0/ })).toBeInViewport();
  await expect(viewport).toHaveJSProperty('scrollTop', 0);
  await expect(json).toContainText('Member 0');
  expect(await page.pageErrors()).toEqual([]);
});

test('connects each page-size label to its own table on small screens', async ({ page }) => {
  await page.setViewportSize({ width: 680, height: 900 });
  await page.goto('/?rows');
  await page.getByRole('button', { name: 'Toggle second table' }).click();
  const first = page.locator('.embedded-table');
  const second = page.locator('.second-table');
  const size = second.getByRole('combobox', { name: /Rows per page/ });
  await second.getByText(/Rows per page/).click();
  await expect(size).toBeFocused();
  await size.selectOption('5');
  await expect(second.locator('tbody tr')).toHaveCount(5);
  await expect(first.locator('tbody tr')).toHaveCount(10);
  await expect(first.getByRole('combobox', { name: /Rows per page/ })).toHaveValue('10');
});

async function nodePoint(canvas: Locator, color: string) {
  const point = await paintedColor(canvas, color);
  // Require enough solid pixels for a node about 20 px across.
  expect(point?.count ?? 0).toBeGreaterThan(300);
  return point!;
}

async function selectPerson(view: Locator, name: string) {
  const canvas = view.locator('.force-graph-container > canvas');
  // The graph is still moving while the initial layout and hit-testing canvas settle.
  await expect(async () => {
    const point = await nodePoint(canvas, '#8accff');
    await view.page().mouse.click(point.x, point.y);
    await expect(view.locator('pre')).toContainText(name, { timeout: 750 });
  }).toPass({ timeout: 10000 });
}

test('fits a graph mounted in a hidden panel when it first becomes visible', async ({ page }) => {
  await page.clock.install();
  await page.goto('/?graphs');
  const view = page.locator('.primary');
  await expect(view.locator('canvas')).toBeVisible();
  const hidden = await page.addStyleTag({ content: '.graphs { display: none }' });
  await page.getByRole('button', { name: 'Replace graph' }).click();
  // Let the initial layout and zoom finish while the host still has zero size.
  await page.clock.runFor(2500);
  await hidden.evaluate((style) => style.parentNode!.removeChild(style));
  await selectPerson(view, 'Bob');
  expect(await page.pageErrors()).toEqual([]);
});

test('draws and selects graph entities without a service and refits a narrow host', async ({ page }) => {
  await page.goto('/?graphs');
  const view = page.locator('.primary');
  const canvas = view.locator('.force-graph-container > canvas');
  await expect(canvas).toBeVisible();
  await expectContained(view, 420);
  await expect.poll(async () => (await paintedColor(canvas, '#78b8a3'))?.count ?? 0).toBeGreaterThan(6);
  await view.evaluate((el) => el.style.setProperty('width', '320px'));
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeLessThanOrEqual(320);
  await expectContained(view, 420);
  const minimap = view.getByRole('button', { name: 'Minimap', exact: true });
  await minimap.click();
  await expect(canvas.nth(1)).toBeInViewport({ ratio: 1 });
  await minimap.click();
  await expect(canvas).toHaveCount(1);
  const toggle = view.getByRole('button', { name: 'Style', exact: true });
  await toggle.click();
  await expect(view.getByTitle('WorksAt')).toBeInViewport({ ratio: 1 });
  await expect(toggle).toBeInViewport({ ratio: 1 });
  await toggle.click();
  await expect(view.getByTitle('WorksAt')).not.toBeInViewport();
  await selectPerson(view, 'Alice');
  const preview = view.locator('pre');
  const scroll = preview.locator('..');
  await scroll.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await expect.poll(() => scroll.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await expect(async () => {
    const [person, company] = await Promise.all([nodePoint(canvas, '#8accff'), nodePoint(canvas, '#78b8a3')]);
    await page.mouse.click((person.x + company.x) / 2, (person.y + company.y) / 2);
    await expect(preview).toContainText('WorksAt', { timeout: 750 });
  }).toPass({ timeout: 5000 });
  await expect(scroll).toHaveJSProperty('scrollLeft', 0);
  await expect(preview).toHaveText(/^\{"type":"WorksAt"/);
  await expect(preview.getByText('"WorksAt"', { exact: true })).toBeInViewport({ ratio: 1 });
  await selectPerson(view, 'Alice');
  await page.getByRole('button', { name: 'Replace graph' }).click();
  await expect(view.locator('pre')).toHaveCount(0);
  await selectPerson(view, 'Bob');
  await page.getByRole('button', { name: 'Clear graph' }).click();
  await expect(view.getByText('No data to display')).toBeVisible();
  await expect(canvas).toHaveCount(0);
  expect(await page.pageErrors()).toEqual([]);
});

test('limits nodes per instance and keeps the other graph interactive across unmounts', async ({ page }) => {
  await page.goto('/?graphs');
  const primary = page.locator('.primary');
  const limited = page.locator('.limited');
  await limited.getByRole('button', { name: 'Style', exact: true }).click();
  await expect(limited.getByTitle('Person')).toBeInViewport();
  await expect(limited.getByTitle('Company')).toHaveCount(0);
  await expect(limited.getByTitle('WorksAt')).toHaveCount(0);
  const styles = primary.getByRole('button', { name: 'Style', exact: true });
  await styles.click();
  await limited.getByRole('radio', { name: 'Node Type' }).check();
  await expect(primary.getByRole('radio', { name: 'All', exact: true })).toBeChecked();
  await styles.click();
  await limited.getByTitle('Person').click();
  await expect(limited.locator('pre')).toContainText('Alice');
  await expect(primary.locator('pre')).toHaveCount(0);
  const toggle = page.getByRole('button', { name: 'Toggle second graph' });
  await toggle.click();
  await expect(limited).toHaveCount(0);
  await selectPerson(primary, 'Alice');
  await toggle.click();
  await expect(limited.locator('.force-graph-container > canvas')).toBeVisible();
  await expect(limited.locator('pre')).toHaveCount(0);
  await expect(primary.locator('pre')).toContainText('Alice');
  expect(await page.pageErrors()).toEqual([]);
});
