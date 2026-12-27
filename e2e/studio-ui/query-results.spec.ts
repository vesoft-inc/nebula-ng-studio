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

async function selectPerson(view: Locator, name: string) {
  const canvas = view.locator('.force-graph-container > canvas');
  // The graph is still moving while the initial layout and hit-testing canvas settle.
  await expect(async () => {
    const point = await paintedColor(canvas, '#8accff');
    expect(point?.count ?? 0).toBeGreaterThan(6);
    await view.page().mouse.click(point!.x, point!.y);
    await expect(view.locator('pre')).toContainText(name, { timeout: 750 });
  }).toPass({ timeout: 10000 });
}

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
