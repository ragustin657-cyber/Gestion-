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

test('ventas: pedido, remito parcial y factura del remito', async ({ page }) => {
  test.setTimeout(90000);
  await ingresar(page, 'facturacion@demo.com', 'facturacion1234');

  await page.goto('/ventas/pedido');
  await elegir(page, 'Cliente', 'Constructora Norte S.R.L.');
  await elegirArticulo(page, 'Artículo', 'YER-1K');
  await expect(page.getByRole('textbox', { name: 'Precio unitario' })).toHaveValue('4800');
  await page.getByRole('textbox', { name: 'Cantidad' }).fill('30');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText(/Pedido N° \d+ guardado/)).toBeVisible();

  await page.goto('/ventas/remito');
  await elegir(page, 'Cliente', 'Constructora Norte S.R.L.');
  await page.getByRole('checkbox', { name: /Entregar Yerba/ }).check();
  await page.getByRole('textbox', { name: /Cantidad Yerba/ }).fill('20');
  await page.getByRole('button', { name: 'Confirmar remito' }).click();
  await expect(page.getByText(/Remito R \d{4}-\d{8} registrado/)).toBeVisible();

  await page.goto('/ventas/comprobante');
  await elegir(page, 'Cliente', 'Constructora Norte S.R.L.');
  await elegir(page, 'Punto de venta', /0002/);
  await page.getByRole('button', { name: 'Agregar desde remitos y pedidos' }).click();
  await page.getByRole('checkbox', { name: /Elegir R \d{4}-/ }).first().check();
  await page.getByRole('button', { name: 'Agregar', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Precio unitario' }).last()).toHaveValue('4800');
  await page.getByRole('button', { name: 'Emitir' }).click();
  await expect(page.getByText(/autorizada/)).toBeVisible();

  await page.goto('/ventas/pedidos');
  await expect(page.getByText('Parcialmente entregado').first()).toBeVisible();
});
