import { expect, Page, test } from '@playwright/test';

async function ingresar(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
}

test('E70: cerrar la caja con el arqueo, reabrirla y ver la diferencia de cambio', async ({ page }) => {
  await ingresar(page, 'tesorero@demo.com', 'tesorero1234');
  await page.goto('/tesoreria/arqueo');
  // Fecha antigua: el cierre no bloquea los movimientos de las otras pruebas
  await page.getByRole('textbox', { name: 'Fecha' }).fill('2020-01-01');
  await page.getByRole('textbox', { name: 'Caja' }).click();
  await page.getByRole('option', { name: /^Caja principal/ }).click();
  await page.getByRole('button', { name: 'Agregar billete o moneda' }).click();
  await page.getByLabel('Valor 1').fill('1000');
  await page.getByLabel('Cantidad 1').fill('0');
  await expect(page.getByLabel('Efectivo contado')).toHaveValue('0');
  await page.getByLabel('Cerrar la caja hasta esta fecha').check();
  await page.getByRole('button', { name: 'Registrar arqueo' }).click();
  await expect(page.getByText(/Arqueo \d+ registrado: caja cerrada/)).toBeVisible();
  const fila = page.getByRole('row').filter({ hasText: '01/01/2020' }).first();
  await expect(fila.getByRole('cell', { name: 'Sí', exact: true })).toBeVisible();

  await fila.getByRole('button', { name: 'Ver' }).click();
  await expect(page.getByRole('dialog').getByText(/Caja cerrada/)).toBeVisible();
  await page.keyboard.press('Escape');

  await fila.getByRole('button', { name: 'Reabrir' }).click();
  await page.getByLabel('Motivo de la reapertura').fill('Prueba e2e');
  await page.getByRole('button', { name: 'Confirmar reapertura' }).click();
  await expect(page.getByText('Caja reabierta')).toBeVisible();
  await expect(fila.getByRole('cell', { name: 'Reabierto', exact: true })).toBeVisible();

  await page.goto('/tesoreria/diferencia-cambio');
  await expect(page.getByRole('heading', { name: 'Diferencia de cambio de tesorería' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Valor en pesos' })).toBeVisible();
});
