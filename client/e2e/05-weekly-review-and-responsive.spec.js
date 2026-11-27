import { seedHistoryAndWeeklyData } from './helpers/seedTestDb.js';
import { test, expect } from './helpers/strictTest.js';

test.describe('Stage 7C — 05 Weekly Review Studio & Mobile Responsive Checks', () => {
  test.beforeEach(async ({ request }) => {
    await seedHistoryAndWeeklyData(request);
  });

  test('runs Weekly Review 3 steps with persistence across reload and verifies mobile viewport has zero overflow', async ({
    strictPage,
  }) => {
    const { page } = strictPage;
    await page.goto('/');

    await page.getByRole('link', { name: 'Weekly Review' }).click();
    await expect(page).toHaveURL(/\/weekly$/);
    await expect(page.getByRole('heading', { name: 'Weekly Revision Studio' })).toBeVisible();

    // 1. Assert 4 KPI cards visible
    await expect(page.getByText('Problems Attempted (7d)')).toBeVisible();
    await expect(page.getByText('Blind Pattern Accuracy')).toBeVisible();
    await expect(page.getByText('Lessons Logged')).toBeVisible();
    await expect(page.getByText('Patterns Touched', { exact: true })).toBeVisible();

    // 2. Step 1 — Blind Pattern Drill hides answer before check, completes round, archives Drill History, and starts new round
    const drillSection = page.locator('section', { hasText: 'Blind Pattern Drill' });
    const card1 = drillSection.locator('div.flex-col', { hasText: 'Card 1 of 3' });
    await expect(card1.getByText('Prefix Sum')).toHaveCount(0);
    await card1.getByPlaceholder('Search or pick a pattern...').fill('Prefix Sum');
    await card1.getByRole('button', { name: 'Check Pattern' }).click();

    await expect(drillSection.getByText('Score: 1 / 3')).toBeVisible();
    await page.reload();
    await expect(
      page.locator('section', { hasText: 'Blind Pattern Drill' }).getByText('Score: 1 / 3')
    ).toBeVisible();

    // Complete remaining 2 cards to auto-archive Round #1 into Drill History
    const card2 = page
      .locator('section', { hasText: 'Blind Pattern Drill' })
      .locator('div.flex-col', { hasText: 'Card 2 of 3' });
    await card2.getByPlaceholder('Search or pick a pattern...').fill('Stack Basics');
    await card2.getByRole('button', { name: 'Check Pattern' }).click();

    const card3 = page
      .locator('section', { hasText: 'Blind Pattern Drill' })
      .locator('div.flex-col', { hasText: 'Card 3 of 3' });
    await card3.getByPlaceholder('Search or pick a pattern...').fill('Sliding Window'); // intentional miss
    await card3.getByRole('button', { name: 'Check Pattern' }).click();

    const activeDrillSection = page.locator('section', { hasText: 'Blind Pattern Drill' });
    await expect(activeDrillSection.getByText('Score: 2 / 3')).toBeVisible();
    await expect(activeDrillSection.getByText('Round #1')).toBeVisible();
    await expect(activeDrillSection.getByText('2 / 3 (67%)')).toBeVisible();

    // Reload and verify BOTH active score AND Drill History persist cleanly
    await page.reload();
    await expect(
      page.locator('section', { hasText: 'Blind Pattern Drill' }).getByText('Score: 2 / 3')
    ).toBeVisible();
    await expect(
      page.locator('section', { hasText: 'Blind Pattern Drill' }).getByText('Round #1')
    ).toBeVisible();

    // Click New Drill Round -> resets active score cleanly while preserving Round #1 in Drill History and rotating missed card to Card 1!
    await page
      .locator('section', { hasText: 'Blind Pattern Drill' })
      .getByRole('button', { name: 'New Drill Round' })
      .click();
    await expect(
      page.locator('section', { hasText: 'Blind Pattern Drill' }).getByText('Score: 0 / 3')
    ).toBeVisible();
    await expect(
      page.locator('section', { hasText: 'Blind Pattern Drill' }).getByText('Round #1')
    ).toBeVisible();
    await expect(
      page
        .locator('section', { hasText: 'Blind Pattern Drill' })
        .locator('div.flex-col', { hasText: 'Card 1 of 3' })
        .getByRole('heading', { name: 'Daily Temperatures' })
    ).toBeVisible();

    // 3. Step 2 — Mark Mistake Rule Reviewed ✓ (persists on reload) & check Patterns Touched tab
    const digestSection = page.locator('section', {
      hasText: 'Patterns & Mistake Lessons Digest',
    });
    const firstRuleCard = digestSection.locator('article').first();
    await firstRuleCard.getByRole('button', { name: 'Mark Reviewed' }).click();
    await expect(firstRuleCard.getByRole('button', { name: 'Reviewed ✓' })).toBeVisible();

    await page.reload();
    await expect(
      page
        .locator('section', { hasText: 'Patterns & Mistake Lessons Digest' })
        .locator('article')
        .first()
        .getByRole('button', { name: 'Reviewed ✓' })
    ).toBeVisible();

    await page.getByRole('button', { name: /Patterns Touched This Week/ }).click();
    await expect(
      page.getByText('Maintain cumulative prefix counts in a HashMap.')
    ).toBeVisible();

    // 4. Step 3 — Re-Attempt Weakest Problem & verify persistence across reload
    const weakestSection = page.locator('section', {
      hasText: 'Re-Solve Your Weakest 2 Problems',
    });
    const weakestCard = weakestSection.locator('article', {
      hasText: 'Daily Temperatures',
    });
    await weakestCard.getByRole('button', { name: 'Re-Attempt Now' }).click();

    const modal = page.getByRole('dialog');
    await modal.locator('#timeTakenMinutes').fill('20');
    await modal.getByRole('button', { name: /Good/i }).click();
    await modal.getByRole('button', { name: 'Save Attempt & Schedule' }).click();
    await modal.getByRole('button', { name: 'Done' }).click();

    await expect(weakestCard.getByText('Re-attempted ✓')).toBeVisible();
    await page.reload();
    await expect(
      page
        .locator('section', { hasText: 'Re-Solve Your Weakest 2 Problems' })
        .locator('article', { hasText: 'Daily Temperatures' })
        .getByText('Re-attempted ✓')
    ).toBeVisible();

    // 5. Responsive Overflow Check at 390x844 across all 5 routes
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ['/', '/roadmap', '/history', '/blogs', '/weekly']) {
      await page.goto(route);
      await expect(page.locator('h1')).toBeVisible();
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        scrollWidth,
        `Horizontal overflow on ${route}: scrollWidth=${scrollWidth}, innerWidth=${innerWidth}`
      ).toBeLessThanOrEqual(innerWidth + 2);
    }
  });
});
