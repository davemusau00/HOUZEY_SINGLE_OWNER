import { test, expect } from '@playwright/test';

async function signIn(page, identity = 'owner') {
  const prefix = { owner: 'OWNER', manager: 'MANAGER', finance: 'FINANCE', reviewer: 'REVIEWER', tenant: 'TENANT', caretaker: 'CARETAKER' }[identity];
  const phone = process.env['HOUZEY_E2E_' + prefix + '_PHONE'];
  const password = process.env['HOUZEY_E2E_' + prefix + '_PASSWORD'];
  if (!phone || !password) throw new Error('The isolated rehearsal credentials are missing.');
  await page.goto('/');
  await page.getByLabel('Mobile phone number').fill(phone);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const heading = identity === 'tenant' ? 'Your home' : identity === 'reviewer' ? null : 'Today';
  if (heading) await expect(page.getByRole('heading', { name: heading })).toBeVisible();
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

test('simple owner pilot is opt-in, labels its finance boundary and can be turned off', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const enable = page.getByRole('button', { name: 'Try simpler owner view', exact: true });
  await expect(enable).toBeVisible();
  await expect(page.getByRole('region', { name: 'Rent summary' })).toHaveCount(0);
  await enable.click();
  await expect(page.getByText('Pilot view. Finance setup is unchanged.', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Rent summary' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Quick actions' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Needs attention' })).toBeVisible();
  await page.getByRole('button', { name: 'Return to existing workspace', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Rent summary' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Try simpler owner view', exact: true })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible();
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

test('analytics expose keyboard-readable monthly evidence and preserve missing periods', async ({ page }) => {
  await signIn(page);
  await page.goto('/?view=today');
  await page.locator('.ops-filter-bar').getByLabel('Property').selectOption({ label: 'Acacia Court' });
  await expect(page.getByRole('heading', { name: 'Same-period rent coverage' })).toBeVisible();
  await expect(page.locator('.analytics-ring strong')).toHaveText('N/A');
  await page.getByLabel('Reporting month').selectOption({ label: 'June 2026' });
  await expect(page.locator('.analytics-ring strong')).not.toHaveText('N/A');
  const unitMap = page.locator('.analytics-unit-map-wrap');
  await unitMap.getByRole('button', { name: 'Rent', exact: true }).click();
  await expect(unitMap.getByText(/Due urgency:/).first()).toBeVisible();
  await unitMap.getByRole('button', { name: 'Maintenance', exact: true }).click();
  await expect(unitMap.getByText(/Condition:/).first()).toBeVisible();
  await unitMap.getByRole('button', { name: 'Lease expiry', exact: true }).click();
  await expect(unitMap.getByText(/Lease ends in|No lease term ends within 60 days/).first()).toBeVisible();
  await page.goto('/?view=reports&period=2026-06');
  await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible();
  const chart = page.getByRole('heading', { name: 'Rent allocations recorded by book month' }).locator('xpath=../../..');
  await chart.getByText('View data table').click();
  await expect(chart.getByText('No issued book data').first()).toBeVisible();
  const june = chart.getByRole('button', { name: 'June 2026' });
  await expect(june).toBeVisible();
  await june.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Reporting month')).toHaveValue('2026-06');
  await expect(page.getByRole('button', { name: 'Print chart' })).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Export chart CSV' })).toHaveCount(2);
  await page.setViewportSize({ width: 320, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
    .toBeLessThanOrEqual(1);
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

test('tenant context, self-service, notices, statements and language work on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'tenant');
  const noticeTarget = await page.evaluate(async () => {
    const workspace = await fetch('/api/v1/workspace').then(response => response.json());
    const property = workspace.properties.find(row => row.name === 'Acacia Court');
    const membership = property?.memberships?.find(row => row.role === 'tenant');
    if (!property || !membership) return null;
    const model = await fetch(`/api/v1/properties/${property.id}/operations?membership=${encodeURIComponent(membership.id)}`)
      .then(response => response.json());
    const notice = model.deliveries.find(row => row.title === 'Welcome to Acacia Court');
    return { propertyId: property.id, membershipId: membership.id, noticeId: notice?.id,
      alertId: workspace.alerts.find(row => row.target === notice?.id)?.id ?? null };
  });
  expect(noticeTarget?.alertId).toBeTruthy();
  await page.goto(`/?view=portal&scope=${encodeURIComponent(noticeTarget.propertyId)}&membership=${encodeURIComponent(noticeTarget.membershipId)}&tab=Notices`);
  await expect(page.locator('.ops-tenant-bottom-nav .ops-tenant-notice-count')).toHaveText('1');
  await page.goto('/?notice=' + encodeURIComponent(noticeTarget.alertId));
  await expect(page.getByRole('heading', { name: 'Your notices' })).toBeVisible();
  await expect(page.locator('.notice-reader-title')).toHaveText('Welcome to Acacia Court');
  await expect(page.locator('details')).toHaveCount(0);
  await expect.poll(() => page.evaluate(async id => {
    const model = await fetch(`/api/v1/properties/${id.propertyId}/operations?membership=${encodeURIComponent(id.membershipId)}`)
      .then(response => response.json());
    return model.deliveries.find(row => row.id === id.noticeId);
  }, noticeTarget).then(row => row?.read && row?.openedAt)).toBeTruthy();
  await page.getByRole('button', { name: 'Back to notices' }).click();
  await expect(page.locator('.notice-list-pane')).toBeVisible();
  await expect(page.locator('.ops-tenant-notice-count')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your notices' })).toBeVisible();
  await expect(page.locator('.ops-tenant-notice-count')).toHaveCount(0);
  await expect(page.locator('.notice-card .notice-state')).toContainText('Read');
  await expect(page.locator('.notice-card')).toHaveCount(1);
  await expect(page.locator('.notice-card-title')).toHaveText('Welcome to Acacia Court');
  await expect(page.locator('.notice-card-preview')).toContainText('issued bill');
  await expect(page.locator('.notice-card-date')).toBeVisible();
  await expect(page.locator('.notice-card-date')).not.toContainText('unavailable');
  await page.screenshot({ path: 'test-results/experience-slice-01/evidence/tenant-notices-mobile-390.png', fullPage: true });
  await page.getByRole('searchbox', { name: 'Search notices' }).fill('issued bill');
  await expect(page.locator('.notice-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Unread', exact: true }).click();
  await expect(page.getByText('No unread notices.')).toBeVisible();
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.getByRole('button', { name: 'General', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search notices' }).fill('nothing should match');
  await expect(page.getByText('No notices match your search.')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search notices' }).fill('');
  await page.locator('.notice-card').click();
  await expect(page.locator('.notice-reader')).toBeVisible();
  for (const width of [320, 360, 390, 412, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator('.notice-reader')).toBeVisible();
    await expect(page.locator('.notice-list-pane')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
      .toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Back to notices' }).click();
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-notice-id'))).toBe(noticeTarget.noticeId);
  await page.getByRole('button', { name: 'Rent', exact: true }).click();
  await expect(page.locator('.ops-tenant-bottom-nav')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rent', exact: true })).toBeVisible();
  await expect(page.locator('.ops-tenant-finance .ops-rent-balance strong')).toBeVisible();
  await page.screenshot({ path: 'test-results/experience-slice-01/evidence/tenant-rent-mobile.png', fullPage: true });

  await page.locator('.ops-tenant-bottom-nav').getByRole('button', { name: /Notices/ }).click();
  await expect(page.getByRole('heading', { name: 'Your notices' })).toBeVisible();
  await expect(page.getByText('Welcome to Acacia Court')).toBeVisible();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment history' })).toBeVisible();
  await expect(page.getByText('Welcome to Acacia Court')).toHaveCount(0);
  await expect(page.locator('.ops-receipt-list')).toBeVisible();

  await page.getByRole('button', { name: 'Statements', exact: true }).click();
  await expect(page.locator('.ops-statement-entries')).toBeVisible();
  await expect(page.getByLabel('Reporting month')).toBeVisible();

  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await page.getByRole('button', { name: /Report a missing payment/ }).click();
  await expect(page.getByRole('dialog', { name: 'Report a missing payment' })).toBeVisible();
  await page.getByLabel('Transaction reference').fill('E2E-TENANT-PAYMENT-01');
  await page.getByLabel('Value date').fill('2026-12-02');
  await page.getByLabel('Amount (KSh)').fill('125.00');
  await page.getByLabel('Evidence note').fill('Automated tenant enquiry fixture.');
  await page.getByRole('button', { name: 'Send for review' }).click();
  await expect(page.getByRole('dialog', { name: 'Report a missing payment' })).toBeHidden();
  await expect(page.getByText('E2E-TENANT-PAYMENT-01')).toBeVisible();
  const paymentEnquiryId = new URL(page.url()).searchParams.get('target');
  expect(paymentEnquiryId).toBeTruthy();
  await expect(page.locator(`[id="${paymentEnquiryId}"]`)).toHaveAttribute('open', '');

  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await page.getByRole('button', { name: /Request a repair/ }).click();
  await expect(page.getByRole('dialog', { name: 'Request a repair' })).toBeVisible();
  await page.getByLabel('Repair title').fill('E2E tenant repair request');
  await page.getByRole('radio', { name: 'Urgent' }).check();
  await page.getByLabel('Describe the problem').fill('Automated tenant workflow fixture.');
  await page.getByRole('button', { name: 'Submit repair request' }).click();
  await expect(page.getByRole('dialog', { name: 'Request a repair' })).toBeHidden();
  await expect(page.getByText('E2E tenant repair request')).toBeVisible();
  const repairRequestId = new URL(page.url()).searchParams.get('target');
  expect(repairRequestId).toBeTruthy();
  await expect(page.locator(`[id="${repairRequestId}"]`)).toHaveAttribute('open', '');

  const jacarandaValue = await page.getByLabel('Choose property or access').locator('option').filter({ hasText: 'Jacaranda Court' }).getAttribute('value');
  await page.getByLabel('Choose property or access').selectOption(jacarandaValue);
  await expect(page.locator('.portal-context-heading')).toContainText('Jacaranda Court');
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await page.getByRole('button', { name: /Dispute a bill/ }).click();
  await expect(page.getByRole('dialog', { name: 'Dispute a bill' })).toBeVisible();
  const billPicker = page.getByLabel('Outstanding bill');
  expect(await billPicker.locator('option').count()).toBeGreaterThan(1);
  await billPicker.selectOption({ index: 1 });
  await page.getByLabel('Amount in dispute (KSh)').fill('10.00');
  await page.getByLabel('Reason and evidence reference').fill('Automated dispute workflow fixture.');
  await page.getByRole('button', { name: 'Send dispute' }).click();
  await expect(page.getByRole('dialog', { name: 'Dispute a bill' })).toBeHidden();
  await expect(page.getByText('Automated dispute workflow fixture.')).toBeVisible();
  const disputeId = new URL(page.url()).searchParams.get('target');
  expect(disputeId).toBeTruthy();
  await expect(page.locator(`[id="${disputeId}"]`)).toHaveAttribute('open', '');

  await page.locator('.ops-bell').click();
  await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Notifications' }).getByLabel('Category').selectOption('notices');
  await page.getByRole('button', { name: /Welcome to Acacia Court/ }).click();
  await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeHidden();
  await expect(page.locator('.notice-reader-title')).toHaveText('Welcome to Acacia Court');
  await page.getByRole('button', { name: 'Back to notices' }).click();
  await page.locator('.ops-bell').click();
  await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Notifications' }).getByLabel('Category').selectOption('all');
  const markAll = page.getByRole('button', { name: 'Mark all as read' });
  if (await markAll.isEnabled()) await markAll.click();
  await expect.poll(() => page.evaluate(async () => {
    const workspace = await fetch('/api/v1/workspace').then(response => response.json());
    return workspace.alerts.some(row => !row.read);
  })).toBe(false);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Help', exact: true }).click();

  await page.getByRole('button', { name: 'My HOUZEY account' }).click();
  await expect(page.getByRole('combobox', { name: /language|lugha/i })).toHaveCount(0);
  await page.getByRole('button', { name: /Language/ }).click();
  await page.getByRole('radio', { name: 'Kiswahili' }).check();
  await expect(page.getByRole('heading', { name: 'Tunawezaje kukusaidia?' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tunawezaje kukusaidia?' })).toBeVisible();
  const acaciaValue = await page.getByLabel('Chagua jengo au ruhusa').locator('option').filter({ hasText: 'MAIN / B04' }).getAttribute('value');
  await page.getByLabel('Chagua jengo au ruhusa').selectOption(acaciaValue);
  await expect(page.locator('.portal-context-heading')).toContainText('Acacia Court');
  const tenantMobileNav = page.locator('.ops-tenant-bottom-nav');
  await expect(tenantMobileNav.getByRole('button', { name: 'Kodi', exact: true })).toBeVisible();
  await expect(tenantMobileNav.getByRole('button', { name: 'Matangazo', exact: true })).toBeVisible();
  await tenantMobileNav.getByRole('button', { name: 'Matangazo', exact: true }).click();
  await page.locator('.notice-card').click();
  await expect(page.locator('.notice-reader-title')).toHaveText('Welcome to Acacia Court');
  await expect(page.locator('.notice-reader-body')).toContainText('issued bill');

});

test('tenant notice inbox keeps a desktop split reader and responsive property context', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'tenant');
  const context = await page.evaluate(async () => {
    const workspace = await fetch('/api/v1/workspace').then(response => response.json());
    const property = workspace.properties.find(row => row.name === 'Acacia Court');
    const membership = property?.memberships?.find(row => row.role === 'tenant');
    if (!property || !membership) return null;
    const model = await fetch(`/api/v1/properties/${property.id}/operations?membership=${encodeURIComponent(membership.id)}`)
      .then(response => response.json());
    const otherMembership = property.memberships.find(row => row.role === 'tenant' && row.id !== membership.id);
    const otherModel = otherMembership && await fetch(`/api/v1/properties/${property.id}/operations?membership=${encodeURIComponent(otherMembership.id)}`)
      .then(response => response.json());
    const otherUnit = otherModel?.units.find(row => row.id === otherModel.tenancies[0]?.unit);
    const notice = model.deliveries.find(row => row.title === 'Welcome to Acacia Court');
    return { propertyId: property.id, membershipId: membership.id, noticeId: notice?.id,
      otherMembershipId: otherMembership?.id, otherUnitCode: otherUnit?.code };
  });
  expect(context?.noticeId).toBeTruthy();
  expect(context?.otherMembershipId).toBeTruthy();
  await page.goto(`/?view=portal&scope=${encodeURIComponent(context.propertyId)}&membership=${encodeURIComponent(context.membershipId)}&tab=Notices&target=${encodeURIComponent(context.noticeId)}`);
  await expect(page.getByRole('heading', { name: 'Your notices' })).toBeVisible();
  await expect(page.locator('.notice-list-pane')).toBeVisible();
  await expect(page.locator('.notice-reader-pane')).toBeVisible();
  await expect(page.locator('.notice-reader-title')).toHaveText('Welcome to Acacia Court');
  await expect(page.locator('.portal-context-heading h1')).toHaveText('Your notices');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('.workspace-nav')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/experience-slice-01/evidence/tenant-notices-desktop-1440.png', fullPage: true });
  const contextPicker = page.getByLabel('Choose property or access');
  const contextSearch = page.getByLabel('Search property or access');
  const originalContext = await contextPicker.inputValue();
  const otherContext = context.propertyId + '::' + context.otherMembershipId;
  await contextSearch.fill('no permitted access matches');
  await expect(page.getByRole('status').filter({ hasText: 'No other authorised property or access matches.' })).toBeVisible();
  await expect(contextPicker).toHaveValue(originalContext);
  await contextSearch.fill(context.otherUnitCode);
  await expect(contextPicker.locator('option')).toHaveCount(2);
  await expect(contextPicker).toHaveValue(originalContext);
  await expect(contextPicker.locator('option').filter({ hasText: context.otherUnitCode })).toHaveCount(1);
  await contextPicker.selectOption(otherContext);
  await expect(page).toHaveURL(new RegExp('membership=' + context.otherMembershipId));
  await expect(page.locator('.portal-context-heading')).toContainText(context.otherUnitCode);
  await expect(page.locator('.notice-card')).toHaveCount(0);
  await expect(page.getByText('No notices yet.')).toBeVisible();
  await page.getByLabel('Search property or access').fill('MAIN / B04');
  await contextPicker.selectOption(originalContext);
  await expect(page.locator('.portal-context-heading')).toContainText('B04');
  await expect(page.locator('.notice-card')).toHaveCount(1);
  await page.locator('.notice-card').click();
  await expect(page.locator('.notice-reader-title')).toHaveText('Welcome to Acacia Court');
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(page.locator('.responsive-notice-inbox')).toBeVisible();
  await expect(page.locator('.notice-list-pane')).toBeVisible();
  await expect(page.locator('.notice-reader-pane')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.notice-list-pane')).toHaveCount(0);
  await expect(page.locator('.notice-reader')).toBeVisible();
  await page.goto(`/?view=portal&scope=${encodeURIComponent(context.propertyId)}&membership=${encodeURIComponent(context.membershipId)}&tab=Notices&target=00000000-0000-4000-8000-000000000000`);
  await expect(page.getByText('This notice is unavailable.')).toBeVisible();
});

test('tenant context switching preserves scoped finance views and property revision', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'tenant');
  const before = await page.evaluate(async () => {
    const workspace = await fetch('/api/v1/workspace').then(response => response.json());
    const property = workspace.properties.find(row => row.name === 'Acacia Court');
    const memberships = property?.memberships?.filter(row => row.role === 'tenant') ?? [];
    const views = await Promise.all(memberships.map(async membership => {
      const model = await fetch(`/api/v1/properties/${property.id}/operations?membership=${encodeURIComponent(membership.id)}`)
        .then(response => response.json());
      return { id: membership.id, value: property.id + '::' + membership.id, label: membership.label,
        revision: model.version, finance: model.finance };
    }));
    return property ? { id: property.id, views } : null;
  });
  expect(before?.views.length).toBeGreaterThanOrEqual(2);

  const selector = page.getByLabel('Choose property or access');
  await page.goto(`/?view=portal&scope=${encodeURIComponent(before.id)}&membership=${encodeURIComponent(before.views[0].id)}&tab=Rent`);
  await expect(selector).toHaveValue(before.views[0].value);
  await expect(page.locator('.portal-context-heading')).toContainText(before.views[0].label);
  await selector.selectOption(before.views[1].value);
  await expect(page).toHaveURL(new RegExp('membership=' + before.views[1].id));
  await expect(page.locator('.portal-context-heading')).toContainText(before.views[1].label);
  await selector.selectOption(before.views[0].value);
  await expect(page).toHaveURL(new RegExp('membership=' + before.views[0].id));

  const after = await page.evaluate(async ({ propertyId, views }) => Promise.all(views.map(async view => {
    const model = await fetch(`/api/v1/properties/${propertyId}/operations?membership=${encodeURIComponent(view.id)}`)
      .then(response => response.json());
    return { id: view.id, value: propertyId + '::' + view.id, label: view.label,
      revision: model.version, finance: model.finance };
  })), { propertyId: before.id, views: before.views });
  expect(after).toEqual(before.views);
});

test('caretaker home prioritizes scoped field tasks, review status and local drafts', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'caretaker');
  await page.goto('/?view=portal');
  await expect(page.getByRole('heading', { name: 'Acacia Court' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Today on site' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Assigned repairs/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Checklists due/ })).toBeVisible();
  await expect(page.locator('.ops-caretaker-summary').getByRole('button', { name: /Meter readings/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Spending requests/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Unread messages/ })).toBeVisible();
  await expect(page.getByText(/Local drafts/)).toBeVisible();
  await expect(page.getByText(/KSh\s/)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('broadcast composer previews a bounded audience before explicit private portal delivery', async ({ page }) => {
  await signIn(page, 'manager');
  await page.goto('/?view=messages');
  await page.getByRole('button', { name: 'Broadcasts', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tenant broadcasts' })).toBeVisible();
  await page.getByText('New group message', { exact: true }).click();
  await expect(page.getByText(/SMS is unavailable: no provider is configured, no SMS is sent and no charges are incurred/)).toBeVisible();
  await page.getByRole('button', { name: 'Save broadcast draft' }).click();
  await page.getByRole('button', { name: 'Preview audience' }).click();
  const preview = page.locator('section.card').filter({ hasText: /Status: preview/ });
  await expect(preview).toContainText(/eligible/);
  await expect(preview.getByRole('button', { name: 'Confirm portal delivery' })).toBeVisible();
  let confirmation;
  page.once('dialog', dialog => { confirmation = dialog.message(); void dialog.accept(); });
  await preview.getByRole('button', { name: 'Confirm portal delivery' }).click();
  expect(confirmation).toContain('Confirm portal delivery');
  await expect(page.locator('section.card').filter({ hasText: /Status: delivered/ })).toBeVisible();
  await expect(page.getByText(/Portal delivered/).first()).toBeVisible();
});

test('structured PayBill settings require a second reviewer and keep tenant copy actions clear', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const property = await page.evaluate(async () => {
    const workspace = await fetch('/api/v1/workspace').then(response => response.json());
    const property = workspace.properties.find(row => row.name === 'Acacia Court');
    const model = await fetch('/api/v1/properties/' + property.id + '/operations').then(response => response.json());
    const tenancy = model.tenancies.find(row => !row.movedOut);
    const unit = model.units.find(row => row.id === tenancy?.unit);
    const tenantLease = model.tenancies.find(row => row.unit === unit.id && !row.movedOut &&
      model.grants.some(grant => grant.role === 'tenant' && grant.active && grant.scope === row.id));
    const campaignLease = model.tenancies.find(row => !row.movedOut &&
      model.grants.some(grant => grant.role === 'tenant' && grant.active && grant.scope === row.id) &&
      model.units.some(unit => unit.id === row.unit && typeof unit.houseNumber === 'string' && unit.houseNumber) &&
      !model.enquiries.some(enquiry => enquiry.tenancy === row.id && enquiry.status === 'new'));
    const campaignUnit = model.units.find(row => row.id === campaignLease?.unit);
    return { id: property.id, accountId: model.collection.accounts[0].id, unitId: unit.id, unitCode: unit.code, block: unit.block,
      tenancyId: tenantLease?.id, campaignTenancyId: campaignLease?.id, campaignUnitCode: campaignUnit?.code,
      campaignHouseNumber: campaignUnit?.houseNumber };
  });
  expect(property.tenancyId).toBeTruthy();
  expect(property.campaignTenancyId).toBeTruthy();
  expect(property.campaignHouseNumber).toBeTruthy();
  await page.goto('/?view=units&scope=' + encodeURIComponent(property.id));
  const unitRow = page.getByRole('row').filter({ hasText: property.unitCode });
  await unitRow.getByText('Edit unit', { exact: true }).click();
  const unitForm = unitRow.locator('details.ops-reveal');
  await unitForm.getByLabel('Registered house number (optional)').fill('B04');
  await unitForm.getByRole('button', { name: 'Save unit' }).click();
  await expect.poll(() => page.evaluate(async unitId => {
    const workspace = await fetch('/api/v1/workspace').then(response => response.json());
    const property = workspace.properties.find(row => row.name === 'Acacia Court');
    const model = await fetch('/api/v1/properties/' + property.id + '/operations').then(response => response.json());
    return model.units.find(row => row.id === unitId)?.houseNumber;
  }, property.unitId)).toBe('B04');
  await page.goto('/?view=settings&scope=' + encodeURIComponent(property.id));
  await expect(page.getByRole('heading', { name: 'Property settings' })).toBeVisible();
  await page.getByText('Add a PayBill channel', { exact: true }).click();
  const form = page.locator('details.ops-reveal').filter({ hasText: 'Add a PayBill channel' });
  await form.getByLabel('Channel name').fill('Synthetic structured E2E');
  await form.getByLabel('PayBill number').fill('9990001');
  await form.getByLabel('Receiving account').selectOption(property.accountId);
  await form.getByLabel('What the tenant enters as the account').selectOption('structured');
  await form.getByLabel('Account prefix').fill('TEST123');
  const previewBuilding = form.getByRole('combobox').nth(4);
  const block = await previewBuilding.inputValue();
  await form.getByLabel(block, { exact: true }).fill('NORTH');
  await previewBuilding.selectOption(block);
  await form.getByLabel('Preview building code', { exact: true }).fill('NORTH');
  await form.getByLabel('Preview house number').fill('004');
  await expect(form.getByText('Generated account number: TEST123#NORTH004')).toBeVisible();
  await form.getByLabel('Reason for the change').fill('Synthetic in-memory structured reference browser test.');
  await page.screenshot({ path: 'test-results/experience-slice-01/evidence/structured-reference-settings.png', fullPage: true });
  await form.getByRole('button', { name: 'Send PayBill change for review' }).click();
  await expect(page.getByText('Synthetic structured E2E', { exact: false }).first()).toBeVisible();

  const proposalId = await page.evaluate(async propertyId => {
    const model = await fetch('/api/v1/properties/' + propertyId + '/operations').then(response => response.json());
    return model.collection.proposals.find(row => row.channel?.label === 'Synthetic structured E2E')?.id;
  }, property.id);
  expect(proposalId).toBeTruthy();
  const browser = page.context().browser();
  const financeContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const financePage = await financeContext.newPage();
    await signIn(financePage, 'finance');
    await financePage.goto('/?view=settings&scope=' + encodeURIComponent(property.id) + '&target=' + encodeURIComponent(proposalId));
    const proposal = financePage.locator('details.ops-record').filter({ hasText: 'Synthetic structured E2E' });
    await expect(proposal).toBeVisible();
    await proposal.getByLabel('Decision').selectOption('approved');
    await proposal.getByLabel('Review note and source reference').fill('Independent synthetic browser rehearsal review.');
    await proposal.getByRole('button', { name: 'Save PayBill decision' }).click();
    await expect.poll(() => financePage.evaluate(async propertyId => {
      const model = await fetch('/api/v1/properties/' + propertyId + '/operations').then(response => response.json());
      return model.collection.proposals.find(row => row.channel?.label === 'Synthetic structured E2E')?.status;
    }, property.id)).toBe('approved');
  } finally { await financeContext.close(); }

  await page.goto('/?view=settings&scope=' + encodeURIComponent(property.id));
  const migration = page.locator('section.card').filter({ hasText: 'Bulk reference migration' });
  const structuredChannelId = await page.evaluate(async propertyId => {
    const model = await fetch('/api/v1/properties/' + propertyId + '/operations').then(response => response.json());
    return model.collection.channels.find(row => row.label === 'Synthetic structured E2E')?.id;
  }, property.id);
  await migration.getByRole('combobox').nth(0).selectOption(structuredChannelId);
  await migration.getByRole('combobox').nth(1).selectOption(property.block);
  await migration.getByLabel('Payment building code', { exact: true }).fill('NORTH');
  await migration.getByLabel('Reason and source evidence for the migration').fill('Synthetic in-memory reference migration browser test.');
  await migration.getByRole('button', { name: 'Preview references' }).click();
  await expect(migration.getByRole('region', { name: 'Bulk reference migration preview' })).toContainText('TEST123#NORTHB04');
  await migration.getByRole('button', { name: 'Submit selected references for review' }).click();
  const migrationStatus = () => page.evaluate(async propertyId => {
    const model = await fetch('/api/v1/properties/' + propertyId + '/operations').then(response => response.json());
    return model.collection?.proposals?.filter(row => row.kind === 'migration').map(({ id, status }) => ({ id, status })) ?? [];
  }, property.id);
  await expect.poll(migrationStatus, { timeout: 10_000 }).toContainEqual(expect.objectContaining({ status: 'review' }));
  const migrationId = await page.evaluate(async propertyId => {
    const model = await fetch('/api/v1/properties/' + propertyId + '/operations').then(response => response.json());
    return model.collection.proposals.find(row => row.kind === 'migration' && row.status === 'review')?.id;
  }, property.id);
  expect(migrationId).toBeTruthy();

  const reviewerContext = await page.context().browser().newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const reviewerPage = await reviewerContext.newPage();
    await signIn(reviewerPage, 'finance');
    await reviewerPage.goto('/?view=settings&scope=' + encodeURIComponent(property.id) + '&target=' + encodeURIComponent(migrationId));
    const proposal = reviewerPage.locator('details.ops-record').filter({ hasText: 'Building reference migration' });
    await expect(proposal).toBeVisible();
    await proposal.getByLabel('Decision').selectOption('approved');
    await proposal.getByLabel('Review note and evidence reference').fill('Independent synthetic migration preview rechecked.');
    await proposal.getByRole('button', { name: 'Review migration' }).click();
    await expect.poll(() => reviewerPage.evaluate(async propertyId => {
      const model = await fetch('/api/v1/properties/' + propertyId + '/operations').then(response => response.json());
      return model.collection.proposals.find(row => row.id === new URL(location.href).searchParams.get('target'))?.status;
    }, property.id)).toBe('approved');
  } finally { await reviewerContext.close(); }

  const tenantContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const tenantPage = await tenantContext.newPage();
    await signIn(tenantPage, 'tenant');
    await expect(tenantPage.getByRole('heading', { name: 'Your home' })).toBeVisible();
    await expect(tenantPage.locator('.portal-context-heading')).toContainText('Acacia Court');
    await expect(tenantPage.getByText('TEST123#NORTHB04', { exact: true })).toBeVisible();
    await expect(tenantPage.getByRole('button', { name: 'Copy PayBill number' })).toBeVisible();
    await expect(tenantPage.getByRole('button', { name: 'Copy account number' })).toBeVisible();
    await expect(tenantPage.getByText(/Open M-PESA, choose Lipa na M-PESA/)).toBeVisible();
    await tenantPage.screenshot({ path: 'test-results/experience-slice-01/evidence/tenant-payment-copy-mobile.png', fullPage: true });
    await tenantPage.getByRole('button', { name: 'My HOUZEY account' }).click();
    await tenantPage.getByRole('button', { name: /Language/ }).click();
    await tenantPage.getByRole('radio', { name: 'Kiswahili' }).check();
    await expect(tenantPage.getByRole('button', { name: 'Nakili nambari ya PayBill' })).toBeVisible();
    await expect(tenantPage.getByRole('button', { name: 'Nakili nambari ya akaunti' })).toBeVisible();
    await expect(tenantPage.getByText(/Fungua M-PESA/)).toBeVisible();
  } finally { await tenantContext.close(); }

  const stagedBookId = await page.evaluate(async propertyId => {
    const books = await fetch('/api/v1/books').then(response => response.json());
    const book = books.filter(row => row.propertyId === propertyId).sort((a, b) => b.period.localeCompare(a.period))[0];
    if (!book || book.stage !== 'setup') throw new Error('The isolated property needs its open monthly book before the campaign preview.');
    const generated = await fetch('/api/v1/properties/' + propertyId + '/operations/rent-roll?period=' + encodeURIComponent(book.period));
    if (!generated.ok) throw new Error('Could not generate the isolated monthly rent roll.');
    const response = await fetch('/api/v1/books/' + book.id + '/commands/rent-roll', {
      method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({ version: book.version, input: await generated.json() }),
    });
    if (!response.ok) throw new Error('Could not stage the isolated monthly rent roll: ' + (await response.json()).error);
    return book.id;
  }, property.id);
  const bookReviewerContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const bookReviewerPage = await bookReviewerContext.newPage();
    await signIn(bookReviewerPage, 'reviewer');
    await expect.poll(() => bookReviewerPage.evaluate(async bookId => {
      const response = await fetch('/api/v1/books');
      if (!response.ok) return '';
      const books = await response.json();
      return books.find(row => row.id === bookId)?.stage ?? '';
    }, stagedBookId)).toBe('rent_review');
    const issued = await bookReviewerPage.evaluate(async bookId => {
      const books = await fetch('/api/v1/books').then(response => response.json());
      const book = books.find(row => row.id === bookId);
      const response = await fetch('/api/v1/books/' + bookId + '/commands/issue-bills', {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({ version: book.version, input: { confirm: true } }),
      });
      if (!response.ok) throw new Error('Could not independently issue the isolated monthly bills: ' + (await response.json()).error);
      return response.json();
    }, stagedBookId);
    expect(issued.stage).toBe('issued');
  } finally { await bookReviewerContext.close(); }

  const campaignContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const campaignPage = await campaignContext.newPage();
    await signIn(campaignPage, 'manager');
    await campaignPage.goto('/?view=messages&scope=' + encodeURIComponent(property.id));
    await campaignPage.getByRole('button', { name: 'Broadcasts', exact: true }).click();
    await expect(campaignPage.getByRole('heading', { name: 'Tenant broadcasts' })).toBeVisible();
    await campaignPage.getByText('New group message', { exact: true }).click();
    const campaignForm = campaignPage.locator('details.ops-reveal').filter({ hasText: 'New group message' });
    await campaignForm.getByLabel('Message template').selectOption('custom');
    await campaignForm.getByLabel('Language').selectOption('en');
    await campaignForm.getByLabel('Select recipients').selectOption('selected');
    const campaignRecipient = campaignForm.locator('.simple-recipient-list label').filter({ hasText: property.campaignUnitCode });
    await expect(campaignRecipient).toHaveCount(1);
    await campaignRecipient.locator('input').check();
    await campaignForm.getByLabel(/Subject; supported fields/).fill('{{property_name}} | {{building_code}} | {{house_number}}');
    await campaignForm.getByLabel(/Message; the same supported fields/)
      .fill('{{property_name}} | {{building_code}} | {{house_number}} | {{paybill}} | {{collection_reference}}');
    await campaignForm.getByRole('button', { name: 'Save broadcast draft' }).click();
    await expect(campaignPage.getByRole('heading', { name: 'Custom broadcast' })).toBeVisible();
    await campaignPage.getByRole('button', { name: 'Preview audience' }).click();
    const preview = campaignPage.locator('section.card').filter({ hasText: 'Status: preview' });
    await expect(preview).toContainText('1 eligible');
    const recipient = preview.getByRole('row').filter({ hasText: property.campaignUnitCode });
    await recipient.getByText('View rendered message', { exact: true }).click();
    const renderedReference = 'TEST123#NORTH' + property.campaignHouseNumber;
    await expect(recipient).toContainText('Acacia Court | NORTH | ' + property.campaignHouseNumber);
    await expect(recipient).toContainText('Acacia Court | NORTH | ' + property.campaignHouseNumber + ' | 9990001 | ' + renderedReference);
    await expect(recipient).not.toContainText(/{{|}}/);
    await expect(preview).toContainText('Status: preview');
  } finally { await campaignContext.close(); }
});
