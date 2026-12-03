import { test, expect } from '@playwright/test';

async function signIn(page, identity = 'owner') {
  const phone = process.env[identity === 'owner' ? 'HOUZEY_E2E_OWNER_PHONE' : 'HOUZEY_E2E_MANAGER_PHONE'];
  const password = process.env[identity === 'owner' ? 'HOUZEY_E2E_OWNER_PASSWORD' : 'HOUZEY_E2E_MANAGER_PASSWORD'];
  if (!phone || !password) throw new Error('The isolated rehearsal credentials are missing.');
  await page.goto('/');
  await page.getByLabel('Mobile phone number').fill(phone);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
}

test('account overlay stays in place and closes on outside click, Escape, Back and Forward', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const heading = page.getByRole('heading', { name: 'Today' });
  const before = await heading.boundingBox();
  await page.getByRole('button', { name: 'My HOUZEY account' }).click();
  const menu = page.getByRole('dialog', { name: 'My HOUZEY account' });
  await expect(menu).toBeVisible();
  expect((await heading.boundingBox()).y).toBe(before.y);
  await page.screenshot({ path: 'test-results/experience-slice-01/evidence/desktop-account-overlay.png', fullPage: true });
  await page.getByRole('heading', { name: 'Today' }).click({ force: true });
  await expect(menu).toBeHidden();

  await page.getByRole('button', { name: 'My HOUZEY account' }).click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();

  await page.getByRole('button', { name: 'My HOUZEY account' }).click();
  await expect(menu).toBeVisible();
  await page.goBack();
  await expect(menu).toBeHidden();
  await page.goForward();
  await expect(menu).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
});

test('mobile account sheet protects unsaved password input and retains push settings', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.getByRole('button', { name: 'My HOUZEY account' }).click();
  await expect(page.getByRole('dialog', { name: 'My HOUZEY account' })).toBeVisible();
  await page.screenshot({ path: 'test-results/experience-slice-01/evidence/mobile-account-sheet.png' });
  await expect(page.getByRole('button', { name: 'Change password' })).toBeVisible();
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('dialog', { name: 'Change password' })).toBeVisible();
  await page.getByLabel('Current password').fill('current fixture password');
  await page.getByLabel('New password', { exact: true }).fill('unsaved fixture password that remains local');
  await page.getByLabel('Confirm new password').fill('unsaved fixture password that remains local');
  let confirmation;
  page.once('dialog', dialog => { confirmation = dialog; void dialog.dismiss(); });
  await page.getByRole('button', { name: 'Back to account' }).click();
  expect(confirmation?.type()).toBe('confirm');
  await expect(page.getByRole('dialog', { name: 'Change password' })).toBeVisible();
  await expect(page.getByLabel('New password', { exact: true })).toHaveValue('unsaved fixture password that remains local');

  page.once('dialog', dialog => { void dialog.accept(); });
  await page.getByRole('button', { name: 'Back to account' }).click();
  await expect(page.getByRole('dialog', { name: 'My HOUZEY account' })).toBeVisible();
  await page.getByRole('button', { name: /Notifications/ }).click();
  await expect(page.getByRole('dialog', { name: 'Message push notifications' })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
});

test('due-date buckets filter the scoped report rows and preserve amount/count totals', async ({ page }) => {
  await signIn(page);
  await page.goto('/?view=reports');
  await expect(page.getByRole('heading', { name: 'Portfolio finance' })).toBeVisible();
  await page.getByLabel('Reporting month').selectOption({ label: 'June 2026' });
  await page.getByRole('button', { name: 'Arrears', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Due-date outlook' })).toBeVisible();
  await page.getByRole('button', { name: 'Bill count' }).click();
  const bucket = page.getByRole('button').filter({ hasText: /8.30 days overdue/ });
  const count = Number(await bucket.locator('strong').innerText());
  expect(count).toBeGreaterThan(0);
  await bucket.click();
  await expect(bucket).toHaveAttribute('aria-pressed', 'true');
  const table = page.getByRole('region', { name: 'Arrears' }).locator('table');
  await expect(table.locator('tbody tr')).toHaveCount(count);
  await expect(page.getByText(/8.30 days overdue/).last()).toBeVisible();
  await page.screenshot({ path: 'test-results/experience-slice-01/evidence/due-date-drilldown.png', fullPage: true });
  await bucket.click();
  await expect(bucket).toHaveAttribute('aria-pressed', 'false');
});

test('single-property context and repair choices retain supported values', async ({ page }) => {
  await signIn(page, 'manager');
  await page.goto('/?view=repairs');
  await expect(page.getByRole('heading', { name: 'Repairs' })).toBeVisible();
  await expect(page.locator('.ops-property-context')).toContainText('Acacia Court');
  await expect(page.locator('.ops-filter-bar select')).toHaveCount(0);
  await page.getByText('Request a repair', { exact: true }).click();
  const form = page.locator('form').filter({ has: page.getByLabel('Repair title') });
  const units = form.locator('select[name="unit"]');
  const unit = await units.locator('option').evaluateAll(options => options.map(option => option.value).find(Boolean));
  await units.selectOption(unit);
  await page.getByLabel('Repair title').fill('E2E fixture repair request');
  await page.getByRole('radio', { name: 'Urgent' }).check();
  await page.getByLabel('Describe the problem').fill('Automated regression fixture only.');
  await page.getByRole('button', { name: 'Submit repair request' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Repairs' })).toBeVisible();
  const record = page.locator('details.ops-record').filter({ hasText: 'E2E fixture repair request' });
  await expect(record).toBeVisible();
  await record.locator('summary').first().click();
  await expect(record.getByText(/Urgent/).first()).toBeVisible();
  await page.screenshot({ path: 'test-results/experience-slice-01/evidence/scoped-repair-request.png', fullPage: true });
  await expect(page.getByRole('button', { name: 'Open', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'All', exact: true }).click();
});

test('workspace has no page overflow at supported responsive widths', async ({ page }) => {
  await signIn(page);
  for (const width of [320, 360, 390, 412, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() => ({
      amount: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      offenders: [...document.querySelectorAll('body *')].map(element => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return { tag: element.tagName, className: typeof element.className === 'string' ? element.className : '',
          right: Math.round(rect.right), left: Math.round(rect.left), width: Math.round(rect.width),
          position: style.position, overflowX: style.overflowX };
      }).filter(row => row.right > innerWidth + 1 && row.width > 0)
        .sort((a, b) => b.right - a.right).slice(0, 12),
    }));
    expect(overflow.amount, `Unexpected horizontal page overflow at ${width}px: ${JSON.stringify(overflow.offenders)}`).toBeLessThanOrEqual(1);
    if (width === 320) await page.screenshot({ path: 'test-results/experience-slice-01/evidence/mobile-320-dashboard.png', fullPage: true });
  }
});
