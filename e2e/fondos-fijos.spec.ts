import { expect, Page, test } from '@playwright/test';

async function ingresar(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
}

test('E72: la pantalla de fondos fijos lista los fondos y abre una rendición nueva', async ({ page }) => {
  await ingresar(page, 'tesorero@demo.com', 'tesorero1234');
  await page.goto('/tesoreria/fondos-fijos');
  await expect(page.getByRole('heading', { name: 'Fondos fijos' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Rendido a reponer' })).toBeVisible();
  await page.getByRole('button', { name: 'Nueva rendición' }).click();
  await expect(page.getByRole('dialog').getByText('Nueva rendición de fondo fijo')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Agregar gasto' })).toBeVisible();
});
