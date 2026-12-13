import { expect, test } from '@playwright/test';

const nombre = `Caja ${String(Date.now()).slice(-6)}`;

test('tableros: el administrador arma uno con disponibilidades y ventas, queda abierto y lo elimina', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@demo.com');
  await page.getByLabel('Contraseña').fill('admin1234');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
  await page.goto('/informes/tablero');
  await expect(page.getByText('Stock valorizado')).toBeVisible();
  await page.getByRole('button', { name: 'Nuevo tablero' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Nombre').fill(nombre);
  for (const c of ['Margen bruto', 'Cobranzas vencidas', 'Deuda vencida', 'Stock valorizado', 'Resultado contra presupuesto', 'Ventas por mes', 'Principales clientes', 'Principales artículos'])
    await dlg.getByRole('button', { name: `Quitar ${c}` }).click();
  await dlg.getByRole('textbox', { name: 'Agregar componente' }).click();
  await page.getByRole('option', { name: 'Disponibilidades' }).click();
  await dlg.getByRole('button', { name: 'Agregar', exact: true }).click();
  await dlg.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Disponibilidades').first()).toBeVisible();
  await expect(page.getByText('Stock valorizado')).toHaveCount(0);
  await page.getByRole('button', { name: 'Personalizar' }).click();
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar tablero' }).click();
  await expect(page.getByText('Stock valorizado')).toBeVisible();
});
