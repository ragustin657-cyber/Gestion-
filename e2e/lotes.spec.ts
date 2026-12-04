import { expect, Page, test } from '@playwright/test';

async function ingresar(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
}

async function elegir(page: Page, etiqueta: string | RegExp, opcion: string | RegExp) {
  await page.getByRole('textbox', { name: etiqueta }).first().click();
  await page.getByRole('option', { name: opcion }).first().click();
}

/** E66: el selector de artículos busca en el servidor; se escribe el código antes de elegir. */
async function elegirArticulo(page: Page, etiqueta: string, codigo: string) {
  const caja = page.getByRole('textbox', { name: etiqueta }).first();
  await caja.click();
  await caja.fill(codigo);
  await page.getByRole('option', { name: new RegExp(`^${codigo} - `) }).first().click();
}

async function apiDesde(page: Page, metodo: string, url: string, body?: unknown) {
  return page.evaluate(async ({ metodo, url, body }) => {
    const s = JSON.parse(localStorage.getItem('gestion.sesion') ?? '{}');
    const r = await fetch(`/api${url}`, { method: metodo, headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json', ...(s.empresaId ? { 'X-Empresa-Id': s.empresaId } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  }, { metodo, url, body });
}

test('lotes: stock inicial con lotes desde la pantalla, salida con la propuesta y la consulta de lotes y vencimientos', async ({ page }) => {
  test.setTimeout(90000);
  await ingresar(page, 'admin@demo.com', 'admin1234');
  const art = await apiDesde(page, 'POST', '/articulos', { codigo: 'LOT-E61', descripcion: 'Yogur E61', alicuotaIva: 21, controlaStock: true, controlLote: 'LOTE' });
  expect(art.status).toBe(201);

  await page.goto('/stock/inicial');
  await elegir(page, 'Depósito', 'Depósito central');
  await elegir(page, 'Contrapartida', /3\.2\.01/);
  await elegirArticulo(page, 'Artículo', 'LOT-E61');
  await page.getByRole('button', { name: 'Agregar' }).click();
  await page.getByRole('textbox', { name: 'Cantidad LOT-E61' }).fill('10');
  await page.getByRole('textbox', { name: 'Costo LOT-E61' }).fill('100');
  await page.getByRole('button', { name: 'Lotes de LOT-E61' }).click();
  await page.getByLabel('Lote 1', { exact: true }).fill('Y-ENE');
  await page.getByLabel('Vencimiento').first().fill('2027-01-15');
  await page.getByLabel('Cantidad del lote 1').fill('6');
  await page.getByRole('button', { name: 'Agregar lote' }).click();
  await page.getByLabel('Lote 2', { exact: true }).fill('Y-MAR');
  await page.getByLabel('Cantidad del lote 2').fill('4');
  await page.getByRole('button', { name: 'Aceptar' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText(/Documento N° \d+/)).toBeVisible();

  // Salida manual sin elegir lotes: el sistema saca del que vence antes
  await page.goto('/stock/salida');
  await elegir(page, 'Depósito', 'Depósito central');
  await elegir(page, 'Cuenta de la salida', /5\.2\.01/);
  await elegirArticulo(page, 'Artículo', 'LOT-E61');
  await page.getByRole('button', { name: 'Agregar' }).click();
  await page.getByRole('textbox', { name: 'Cantidad LOT-E61' }).fill('2');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText(/Documento N° \d+/)).toBeVisible();

  await page.goto('/stock/lotes');
  await expect(page.getByRole('cell', { name: 'Y-ENE' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Y-ENE.*4/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /Y-MAR.*4/ })).toBeVisible();
});
