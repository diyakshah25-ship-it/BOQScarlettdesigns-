import { expect, test } from '@playwright/test';

test('BOQ editor: the mouse wheel over a number box does not change it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('cell', { name: 'Mamta Verma Residence' }).or(page.getByRole('button', { name: 'Mamta Verma Residence' })).first().click();
  await page.getByRole('navigation').getByRole('button', { name: 'BOQ', exact: true }).click();

  const qty = page.getByLabel('Qty, line 3', { exact: true });
  const rate = page.getByLabel('Unit rate, line 3', { exact: true });
  await expect(qty).toHaveValue('1');
  await rate.fill('2500');
  for (const box of [qty, rate]) {
    await box.click();
    await box.hover();
    // One way only, so steps cannot cancel out.
    await page.mouse.wheel(0, -100);
    await page.mouse.wheel(0, -100);
    await page.keyboard.press('ArrowUp');
  }
  await expect(qty).toHaveValue('1');
  await expect(rate).toHaveValue('2500');

  // Typing still works.
  await qty.fill('4');
  await expect(qty).toHaveValue('4');
  await rate.press('Tab');
  await expect(page.getByRole('row', { name: /Office Table/ }).getByText('10,000.00')).toBeVisible();
});
