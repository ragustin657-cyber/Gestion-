import { expect, test } from '@playwright/test';

const nombre = `Ventas mensuales ${String(Date.now()).slice(-6)}`;

test('envíos programados: el contador programa un informe, lo pausa y lo elimina', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('contador@demo.com');
  await page.getByLabel('Contraseña').fill('contador1234');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
  await page.goto('/informes/envios');
  await page.getByRole('button', { name: 'Nuevo envío' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Nombre').fill(nombre);
  await dlg.getByLabel('Destinatarios').fill('direccion@demo.com, socio@demo.com');
  await dlg.getByRole('button', { name: 'Guardar' }).click();
  const fila = page.getByRole('row', { name: new RegExp(nombre) });
  await expect(fila.getByText('Mensual, día 1')).toBeVisible();
  await fila.getByRole('button', { name: 'Pausar' }).click();
  await expect(fila.getByText('Pausado')).toBeVisible();
  page.once('dialog', (d) => void d.accept());
  await fila.getByRole('button', { name: 'Eliminar' }).click();
  await expect(page.getByRole('row', { name: new RegExp(nombre) })).toHaveCount(0);
});
