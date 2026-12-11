import { expect, Page, test } from '@playwright/test';

async function ingresar(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
}

test('E74: el administrador carga una nota a los estados contables y abre el anexo de gastos', async ({ page }) => {
  await ingresar(page, 'admin@demo.com', 'admin1234');
  await page.goto('/contabilidad/notas');
  await expect(page.getByRole('heading', { name: 'Notas a los estados contables' })).toBeVisible();
  const titulo = `Bases de presentación ${Date.now()}`;
  await page.getByRole('button', { name: 'Nueva nota' }).click();
  await page.getByRole('dialog').getByLabel('Título').fill(titulo);
  await page.getByRole('dialog').getByLabel('Texto').fill('Los estados contables se presentan en pesos.');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('cell', { name: titulo })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Juego completo (PDF)' })).toBeEnabled();
  await page.goto('/contabilidad/anexo-gastos');
  await expect(page.getByRole('heading', { name: 'Anexo de gastos' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Comercialización' })).toBeVisible();
});
