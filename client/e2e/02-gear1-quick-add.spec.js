import { seedBaselineData } from './helpers/seedTestDb.js';
import { test, expect } from './helpers/strictTest.js';

test.describe('Stage 7C — 02 Gear 1 Quick-Add & Duplicate Guard', () => {
  test.beforeEach(async () => {
    await seedBaselineData();
  });

  test('adds a Gear 1 problem from navbar modal and gracefully blocks duplicate URLs (409)', async ({
    strictPage,
  }) => {
    const { page } = strictPage;
    await page.goto('/');

    // 1. Open Add Gear 1 modal and create a valid problem
    await page.getByRole('button', { name: 'Add Gear 1' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Quick-Add Gear 1 Problem')).toBeVisible();

    const testUrl = 'https://leetcode.com/problems/next-greater-element-i';
    await dialog.locator('#gear1-title').fill('Next Greater Element I');
    await dialog.locator('#gear1-url').fill(testUrl);
    await dialog.locator('#gear1-topic').fill('Stack & Queue');
    await dialog.locator('#gear1-pattern').fill('Monotonic Stack');
    await dialog.getByRole('button', { name: 'Live Class' }).click();
    await dialog.getByRole('button', { name: 'Add Gear 1' }).click();

    // Modal closes cleanly and existing pinned Gear 2 cards + Learn First concepts remain intact
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Daily Temperatures' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Valid Parentheses' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Subarray Sum Equals K' })).toBeVisible();
    await expect(
      page.locator('section', { hasText: 'Learn First' }).getByRole('heading', { name: 'Monotonic Stack' })
    ).toBeVisible();

    // 2. Re-open and attempt duplicate submission (trailing slash variant) -> inline 409 error
    strictPage.allowConsoleError(/status of 409/);
    await page.getByRole('button', { name: 'Add Gear 1' }).click();
    const dupDialog = page.getByRole('dialog');

    await dupDialog.locator('#gear1-title').fill('Next Greater Element I Duplicate');
    await dupDialog.locator('#gear1-url').fill(`${testUrl}/`);
    await dupDialog.locator('#gear1-topic').fill('Stack & Queue');
    await dupDialog.locator('#gear1-pattern').fill('Monotonic Stack');
    await dupDialog.getByRole('button', { name: 'Add Gear 1' }).click();

    await expect(
      dupDialog.getByText(/This URL already exists in your sheet/i)
    ).toBeVisible();
    await expect(dupDialog).toBeVisible();

    await dupDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dupDialog).toHaveCount(0);
  });
});
