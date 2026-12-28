import { expect, test, type Locator } from '@playwright/test';

async function expectFittedPlan(host: Locator) {
  const node = host.locator('.react-flow__node').filter({ hasText: 'NodeScan' });
  await expect(node).toBeVisible();
  // PROFILE fits the whole group, including the space around its operator.
  await expect
    .poll(() =>
      host.locator('.react-flow__node-group').evaluate((element) => {
        const group = element.getBoundingClientRect();
        const canvas = element.closest('.react-flow')!.getBoundingClientRect();
        return Math.abs(group.x + group.width / 2 - (canvas.x + canvas.width / 2));
      })
    )
    .toBeLessThan(2);
  await expect(node).toBeInViewport({ ratio: 1 });
  expect(await host.evaluate((el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight])).toEqual([
    0, 0,
  ]);
  return node;
}

test('honors a host CSS class and stays inside the specified box without CssBaseline', async ({ page }) => {
  await page.goto('/');
  const host = page.locator('.embedded-plan');
  await expect(host).toHaveCSS('height', '480px');
  await expect(host.getByRole('application')).toBeVisible();
  await expectFittedPlan(host);
  await expect(host.getByRole('button', { name: 'Plan details' })).toHaveAttribute('aria-expanded', 'true');
  await expect(host.getByText('Total time')).toBeInViewport();
});

test('uses the parent height and starts collapsed when mounted in a narrow container', async ({ page }) => {
  await page.setViewportSize({ width: 336, height: 640 });
  await page.goto('/');
  const host = page.locator('.embedded-plan');
  await expect(host).toHaveCSS('width', '320px');
  await expect(host).toHaveCSS('height', '360px');
  await expectFittedPlan(host);
  const toggle = host.getByRole('button', { name: 'Plan details' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeInViewport({ ratio: 1 });
  await toggle.press('Enter');
  await expect(host.getByText('Total time')).toBeInViewport({ ratio: 1 });
  await expect(toggle).toBeInViewport({ ratio: 1 });
  await toggle.press('Space');
  await expect(host.getByText('Total time')).not.toBeInViewport();
});

test('keeps the plan and drawer accessible in a narrow host on a wide page', async ({ page }) => {
  await page.goto('/');
  const host = page.locator('.embedded-plan');
  const toggle = host.getByRole('button', { name: 'Plan details' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expectFittedPlan(host);
  const parent = page.getByRole('main');
  await parent.evaluate((el) => el.style.setProperty('width', '320px'));
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const node = await expectFittedPlan(host);
  await node.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(host.getByText('Scan Person')).toBeInViewport({ ratio: 1 });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(host.getByText('Scan Person')).not.toBeInViewport();
  await toggle.click();
  await expect(host.getByText('Scan Person')).toBeInViewport({ ratio: 1 });
  await toggle.click();
  await expect(host.getByText('Scan Person')).not.toBeInViewport();
  // Closing the drawer keeps the operator selected. Clicking it again must reopen its details.
  await node.click();
  await expect(host.getByText('Scan Person')).toBeInViewport({ ratio: 1 });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await parent.evaluate((el) => el.style.removeProperty('width'));
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expectFittedPlan(host);
});

test('follows host theme, locale and empty state without resetting the selected operator', async ({ page }) => {
  await page.goto('/');
  const host = page.locator('.embedded-plan');
  const node = await expectFittedPlan(host);
  const canvas = host.locator(':scope > div');
  const background = await canvas.evaluate((element) => getComputedStyle(element).backgroundColor);
  await host.getByRole('button', { name: 'Memory' }).click();
  await expect(host.locator('.stat-value')).toContainText('KB');
  await node.click();
  await page.getByRole('button', { name: 'Theme' }).click();
  await expect(canvas).not.toHaveCSS('background-color', background);
  await page.getByRole('button', { name: 'Language' }).click();
  await expect(host.getByRole('button', { name: '执行计划详情' })).toBeVisible();
  await expect(host.getByText('Scan Person')).toBeVisible();
  await page.getByRole('button', { name: 'Toggle data' }).click();
  await expect(host.getByText('暂无计划信息')).toBeVisible();
  await page.getByRole('button', { name: 'Language' }).click();
  await expect(host.getByText('No plan information available')).toBeVisible();
});

test('zooms the plan and toggles the minimap', async ({ page }) => {
  await page.goto('/');
  const host = page.locator('.embedded-plan');
  const node = await expectFittedPlan(host);
  const width = () => node.evaluate((element) => element.getBoundingClientRect().width);
  // The group can be centered while fitView is still scaling the node.
  await expect
    .poll(() =>
      node.evaluate(async (element) => {
        const nextWidth = () =>
          new Promise<number>((resolve) => requestAnimationFrame(() => resolve(element.getBoundingClientRect().width)));
        const first = await nextWidth();
        return first > 0 && (await nextWidth()) === first && (await nextWidth()) === first;
      })
    )
    .toBe(true);
  const original = await width();
  await host.getByRole('button', { name: 'Zoom In' }).click();
  await expect.poll(width).toBeGreaterThan(original);
  await host.getByRole('button', { name: 'Zoom Out' }).click();
  await expect.poll(width).toBeCloseTo(original, 0);
  await host.getByRole('button', { name: 'Show MiniMap' }).click();
  const map = host.locator('.react-flow__minimap');
  await expect(map.locator('.react-flow__minimap-node').first()).toBeVisible();
  await host.getByRole('button', { name: 'Hide MiniMap' }).click();
  await expect(map).toHaveCount(0);
});
