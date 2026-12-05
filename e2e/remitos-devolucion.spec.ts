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

test('remitos de devolución: devolver parte de un remito de entrega y verlo en la consulta', async ({ page }) => {
  test.setTimeout(90000);
  await ingresar(page, 'admin@demo.com', 'admin1234');
  await page.goto('/ventas/pedido');
  await elegir(page, 'Cliente', 'Supermercados Litoral S.A.');
  await elegirArticulo(page, 'Artículo', 'LAM-LED');
  await page.getByRole('textbox', { name: 'Cantidad' }).fill('4');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText(/Pedido N° \d+ guardado/)).toBeVisible();

  await page.goto('/ventas/remito');
  await elegir(page, 'Cliente', 'Supermercados Litoral S.A.');
  await page.getByRole('checkbox', { name: /Entregar Lámpara/ }).first().check();
  await page.getByRole('textbox', { name: /Cantidad Lámpara/ }).first().fill('4');
  await page.getByRole('button', { name: 'Confirmar remito' }).click();
  await expect(page.getByText(/Remito R \d{4}-\d{8} registrado/)).toBeVisible();

  await page.goto('/ventas/remito-devolucion');
  await elegir(page, 'Cliente', 'Supermercados Litoral S.A.');
  await page.getByRole('textbox', { name: /Devolver Lámpara/ }).first().fill('1');
  await page.getByRole('button', { name: 'Confirmar devolución' }).click();
  await expect(page.getByText(/Remito de devolución R \d{4}-\d{8} registrado/).first()).toBeVisible();

  await page.goto('/ventas/remitos');
  await expect(page.getByRole('cell', { name: 'Devolución' }).first()).toBeVisible();
});
