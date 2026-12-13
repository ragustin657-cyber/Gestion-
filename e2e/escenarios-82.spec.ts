import { expect, test } from '@playwright/test';

const nombre = `Alquiler ${String(Date.now()).slice(-6)}`;

test('escenarios: el administrador crea uno con una partida mensual y la ve en el flujo', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@demo.com');
  await page.getByLabel('Contraseña').fill('admin1234');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
  await page.goto('/tesoreria/flujo');
  await expect(page.getByRole('heading', { name: 'Flujo de fondos proyectado' })).toBeVisible();
  await page.getByText('Mes', { exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Otros egresos' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Nuevo escenario' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Nombre').fill(nombre);
  await dlg.getByRole('button', { name: 'Agregar partida' }).click();
  await dlg.getByLabel('Descripción 1').fill('Alquiler');
  await dlg.getByLabel('Importe 1').fill('123456');
  await dlg.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('columnheader', { name: 'Otros egresos' })).toBeVisible();
  await expect(page.getByText('$ 123.456,00').first()).toBeVisible();
  await page.getByRole('button', { name: 'Modificar escenario' }).click();
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar escenario' }).click();
  await expect(page.getByRole('columnheader', { name: 'Otros egresos' })).toHaveCount(0);
});
