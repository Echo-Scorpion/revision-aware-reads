import { test, expect, type Page } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const hold = (page: Page) => page.getByRole('checkbox', { name: 'Hold replies' });

async function checkAccessibility(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((rule) => [rule.id, rule.nodes.map((node) => node.target)])).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('2 late replies ignored.')).toBeVisible();
  await expect(page.getByText('Showing request 03 · West plant')).toBeVisible();
});

test('real replay preserves A after both late replies', async ({ page }) => {
  await button(page, 'Replay A → B → A').click();
  await expect(page.getByText('Replaying the switch…')).toBeVisible();
  await expect(page.getByText('2 late replies ignored.')).toBeVisible({ timeout: 12000 });
  await expect(page.getByRole('img')).toHaveAccessibleName(/revision A.*3 mounting holes/);
  await expect(page.getByText('Showing request 03 · West plant')).toBeVisible();
  await expect(page.getByText('Ignored', { exact: true })).toHaveCount(2);
});

test('manual errors, retry, cancellation and unmount survive replies', async ({ page }) => {
  await hold(page).check();
  await button(page, 'Revision B').click();
  await button(page, 'Revision A').click();
  await button(page, 'Return request 5').click();
  await button(page, 'Fail request 4').click();
  await expect(page.getByText('Showing request 05 · West plant')).toBeVisible();
  await button(page, 'Refresh').click();
  await button(page, 'Fail request 6').click();
  await expect(page.getByText(/The plant did not respond/)).toBeVisible();
  await button(page, 'Retry').click();
  await button(page, 'Cancel read').click();
  await button(page, 'Return request 7').click();
  await expect(page.getByText('Read cancelled.')).toBeVisible();
  await button(page, 'Refresh').click();
  await button(page, 'Close viewer').click();
  await button(page, 'Return request 8').click();
  await expect(page.getByText(/Viewer closed/)).toBeVisible();
  await button(page, 'Open viewer').click();
  await button(page, 'Return request 9').click();
  await expect(page.getByText('Showing request 09 · West plant')).toBeVisible();
  await button(page, 'Reset').click();
  await expect(page.getByText('Showing request 03 · West plant')).toBeVisible();
  await expect(hold(page)).not.toBeChecked();
});

test('plant switch and live search handle old and empty results', async ({ page }) => {
  await hold(page).check();
  await page.getByLabel('Plant', { exact: true }).selectOption('east');
  await expect(page.getByRole('img')).toHaveCount(0);
  await button(page, 'Part search').click();
  const field = page.getByRole('searchbox');
  await field.fill('bearing');
  await button(page, 'Return request 6').click();
  await button(page, 'Return request 4').click();
  await button(page, 'Fail request 5').click();
  await expect(page.getByText('Showing request 06 · East plant')).toBeVisible();
  await expect(page.getByText('Bearing housing')).toBeVisible();
  await field.fill('a'.repeat(80));
  await hold(page).uncheck();
  await expect(page.getByText('0 matches')).toBeVisible();
  await expect(page.getByText('Bearing housing')).toHaveCount(0);
  await checkAccessibility(page);
});

test('keyboard navigation, dialog dismissal and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.keyboard.press('Tab');
  const help = button(page, 'How it works');
  await expect(help).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Replay A → B → A')).toBeFocused();
  const style = await page.locator(':focus').evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.outlineWidth, s.outlineStyle, s.transitionDuration];
  });
  expect(style).toEqual(['2px', 'solid', '0s']);
  await hold(page).focus();
  await page.keyboard.press('Space');
  await expect(hold(page)).toBeChecked();
  await button(page, 'Refresh').focus();
  await page.keyboard.press('Enter');
  await expect(button(page, 'Cancel read')).toBeVisible();
  await checkAccessibility(page);
});

for (const width of [320, 390, 800, 1024, 1440]) {
  test(`no overflow or undersized controls at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const small = await page
      .locator('button:visible, select:visible, input:visible')
      .evaluateAll((controls) =>
        controls
          .filter((el) => {
            const { width, height } = el.getBoundingClientRect();
            return width < 44 || height < 44;
          })
          .map((el) => el.outerHTML),
      );
    expect(small).toEqual([]);
    if (width === 320 || width === 1440) await checkAccessibility(page);
  });
}
