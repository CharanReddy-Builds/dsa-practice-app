import {
  clearE2EDb,
  seedBaselineData,
  seedXssTestData,
} from './helpers/seedTestDb.js';
import { test, expect } from './helpers/strictTest.js';

test.describe('Stage 7D — Frontend Chaos, Stored XSS Execution, Empty DB & Double-Submit Guard', () => {
  test('renders XSS payloads safely as text across all 5 routes, Playbook drawer, and Blog reader without executing JS', async ({
    strictPage,
    request,
  }) => {
    await seedXssTestData(request);
    const { page } = strictPage;

    const assertNoXss = async (locationLabel) => {
      const xssVal = await page.evaluate(() => window.__xssFired);
      expect(xssVal, `XSS executed at ${locationLabel}`).toBeUndefined();
    };

    // 1. Today Queue (/)
    await page.goto('/');
    await expect(page.getByText(/XSS Trap/)).toBeVisible();
    await assertNoXss('/');

    // 2. Roadmap (/roadmap) + open Playbook drawer
    await page.getByRole('link', { name: 'Roadmap' }).click();
    await expect(page).toHaveURL(/\/roadmap$/);
    await page.getByRole('button', { name: 'Open Playbook' }).first().click();
    await expect(page.getByText(/Intuition <img src=x/)).toBeVisible();
    await assertNoXss('/roadmap (Playbook drawer)');
    await page.getByRole('button', { name: 'Close playbook drawer' }).click();

    // 3. Revisions & History (/history) — both tabs
    await page.getByRole('link', { name: 'Revisions & History' }).click();
    await expect(page).toHaveURL(/\/history$/);
    await expect(page.getByText(/XSS Trap/)).toBeVisible();
    await assertNoXss('/history (schedule)');
    await page.getByRole('button', { name: /Attempt History/ }).click();
    await expect(page.getByText(/XSS Trap/)).toBeVisible();
    await assertNoXss('/history (attempts)');

    // 4. Mistake Blogs (/blogs) + detail reader + raw .md toggle
    await page.getByRole('link', { name: 'Mistake Blogs' }).click();
    await expect(page).toHaveURL(/\/blogs$/);
    await expect(page.getByText(/Stuck on <img src=x/)).toBeVisible();
    await page.getByRole('button', { name: 'View Raw .md' }).click();
    await expect(page.locator('pre')).toContainText('<script>window.__xssFired=true</script>');
    await assertNoXss('/blogs (reader + raw md)');

    // 5. Weekly Review (/weekly) — Drill + Digest (rules & patterns tabs) + Weakest 2
    await page.getByRole('link', { name: 'Weekly Review' }).click();
    await expect(page).toHaveURL(/\/weekly$/);
    await expect(page.getByRole('heading', { name: 'Weekly Revision Studio' })).toBeVisible();
    await expect(page.getByText(/Rule <script>/)).toBeVisible();
    await page.getByRole('button', { name: /Patterns Touched This Week/ }).click();
    await expect(page.getByText(/Intuition <img src=x/)).toBeVisible();
    await assertNoXss('/weekly');
  });

  test('handles completely empty database gracefully across all 5 pages with zero errors', async ({
    strictPage,
  }) => {
    await clearE2EDb();
    const { page } = strictPage;

    // 1. /
    await page.goto('/');
    await expect(
      page.getByText(/No problems available in today's queue/)
    ).toBeVisible();

    // 2. /roadmap
    await page.getByRole('link', { name: 'Roadmap' }).click();
    await expect(page.getByText('No topics in this track yet.')).toBeVisible();

    // 3. /history
    await page.getByRole('link', { name: 'Revisions & History' }).click();
    await expect(
      page.getByText('No problems scheduled for revision yet')
    ).toBeVisible();
    await page.getByRole('button', { name: /Attempt History/ }).click();
    await expect(page.getByText('No attempt logs yet')).toBeVisible();

    // 4. /blogs
    await page.getByRole('link', { name: 'Mistake Blogs' }).click();
    await expect(page.getByText('No mistake blogs logged yet')).toBeVisible();

    // 5. /weekly
    await page.getByRole('link', { name: 'Weekly Review' }).click();
    await expect(
      page.getByText('No solved problems available to drill yet.')
    ).toBeVisible();
    await expect(
      page.getByText('No mistake lessons logged in the last 7 days.')
    ).toBeVisible();
  });

  test('renders visible error alert and Retry button when /api/today fails with 500', async ({
    page,
  }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.route('**/api/today', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Simulated DB failure' }),
      });
    });

    await page.goto('/');
    await expect(page.getByText('Simulated DB failure')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    await expect(page.getByText('0 / 3 Completed Today')).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test('disables AttemptModal submit button while in flight to block rapid double-click duplicates', async ({
    strictPage,
  }) => {
    await seedBaselineData();
    const { page } = strictPage;

    let postCount = 0;
    await page.route('**/api/attempt', async (route) => {
      if (route.request().method() === 'POST') {
        postCount++;
        await new Promise((resolve) => setTimeout(resolve, 400));
        await route.continue();
      } else {
        await route.continue();
      }
    });

    await page.goto('/');

    // Learn both unlearned patterns first so we can log a Slot cleanly
    const learnBtn = page.getByRole('button', { name: 'Mark Pattern Learned' }).first();
    await expect(learnBtn).toBeVisible();
    await page.getByRole('button', { name: 'Log Attempt' }).first().click();

    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Time Taken (mins)').fill('25');

    const submitBtn = dialog.getByRole('button', { name: /Save Attempt & Schedule/ });

    // Trigger click, verify button disables immediately while in flight, and
    // verify even a programmatic form requestSubmit while in flight fires only 1 POST.
    await submitBtn.click();
    await expect(submitBtn).toBeDisabled();
    await dialog.locator('form').evaluate((form) => form.requestSubmit());

    await expect(dialog.getByText('Attempt Recorded')).toBeVisible();
    expect(postCount).toBe(1);
  });
});
