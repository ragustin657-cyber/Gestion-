import { expect, Page, test } from '@playwright/test';

async function ingresar(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
}

test('costo por depósito: encender la casilla y ver el valor de cada depósito', async ({ page }) => {
  test.setTimeout(90000);
  await ingresar(page, 'admin@demo.com', 'admin1234');
  await page.goto('/admin/stock');
  await page.getByLabel('Costo promedio por depósito').click();
  await expect(page.getByText('Se valuará el stock de cada depósito al costo promedio actual')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Configuración guardada')).toBeVisible();

  await page.goto('/stock/existencias');
  await expect(page.getByText(/Depósito central: [\d.,]+ \(\$/).first()).toBeVisible();
});
