import { expect, test, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

test('serves the production assets and renders the login form', async ({ page, baseURL }) => {
  const responses = new Map<string, Response>();
  page.on('response', (response) => responses.set(response.url(), response));

  const login = await page.goto('login');
  expect(login?.status()).toBe(200);
  await expect(page).toHaveURL(new URL('login', baseURL).href);
  expect(await page.evaluate(() => document.baseURI)).toBe(baseURL);

  const entry = await page.locator('script[type="module"][src]').evaluate((el: HTMLScriptElement) => el.src);
  const stylesheet = await page
    .locator('link[rel="stylesheet"]')
    .first()
    .evaluate((el: HTMLLinkElement) => el.href);
  const assetsURL = new URL('assets/', baseURL);
  const stagedAssets = path.join(__dirname, '../../apps/server/assets/public/assets');
  for (const [url, mime] of [
    [entry, /javascript/],
    [stylesheet, /text\/css/],
  ] as const) {
    expect(url.startsWith(assetsURL.href), url).toBe(true);
    const response = responses.get(url);
    expect(response?.status(), url).toBe(200);
    expect(response?.headers()['content-type'], url).toMatch(mime);
    const filename = decodeURIComponent(new URL(url).pathname.slice(assetsURL.pathname.length));
    const staged = await readFile(path.join(stagedAssets, filename));
    expect((await response!.body()).equals(staged), url).toBe(true);
  }
  await expect(page.locator('input[name=address]')).toBeVisible();
  await expect(page.locator('input[name=password]')).toBeVisible();
});
