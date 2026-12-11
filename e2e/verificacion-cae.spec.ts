import { expect, Page, test } from '@playwright/test';

// E69: la factura de proveedor con CAE se guarda siempre; sin certificado (ambiente simulado) queda "Sin verificar" con el motivo
const unico = String(Date.now()).slice(-7);
const PROVEEDOR = 'Transportes Ruta 9 S.A.';

async function ingresar(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@demo.com');
  await page.getByLabel('Contraseña').fill('admin1234');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
}

async function elegir(page: Page, etiqueta: string, opcion: string) {
  const caja = page.getByRole('textbox', { name: etiqueta }).first();
  await caja.click();
  if (etiqueta === 'Proveedor') {
    const busqueda = page.waitForResponse((r) => r.url().includes('/api/terceros?') && new URL(r.url()).searchParams.get('q') === opcion, { timeout: 5000 }).catch(() => undefined);
    await caja.fill(opcion);
    await busqueda;
  }
  await page.getByRole('option', { name: opcion, exact: true }).click();
}

test('E69: factura con CAE en ambiente simulado — se guarda y queda sin verificar, con el botón para reintentar', async ({ page }) => {
  await ingresar(page);
  await page.goto('/compras/factura');
  await elegir(page, 'Proveedor', PROVEEDOR);
  await elegir(page, 'Letra', 'A');
  await page.getByLabel('Punto de venta').fill('8');
  await page.getByRole('textbox', { name: /^Número/ }).fill(unico);
  await page.getByLabel('CAE / CAI').fill('74123456789012');
  await page.getByRole('button', { name: 'Renglón directo' }).click();
  await page.getByLabel('Descripción').first().fill(`Servicio ${unico}`);
  await page.getByLabel('Cantidad').first().fill('1');
  await page.getByLabel('Precio unitario').first().fill('1000');
  await page.getByLabel('Total del comprobante (como figura en el papel)').fill('1210');
  await page.getByRole('button', { name: 'Guardar comprobante' }).click();
  await expect(page.getByText(/Comprobante cargado/)).toBeVisible();
  await expect(page.getByText('No se verificó en ARCA: Ambiente simulado: no se consultó a ARCA')).toBeVisible();

  await page.goto('/compras/comprobantes');
  const fila = page.getByRole('row', { name: new RegExp(`0008-0*${Number(unico)}`) });
  await expect(fila.getByText('Sin verificar')).toBeVisible();
  await fila.click();
  const detalle = page.getByRole('dialog');
  await expect(detalle.getByText('CAE 74123456789012')).toBeVisible();
  await expect(detalle.getByText('Sin verificar en ARCA')).toBeVisible();
  await expect(detalle.getByText('Ambiente simulado: no se consultó a ARCA')).toBeVisible();
  await expect(detalle.getByRole('button', { name: 'Verificar en ARCA' })).toBeVisible();
});
