import { test as base, expect } from '@playwright/test';

/**
 * Shared Playwright fixture enforcing zero uncaught page errors,
 * zero unexpected console.error logs, and zero 5xx HTTP responses.
 */
export const test = base.extend({
  strictPage: async ({ page }, use) => {
    const pageErrors = [];
    const consoleErrors = [];
    const serverErrors = [];
    const allowedConsoleRegexes = [];

    page.on('pageerror', (err) => {
      pageErrors.push(err.message || String(err));
    });

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!allowedConsoleRegexes.some((rx) => rx.test(text))) {
          consoleErrors.push(text);
        }
      }
    });

    page.on('response', (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    await use({
      page,
      allowConsoleError(regex) {
        allowedConsoleRegexes.push(regex);
      },
    });

    expect(pageErrors, `Uncaught pageerror(s): ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Unexpected console.error(s): ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(serverErrors, `HTTP 5xx response(s): ${serverErrors.join(' | ')}`).toEqual([]);
  },
});

export { expect };
