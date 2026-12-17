import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function bootApp(
  page: Page,
  options: { darkMode: boolean; viewport: { width: number; height: number }; navName: string }
) {
  await page.setViewportSize(options.viewport);
  await page.addInitScript(({ darkMode }) => {
    window.localStorage.setItem('jtt_dev_e2e_open_mode', '1');
    window.localStorage.setItem('jtt_lineup_dark_mode_v1', JSON.stringify(darkMode ? '1' : '0'));
  }, { darkMode: options.darkMode });

  await page.goto('/');
  await expect(page.getByRole('navigation', { name: options.navName })).toBeVisible();
  await expect(page.locator('main#main-content')).toBeVisible();
}

async function collectSeriousA11yViolations(page: Page, contextLabel: string): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  return blocking.map(
    (v) =>
      `[${contextLabel}] [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} node(s): ${v.nodes
        .slice(0, 4)
        .map((n) => `${n.target.join(' ')} => ${n.html.slice(0, 120)}`)
        .join(' | ')})`
  );
}

test.describe('Accessibility Regression Suite (WCAG 2.1 AA)', () => {
  test('keyboard skip link, main landmark, and primary heading are present', async ({ page }) => {
    await bootApp(page, {
      darkMode: false,
      viewport: { width: 1280, height: 800 },
      navName: 'Desktop primary navigation'
    });

    const skipLink = page.getByRole('link', { name: 'Skip to main content' });
    await expect(skipLink).toHaveAttribute('href', '#main-content');

    // Tabbing from document start brings the skip link into focus and reveals it visually
    await page.keyboard.press('Tab');
    await expect(skipLink).toBeFocused();
    await expect(skipLink).toBeVisible();

    // Primary heading and main landmark exist for assistive tech
    await expect(page.locator('main#main-content')).toHaveCount(1);
    const h1Count = await page.locator('h1').count();
    expect(h1Count).toBeGreaterThanOrEqual(1);
  });

  for (const mode of [
    { label: 'Light Mode', darkMode: false },
    { label: 'Dark Mode', darkMode: true }
  ]) {
    test(`Mobile (390×844) ${mode.label} passes WCAG 2.1 AA across core tabs`, async ({ page }) => {
      await bootApp(page, {
        darkMode: mode.darkMode,
        viewport: { width: 390, height: 844 },
        navName: 'Bottom navigation'
      });
      const issues: string[] = [];
      issues.push(...(await collectSeriousA11yViolations(page, `Mobile ${mode.label} · Home`)));

      const nav = page.getByRole('navigation', { name: 'Bottom navigation' });
      for (const tabName of ['Check-In', 'Lineup', 'Matchday'] as const) {
        await nav.getByRole('button', { name: tabName }).click();
        await expect(nav.getByRole('button', { name: tabName })).toHaveAttribute('aria-current', 'page');
        issues.push(...(await collectSeriousA11yViolations(page, `Mobile ${mode.label} · ${tabName}`)));
      }
      expect(issues, issues.join('\n')).toEqual([]);
    });

    test(`Desktop (1280×800) ${mode.label} passes WCAG 2.1 AA across core tabs`, async ({ page }) => {
      await bootApp(page, {
        darkMode: mode.darkMode,
        viewport: { width: 1280, height: 800 },
        navName: 'Desktop primary navigation'
      });
      const issues: string[] = [];
      issues.push(...(await collectSeriousA11yViolations(page, `Desktop ${mode.label} · Home`)));

      const nav = page.getByRole('navigation', { name: 'Desktop primary navigation' });
      for (const tabName of ['Check-In', 'Lineup', 'Matchday'] as const) {
        await nav.getByRole('button', { name: tabName }).click();
        await expect(nav.getByRole('button', { name: tabName })).toHaveAttribute('aria-current', 'page');
        issues.push(...(await collectSeriousA11yViolations(page, `Desktop ${mode.label} · ${tabName}`)));
      }
      expect(issues, issues.join('\n')).toEqual([]);
    });
  }
});
