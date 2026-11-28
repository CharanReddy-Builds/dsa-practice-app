import { seedBaselineData } from './helpers/seedTestDb.js';
import { test, expect } from './helpers/strictTest.js';

test.describe('Stage 7C — 01 Today Queue & Refresh Persistence', () => {
  test.beforeEach(async () => {
    await seedBaselineData();
  });

  test('completes full 3-slot daily loop with pattern gating, attempt modal, and refresh persistence', async ({
    strictPage,
  }) => {
    const { page } = strictPage;
    await page.goto('/');

    // 1. Initial 0 / 3 and 3 problem cards visible
    await expect(page.getByText('0 / 3 Completed Today')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Daily Temperatures' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Valid Parentheses' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Subarray Sum Equals K' })).toBeVisible();

    // 2. Learn First concept banner appears and persists after marking learned + reload
    const learnBanner = page.locator('section', { hasText: 'Learn First' });
    await expect(learnBanner).toBeVisible();
    await expect(learnBanner.getByRole('heading', { name: 'Monotonic Stack' })).toBeVisible();

    const monoConceptCard = learnBanner.locator('div.flex-col', {
      has: page.getByRole('heading', { name: 'Monotonic Stack' }),
    }).first();
    await monoConceptCard.getByRole('button', { name: 'Mark Pattern Learned' }).click();

    await expect(learnBanner.getByRole('heading', { name: 'Monotonic Stack' })).toHaveCount(0);
    await page.reload();
    await expect(
      page
        .locator('section', { hasText: 'Learn First' })
        .getByRole('heading', { name: 'Monotonic Stack' })
    ).toHaveCount(0);

    // Also clear second unlearned concept (Stack Basics)
    await page
      .locator('section', { hasText: 'Learn First' })
      .getByRole('button', { name: 'Mark Pattern Learned' })
      .click();
    await expect(page.locator('section', { hasText: 'Learn First' })).toHaveCount(0);

    // 3. Blind pattern gate hides actual pattern before guessing, then reveals after submit
    const dailyTempsCard = page.locator('article', { hasText: 'Daily Temperatures' });
    await expect(dailyTempsCard.getByText('Monotonic Stack')).toHaveCount(0);

    await dailyTempsCard
      .getByPlaceholder('Search or pick a pattern...')
      .fill('Monotonic Stack');
    await dailyTempsCard.getByRole('button', { name: 'Guess & Reveal' }).click();
    await expect(dailyTempsCard.getByText('Correct!')).toBeVisible();
    await expect(dailyTempsCard.getByText('Pattern: Monotonic Stack')).toBeVisible();

    // 4. Log Attempt 1 (Hard, 40m -> Mistake Blog auto-expanded)
    await dailyTempsCard.getByRole('button', { name: 'Log Attempt' }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();

    await modal.locator('#timeTakenMinutes').fill('40');
    await modal.getByRole('button', { name: /Hard/i }).click();

    await expect(modal.locator('#whereStuck')).toBeVisible();
    await modal.locator('#whereStuck').fill('Missed index check while popping.');
    await modal.locator('#patternSignal').fill('Next warmer day requires monotonic stack.');
    await modal.locator('#ruleToRemember').fill('Push indices instead of raw values.');

    await modal.getByRole('button', { name: 'Save Attempt & Schedule' }).click();
    await expect(modal.getByText('Attempt Recorded')).toBeVisible();
    await expect(modal.getByText(/Scheduled back in \d+ days/)).toBeVisible();
    await expect(modal.getByText('Mistake Blog saved:')).toBeVisible();

    await modal.getByRole('button', { name: 'Done' }).click();
    await expect(modal).toHaveCount(0);

    // 5. Verify live 1 / 3 counter + persistence across hard browser reload
    await expect(page.getByText('1 / 3 Completed Today')).toBeVisible();
    await expect(dailyTempsCard.getByText('Logged Today')).toBeVisible();

    await page.reload();
    await expect(page.getByText('1 / 3 Completed Today')).toBeVisible();
    await expect(
      page.locator('article', { hasText: 'Daily Temperatures' }).getByText('Logged Today')
    ).toBeVisible();

    // 6. Complete 2nd card -> reload and verify 2 / 3 completed + 3rd unfinished card stays pinned!
    const validParensCard = page.locator('article', { hasText: 'Valid Parentheses' });
    await validParensCard.getByRole('button', { name: 'Log Attempt' }).click();
    await page.locator('#timeTakenMinutes').fill('15');
    await page.getByRole('button', { name: /Good/i }).click();
    await page.getByRole('button', { name: 'Save Attempt & Schedule' }).click();
    await page.getByRole('button', { name: 'Done' }).click();

    await page.reload();
    await expect(page.getByText('2 / 3 Completed Today')).toBeVisible();
    const subarrayCard = page.locator('article', { hasText: 'Subarray Sum Equals K' });
    await expect(subarrayCard).toBeVisible();
    await expect(subarrayCard.getByText('Logged Today')).toHaveCount(0);

    // Complete 3rd card -> 3 / 3 Done for Today banner
    await subarrayCard.getByPlaceholder('Search or pick a pattern...').fill('Sliding Window');
    await subarrayCard.getByRole('button', { name: 'Guess & Reveal' }).click();
    await expect(subarrayCard.getByText('Missed')).toBeVisible();
    await subarrayCard.getByRole('button', { name: 'Log Attempt' }).click();
    await page.locator('#timeTakenMinutes').fill('10');
    await page.getByRole('button', { name: /Easy/i }).click();
    await page.getByRole('button', { name: 'Save Attempt & Schedule' }).click();
    await page.getByRole('button', { name: 'Done' }).click();

    await expect(page.getByText('3 / 3 Completed Today')).toBeVisible();
    await expect(page.getByText(/3\/3 Complete — Done for Today/i)).toBeVisible();
  });
});
