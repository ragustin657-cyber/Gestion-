import { expect, Page, test } from '@playwright/test';

async function ingresar(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
}

async function elegir(page: Page, etiqueta: string | RegExp, opcion: string | RegExp) {
  const caja = page.getByRole('textbox', { name: etiqueta }).first();
  await caja.click();
  // E67: clientes y proveedores se buscan en el servidor: se escribe antes de elegir
  if (typeof opcion === 'string' && ['Cliente', 'Clientes', 'Proveedor'].includes(String(etiqueta))) {
    // E67c: se espera la respuesta de esa búsqueda antes de elegir, para no hacer clic mientras la lista cambia
    const busqueda = page.waitForResponse((r) => r.url().includes('/api/terceros?') && new URL(r.url()).searchParams.get('q') === opcion.trim(), { timeout: 5000 }).catch(() => undefined);
    await caja.fill(opcion);
    await busqueda;
  }
  await page.getByRole('option', { name: opcion }).first().click();
}

/** E66: el selector de artículos busca en el servidor; se escribe el código antes de elegir. */
async function elegirArticulo(page: Page, etiqueta: string, codigo: string) {
  const caja = page.getByRole('textbox', { name: etiqueta }).first();
  await caja.click();
  await caja.fill(codigo);
  await page.getByRole('option', { name: new RegExp(`^${codigo} - `) }).first().click();
}

test('descuentos por cantidad: rubro con escala, artículo del rubro y bonificación sugerida en la factura', async ({ page }) => {
  test.setTimeout(90000);
  await ingresar(page, 'admin@demo.com', 'admin1234');
  await page.goto('/maestros/rubros-articulos');
  await page.getByRole('button', { name: 'Nuevo' }).click();
  await page.getByRole('dialog').getByLabel('Nombre').fill('Almacén');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('button', { name: 'Escalas de Almacén' }).click();
  await page.getByRole('button', { name: 'Agregar escala' }).click();
  await page.getByLabel('Desde cantidad 1').fill('10');
  await page.getByLabel('% de descuento 1').fill('5');
  await page.getByRole('button', { name: 'Guardar escalas' }).click();
  await expect(page.getByText('Escalas guardadas')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.goto('/maestros/articulos');
  await page.getByPlaceholder(/Buscar/).fill('AZU-1K');
  await page.getByRole('cell', { name: 'AZU-1K', exact: true }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Rubro' }).click();
  await page.getByRole('option', { name: 'Almacén' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('cell', { name: 'Almacén', exact: true })).toBeVisible();

  await page.goto('/ventas/comprobante');
  await elegir(page, 'Cliente', 'Constructora Norte S.R.L.');
  await elegirArticulo(page, 'Artículo', 'AZU-1K');
  await page.getByRole('textbox', { name: 'Cantidad' }).fill('10');
  await expect(page.getByRole('textbox', { name: 'Bonificación %' })).toHaveValue('5');
});
