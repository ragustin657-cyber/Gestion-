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

test('ventas: factura con bonificación por renglón y descuento general', async ({ page }) => {
  test.setTimeout(90000);
  await ingresar(page, 'facturacion@demo.com', 'facturacion1234');
  await page.goto('/ventas/comprobante');
  await elegir(page, 'Cliente', 'Consumidor Final');
  await expect(page.getByRole('heading', { name: 'Factura B' })).toBeVisible();
  await elegir(page, 'Punto de venta', /^0002/);
  await page.getByLabel('Descripción').first().fill('Servicio con descuento');
  await page.getByLabel('Precio unitario').first().fill('10000');
  await page.getByLabel('Bonificación %').first().fill('10');
  await page.getByLabel('Descuento general (%)').fill('5');
  await expect(page.getByText('Descuento general 5 %')).toBeVisible();
  await expect(page.getByTestId('total-venta')).toHaveText('Total $ 10.345,50');
  await page.getByRole('button', { name: 'Emitir' }).click();
  await expect(page.getByText('Autorizado', { exact: true })).toBeVisible();
});
