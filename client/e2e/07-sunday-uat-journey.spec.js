import { seedSevenDayUatData } from './helpers/seedTestDb.js';
import { test, expect } from './helpers/strictTest.js';

const PATTERN_BY_TITLE = {
  'Daily Temperatures': 'Monotonic Stack',
  'Minimum Window Substring': 'Sliding Window',
  'Subarray Sum Equals K': 'Prefix Sum',
};

test.describe('Stage 7E — Sunday Weekly Consolidation UAT Journey', () => {
  test('student completes full 3-step Sunday Weekly Consolidation in Chromium and sees completion banner', async ({
    strictPage,
    request,
  }) => {
    await seedSevenDayUatData(request);
    const { page } = strictPage;

    await page.goto('/weekly');
    await expect(
      page.getByRole('heading', { name: 'Weekly Revision Studio' })
    ).toBeVisible();

    // 1. Step 1: Complete every card in Blind Pattern Drill & verify live score
    const drillSection = page.locator('section', { hasText: 'Blind Pattern Drill' });
    const cards = drillSection.locator('div.flex-col', { hasText: /Card \d+ of 3/ });
    await expect(cards).toHaveCount(3);

    for (let i = 0; i < 3; i++) {
      const card = cards.nth(i);
      const title = (await card.locator('h3').textContent()).trim();
      const pattern = PATTERN_BY_TITLE[title];
      expect(pattern, `Missing expected pattern mapping for ${title}`).toBeTruthy();

      await card.getByPlaceholder('Search or pick a pattern...').fill(pattern);
      await card.getByRole('button', { name: 'Check Pattern' }).click();
    }

    await expect(drillSection.getByText('Score: 3 / 3')).toBeVisible();
    await expect(drillSection.getByText('Round #1')).toBeVisible();

    // 2. Step 2: Mark all 3 Mistake Rules Reviewed ✓, then inspect Patterns Touched Java template
    const digestSection = page.locator('section', {
      hasText: 'Patterns & Mistake Lessons Digest',
    });
    const ruleArticles = digestSection.locator('article');
    await expect(ruleArticles).toHaveCount(3);

    for (let i = 0; i < 3; i++) {
      await ruleArticles
        .nth(i)
        .getByRole('button', { name: 'Mark Reviewed' })
        .click();
      await expect(
        ruleArticles.nth(i).getByRole('button', { name: 'Reviewed ✓' })
      ).toBeVisible();
    }

    await digestSection
      .getByRole('button', { name: /Patterns Touched This Week/ })
      .click();
    await expect(
      digestSection.getByText(/Deque<Integer> st = new ArrayDeque<>/)
    ).toBeVisible();

    // 3. Step 3: Re-Attempt both flagged weakest problems (Again/Hard) via AttemptModal
    const step3Section = page.locator('section', {
      hasText: 'Re-Solve Your Weakest 2 Problems',
    });
    for (let i = 0; i < 2; i++) {
      const reattemptBtn = step3Section
        .getByRole('button', { name: 'Re-Attempt Now' })
        .nth(i);
      await reattemptBtn.click();

      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Time Taken (mins)').fill('18');
      await dialog.getByRole('button', { name: /Good/ }).click();
      await dialog.getByRole('button', { name: /Save Attempt & Schedule/ }).click();
      await expect(dialog.getByText('Attempt Recorded')).toBeVisible();
      await dialog.getByRole('button', { name: 'Done' }).click();
    }

    await expect(step3Section.getByText('Re-attempted ✓')).toHaveCount(2);

    // 4. Final UAT Sign-off: Weekly Consolidation Complete banner visible
    await expect(
      page.getByRole('heading', {
        name: /Weekly Consolidation Complete/,
      })
    ).toBeVisible();
  });
});
