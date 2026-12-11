import { expect, Page, test } from '@playwright/test';

async function ingresar(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
}

test('E75: la pantalla de consolidación abre el alta de un grupo', async ({ page }) => {
  await ingresar(page, 'admin@demo.com', 'admin1234');
  await page.goto('/contabilidad/consolidacion');
  await expect(page.getByRole('heading', { name: 'Consolidación' })).toBeVisible();
  await page.getByRole('button', { name: 'Nuevo grupo' }).click();
  await expect(page.getByRole('dialog').getByText('Nuevo grupo de consolidación')).toBeVisible();
  await expect(page.getByRole('dialog').getByLabel('Otras empresas del grupo')).toBeVisible();
});
