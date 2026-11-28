import { seedBaselineData } from './helpers/seedTestDb.js';
import { test, expect } from './helpers/strictTest.js';

test.describe('Stage 7C — 03 Roadmap Filters, Learned Toggles & Playbook Drawer', () => {
  test.beforeEach(async () => {
    await seedBaselineData();
  });

  test('filters tracks, persists pattern learned toggle, and saves playbook fields across reload', async ({
    strictPage,
  }) => {
    const { page } = strictPage;
    await page.goto('/');

    // Navigate via Navbar
    await page.getByRole('link', { name: 'Roadmap' }).click();
    await expect(page).toHaveURL(/\/roadmap$/);
    await expect(page.getByRole('heading', { name: /Patterns & Roadmap/i })).toBeVisible();

    // Test track filter pills
    await page.getByRole('button', { name: /^Live Class/ }).click();
    await expect(page.getByRole('heading', { name: 'Stack & Queue' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Arrays & Strings' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Trees' })).toHaveCount(0);

    await page.getByRole('button', { name: /^Backlog/ }).click();
    await expect(page.getByRole('heading', { name: 'Arrays & Strings' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Stack & Queue' })).toHaveCount(0);

    await page.getByRole('button', { name: /^Upcoming/ }).click();
    await expect(page.getByRole('heading', { name: 'Trees' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Arrays & Strings' })).toHaveCount(0);

    await page.getByRole('button', { name: /^All/ }).click();
    await expect(page.getByRole('heading', { name: 'Stack & Queue' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Arrays & Strings' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Trees' })).toBeVisible();

    // Ensure Stack & Queue is expanded (first topic defaults to expanded)
    const stackSection = page.locator('section', { hasText: 'Stack & Queue' }).first();
    const headerBtn = stackSection.locator('button[aria-expanded]').first();
    if ((await headerBtn.getAttribute('aria-expanded')) !== 'true') {
      await headerBtn.click();
    }

    // Toggle Monotonic Stack Learned status and verify reload persistence
    const monoRow = stackSection.locator('li', { hasText: 'Monotonic Stack' });
    await monoRow.getByRole('button', { name: 'Not Learned' }).click();
    await expect(monoRow.getByRole('button', { name: 'Learned', exact: true })).toBeVisible();

    await page.reload();
    const stackAfterReload = page.locator('section', { hasText: 'Stack & Queue' }).first();
    await expect(
      stackAfterReload.locator('li', { hasText: 'Monotonic Stack' }).getByRole('button', {
        name: 'Learned',
        exact: true,
      })
    ).toBeVisible();

    // Open Playbook drawer, verify theory links, edit fields & save
    await stackAfterReload
      .locator('li', { hasText: 'Monotonic Stack' })
      .getByRole('button', { name: 'Open Playbook' })
      .click();

    const drawer = page.getByRole('dialog', { name: /Monotonic Stack Playbook/i });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText('Monotonic Stack Guide')).toBeVisible();

    const intuitionVal = 'Keep stack strictly monotonic to resolve nearest boundaries in O(n).';
    const signalVal = 'Next greater/smaller element to left or right, N <= 10^5.';
    const javaVal = 'Deque<Integer> stack = new ArrayDeque<>();';

    await drawer.locator('#playbook-intuition').fill(intuitionVal);
    await drawer.locator('#playbook-signals').fill(signalVal);
    await drawer.locator('#playbook-java').fill(javaVal);
    await drawer.getByRole('button', { name: 'Save Playbook' }).click();

    await expect(drawer.getByText('Playbook saved to database')).toBeVisible();
    await drawer.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(drawer).toHaveCount(0);

    // Reload and reopen Playbook to verify all 3 persisted
    await page.reload();
    await page
      .locator('li', { hasText: 'Monotonic Stack' })
      .getByRole('button', { name: 'Open Playbook' })
      .click();
    const reopened = page.getByRole('dialog', { name: /Monotonic Stack Playbook/i });
    await expect(reopened.locator('#playbook-intuition')).toHaveValue(intuitionVal);
    await expect(reopened.locator('#playbook-signals')).toHaveValue(signalVal);
    await expect(reopened.locator('#playbook-java')).toHaveValue(javaVal);
    await reopened.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(reopened).toHaveCount(0);

    // Expand Trees -> Tree Traversals -> Problems (1) sub-cards and solve from Roadmap
    const treesSection = page.locator('section', { hasText: 'Trees' }).first();
    await treesSection.locator('button[aria-expanded]').first().click();

    const traversalRow = treesSection.locator('li', { hasText: 'Tree Traversals' });
    await traversalRow.getByRole('button', { name: /Problems \(1\)/ }).click();

    const subCard = traversalRow.locator('article', {
      hasText: 'Binary Tree Level Order Traversal',
    });
    await expect(subCard).toBeVisible();
    await expect(subCard.getByRole('link', { name: 'Open Problem' })).toBeVisible();
    await subCard.getByRole('button', { name: /Solve & Log/ }).click();

    const attemptDialog = page.getByRole('dialog');
    await attemptDialog.locator('#timeTakenMinutes').fill('28');
    await attemptDialog.getByRole('button', { name: /Hard/i }).click();
    await attemptDialog
      .locator('#whereStuck')
      .fill('Forgot queue size snapshot for BFS level boundary.');
    await attemptDialog
      .locator('#ruleToRemember')
      .fill('Read int levelSize = q.size() before polling level.');
    await attemptDialog.getByRole('button', { name: 'Save Attempt & Schedule' }).click();
    await expect(attemptDialog.getByText('Attempt Recorded')).toBeVisible();
    await attemptDialog.getByRole('button', { name: 'Done' }).click();

    // Reload Roadmap -> confirm sub-card persisted as Learning + Re-attempt & 1/1 solved
    await page.reload();
    const treesAfterReload = page.locator('section', { hasText: 'Trees' }).first();
    await treesAfterReload.locator('button[aria-expanded]').first().click();
    const rowAfterReload = treesAfterReload.locator('li', { hasText: 'Tree Traversals' });
    await expect(rowAfterReload.getByText('1 / 1 problems solved')).toBeVisible();
    await rowAfterReload.getByRole('button', { name: /Problems \(1\)/ }).click();
    const subCardAfterReload = rowAfterReload.locator('article', {
      hasText: 'Binary Tree Level Order Traversal',
    });
    await expect(subCardAfterReload.getByText('Learning', { exact: true })).toBeVisible();
    await expect(subCardAfterReload.getByRole('button', { name: 'Re-attempt' })).toBeVisible();

    // Verify Today Queue 0 / 3 stayed untouched (extra practice) while History & Blogs received the solve
    await page.getByRole('link', { name: 'Today' }).click();
    await expect(page.getByText('0 / 3 Completed Today')).toBeVisible();

    await page.getByRole('link', { name: 'Revisions & History' }).click();
    await expect(
      page.locator('table').getByText('Binary Tree Level Order Traversal')
    ).toBeVisible();

    await page.getByRole('link', { name: 'Mistake Blogs' }).click();
    await expect(page.getByText(/Forgot queue size snapshot/)).toBeVisible();
  });
});
