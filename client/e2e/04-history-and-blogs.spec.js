import { seedHistoryAndWeeklyData } from './helpers/seedTestDb.js';
import { test, expect } from './helpers/strictTest.js';

test.describe('Stage 7C — 04 Revisions & History Dashboard + Mistake Blogs Reader', () => {
  test.beforeEach(async ({ request }) => {
    await seedHistoryAndWeeklyData(request);
  });

  test('verifies KPIs, revision filters, row re-attempt, history View Note -> and blogs filtering', async ({
    strictPage,
  }) => {
    const { page } = strictPage;
    await page.goto('/');

    await page.getByRole('link', { name: 'Revisions & History' }).click();
    await expect(page).toHaveURL(/\/history$/);

    // 1. Verify KPI cards
    const kpiGrid = page.locator('section').first();
    await expect(kpiGrid.getByText('Total Solved')).toBeVisible();
    await expect(kpiGrid.locator('div', { hasText: 'Total Solved' }).getByText('3', { exact: true })).toBeVisible();
    await expect(kpiGrid.locator('div', { hasText: 'Due for Revision' }).getByText('1', { exact: true })).toBeVisible();
    await expect(kpiGrid.locator('div', { hasText: 'Weak / Learning' }).getByText('1', { exact: true })).toBeVisible();
    await expect(kpiGrid.locator('div', { hasText: 'Mastered' }).getByText('1', { exact: true })).toBeVisible();
    await expect(kpiGrid.getByText('1 / 4')).toBeVisible();

    // 2. Revision Schedule filter pills
    const table = page.locator('table');
    await expect(table.locator('tbody tr')).toHaveCount(3);

    await page.getByRole('button', { name: /^Due Now/ }).click();
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await expect(table.getByText('Daily Temperatures')).toBeVisible();

    await page.getByRole('button', { name: /^Learning/ }).click();
    await expect(table.locator('tbody tr')).toHaveCount(1);

    await page.getByRole('button', { name: /^Review/ }).click();
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await expect(table.getByText('Valid Parentheses')).toBeVisible();

    await page.getByRole('button', { name: /^Mastered/ }).click();
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await expect(table.getByText('Subarray Sum Equals K')).toBeVisible();

    await page.getByRole('button', { name: /^All/ }).click();
    await expect(table.locator('tbody tr')).toHaveCount(3);

    // 3. Re-attempt Daily Temperatures cleanly -> moves out of Due Now into In 3 days
    const dailyRow = table.locator('tbody tr', { hasText: 'Daily Temperatures' });
    await dailyRow.getByRole('button', { name: 'Re-attempt' }).click();

    const modal = page.getByRole('dialog');
    await modal.locator('#timeTakenMinutes').fill('18');
    await modal.getByRole('button', { name: /Good/i }).click();
    await modal.getByRole('button', { name: 'Save Attempt & Schedule' }).click();
    await expect(modal.getByText('Attempt Recorded')).toBeVisible();
    await modal.getByRole('button', { name: 'Done' }).click();

    await expect(dailyRow.getByText(/In \d+ days/)).toBeVisible();
    await expect(kpiGrid.locator('div', { hasText: 'Due for Revision' }).getByText('0', { exact: true })).toBeVisible();

    // 4. Switch to Attempt History and follow View Note -> to /blogs
    await page.getByRole('button', { name: /Attempt History/ }).click();
    const firstLogCard = page.locator('article', { hasText: 'Valid Parentheses' }).first();
    await expect(firstLogCard.getByText('Pattern Guess: Correct')).toBeVisible();
    await firstLogCard.getByRole('link', { name: /View Note/ }).click();

    await expect(page).toHaveURL(/\/blogs\?attemptId=/);
    await expect(page.getByRole('heading', { name: 'Mistake & Lesson Blogs' })).toBeVisible();

    // Detail reader checks (scoped to right detail pane)
    const detailPane = page.locator('.lg\\:col-span-7');
    await expect(detailPane.getByText('Rule to Remember')).toBeVisible();
    await expect(
      detailPane.getByText('Verify stack is non-empty before popping closing brackets.')
    ).toBeVisible();
    await expect(detailPane.getByText('Where I Got Stuck')).toBeVisible();
    await expect(detailPane.getByText('The Pattern Signal')).toBeVisible();
    await expect(detailPane.getByText(/mistake-blogs\/.*\.md/)).toBeVisible();

    // 5. Filter controls on /blogs
    await page.getByLabel('Filter by topic').selectOption('Stack & Queue');
    await page.getByLabel('Filter by pattern').selectOption('Monotonic Stack');
    await expect(page.getByText('1 note shown')).toBeVisible();
    await expect(
      detailPane.getByText('Store array indices on a decreasing monotonic stack.')
    ).toBeVisible();

    await page.getByRole('button', { name: 'Reset filters' }).click();
    await expect(page.getByText('2 notes shown')).toBeVisible();

    await page
      .getByPlaceholder('Search problem, stuck point, signal, or rule...')
      .fill('closing brackets');
    await expect(page.getByText('1 note shown')).toBeVisible();

    await page.getByRole('button', { name: 'Hard', exact: true }).click();
    await expect(page.getByText('No notes match your current filters')).toBeVisible();
  });
});
