import { expect, Page, test } from '@playwright/test';

async function ingresar(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
}

test('E76: la pantalla de distribución de resultados abre con el selector y el historial', async ({ page }) => {
  await ingresar(page, 'admin@demo.com', 'admin1234');
  await page.goto('/contabilidad/distribucion-resultados');
  await expect(page.getByRole('heading', { name: 'Distribución de resultados' })).toBeVisible();
  await expect(page.getByLabel('Fecha de la asamblea')).toBeVisible();
  await expect(page.getByText('Distribuciones registradas', { exact: true })).toBeVisible();
});
