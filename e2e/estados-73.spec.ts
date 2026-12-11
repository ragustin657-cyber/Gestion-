import { expect, Page, test } from '@playwright/test';

async function ingresar(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
}

test('E73: evolución del patrimonio neto y flujo de efectivo con su control', async ({ page }) => {
  await ingresar(page, 'contador@demo.com', 'contador1234');
  await page.goto('/contabilidad/evolucion-pn');
  await expect(page.getByRole('heading', { name: 'Estado de evolución del patrimonio neto' })).toBeVisible();
  await expect(page.getByText('Saldos al cierre')).toBeVisible();
  await expect(page.getByTestId('control-pn')).toBeVisible();
  await page.goto('/contabilidad/flujo-efectivo');
  await expect(page.getByRole('heading', { name: 'Estado de flujo de efectivo' })).toBeVisible();
  await expect(page.getByText('Actividades operativas', { exact: true })).toBeVisible();
  await expect(page.getByTestId('efectivo-cierre')).toBeVisible();
});
