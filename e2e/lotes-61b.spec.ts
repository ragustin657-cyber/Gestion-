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

test('lotes 61b: transferencia de un artículo con lote entre depósitos', async ({ page }) => {
  test.setTimeout(90000);
  await ingresar(page, 'admin@demo.com', 'admin1234');
  const dep2 = await apiDesde(page, 'POST', '/depositos', { codigo: 'E61B', nombre: 'Depósito norte' });
  expect(dep2.status).toBe(201);
  const art = await apiDesde(page, 'POST', '/articulos', { codigo: 'LOT-61B', descripcion: 'Queso 61b', alicuotaIva: 21, controlaStock: true, controlLote: 'LOTE' });
  expect(art.status).toBe(201);
  const cuentas = (await apiDesde(page, 'GET', '/plan-cuentas/imputables')).body as { id: string; codigo: string }[];
  const depositos = (await apiDesde(page, 'GET', '/depositos')).body as { id: string; codigo: string }[];
  const ini = await apiDesde(page, 'POST', '/stock/documentos', {
    tipo: 'INICIAL', fecha: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date()), depositoId: depositos.find((d) => d.codigo === 'CEN')!.id, conAsiento: true, cuentaContableId: cuentas.find((c) => c.codigo === '3.2.01')!.id,
    renglones: [{ articuloId: art.body.id, cantidad: 5, costoUnitario: 100, lotes: [{ codigo: 'Q-61B', vencimiento: '2027-05-01', cantidad: 5 }] }],
  });
  expect(ini.status).toBe(201);

  await page.goto('/stock/transferencia');
  await elegir(page, 'Depósito de origen', 'Depósito central');
  await elegir(page, 'Depósito de destino', 'Depósito norte');
  await elegirArticulo(page, 'Artículo', 'LOT-61B');
  await page.getByRole('button', { name: 'Agregar' }).click();
  await page.getByRole('textbox', { name: 'Cantidad LOT-61B' }).fill('2');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText(/Documento N° \d+/)).toBeVisible();

  await page.goto('/stock/lotes');
  await expect(page.getByRole('row', { name: /Q-61B.*Depósito norte.*2/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /Q-61B.*Depósito central.*3/ })).toBeVisible();
});
