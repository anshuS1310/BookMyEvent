import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const screenshots = resolve(process.cwd(), '../../docs/screenshots');

test('an admin creates an event, a new user books and cancels it', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'Full workflow is covered on desktop.');
  await mkdir(screenshots, { recursive: true });
  const unique = Date.now().toString(36).toUpperCase();
  const eventName = `A Night to Remember ${unique}`;

  await page.goto('/login');
  await page.screenshot({ path: resolve(screenshots, 'login-desktop.jpg'), type: 'jpeg', quality: 78, fullPage: true });
  await page.getByLabel('Email address').fill('admin@evc.demo');
  await page.getByLabel('Password', { exact: true }).fill('DemoAdmin123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Events worth showing up for/ })).toBeVisible();
  await page.getByRole('link', { name: 'Admin' }).click();
  await page.getByRole('button', { name: 'Create event' }).first().click();
  await page.getByLabel('Event code').fill(`EVC-E2E-${unique}`);
  await page.getByLabel('Event name').fill(eventName);
  await page.getByLabel('Venue').fill('The EVC Test Hall');
  await page.getByLabel('Date & time').fill(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 16));
  await page.getByLabel('Ticket price (₹)').fill('19.99');
  await page.getByLabel('Available seats').fill('5');
  await page.getByRole('dialog').getByRole('button', { name: 'Create event' }).click();
  await expect(page.getByRole('heading', { name: eventName })).toBeVisible();
  await expect(page.getByText('Event created. Let the good times begin!')).toBeHidden();
  await page.screenshot({ path: resolve(screenshots, 'admin-desktop.jpg'), type: 'jpeg', quality: 78, fullPage: true });

  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill('EVC Browser Tester');
  await page.getByLabel('Email address').fill(`browser-${unique.toLowerCase()}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('BrowserTest123!');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: /Events worth showing up for/ })).toBeVisible();
  await expect(page.getByRole('article').first()).toBeVisible();
  await page.screenshot({ path: resolve(screenshots, 'events-desktop.jpg'), type: 'jpeg', quality: 78, fullPage: true });
  await page.getByLabel('Search event name').fill(eventName);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: eventName }) });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Book tickets' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add ticket' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByText('Booking confirmed!')).toBeVisible();
  await page.getByRole('link', { name: 'My bookings' }).click();
  await expect(page.getByRole('heading', { name: eventName })).toBeVisible();
  await page.screenshot({ path: resolve(screenshots, 'bookings-desktop.jpg'), type: 'jpeg', quality: 78, fullPage: true });
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yes, cancel' }).click();
  await expect(page.getByText('× Cancelled')).toBeVisible();
});

test('mobile login and event browsing fit a narrow viewport', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-chromium', 'Mobile layout is covered on mobile.');
  await mkdir(screenshots, { recursive: true });
  await page.goto('/login');
  await page.screenshot({ path: resolve(screenshots, 'login-mobile.jpg'), type: 'jpeg', quality: 76, fullPage: true });
  await page.getByLabel('Email address').fill('user@evc.demo');
  await page.getByLabel('Password', { exact: true }).fill('DemoUser123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Events worth showing up for/ })).toBeVisible();
  await expect(page.getByRole('article').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: resolve(screenshots, 'events-mobile.jpg'), type: 'jpeg', quality: 76, fullPage: true });
});
