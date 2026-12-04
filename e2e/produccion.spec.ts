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

test('producción: fórmula, orden desde la fórmula y terminar una parte', async ({ page }) => {
  test.setTimeout(90000);
  await ingresar(page, 'admin@demo.com', 'admin1234');
  const prod = await apiDesde(page, 'POST', '/articulos', { codigo: 'PRD-E63', descripcion: 'Pan E63', alicuotaIva: 21, controlaStock: true });
  const ins = await apiDesde(page, 'POST', '/articulos', { codigo: 'INS-E63', descripcion: 'Harina E63', alicuotaIva: 21, controlaStock: true });
  expect([prod.status, ins.status]).toEqual([201, 201]);
  const cuentas = (await apiDesde(page, 'GET', '/plan-cuentas/imputables')).body as { id: string; codigo: string }[];
  const depositos = (await apiDesde(page, 'GET', '/depositos')).body as { id: string; codigo: string }[];
  const ini = await apiDesde(page, 'POST', '/stock/documentos', {
    tipo: 'INICIAL', fecha: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date()), depositoId: depositos.find((d) => d.codigo === 'CEN')!.id, conAsiento: true, cuentaContableId: cuentas.find((c) => c.codigo === '3.2.01')!.id,
    renglones: [{ articuloId: ins.body.id, cantidad: 100, costoUnitario: 10 }],
  });
  expect(ini.status).toBe(201);

  // Fórmula: 2 de harina por unidad, conversión 5
  await page.goto('/produccion/formulas');
  await page.getByRole('button', { name: 'Nueva fórmula' }).click();
  await elegirArticulo(page, 'Producto', 'PRD-E63');
  await elegirArticulo(page, 'Insumo 1', 'INS-E63');
  await page.getByLabel('Cantidad del insumo 1').fill('2');
  await page.getByLabel('Costo de conversión por unidad').fill('5');
  await elegir(page, 'Cuenta del costo de conversión', /5\.2\.01/);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Fórmula guardada')).toBeVisible();
  await expect(page.getByRole('row', { name: /PRD-E63.*Activa/ })).toBeVisible();

  // Orden de 10 desde la fórmula
  await page.goto('/produccion/ordenes');
  await page.getByRole('button', { name: 'Nueva orden' }).click();
  await elegirArticulo(page, 'Producto', 'PRD-E63');
  await expect(page.getByLabel('Cantidad por unidad del insumo 1')).toHaveValue('2');
  await page.getByLabel('Cantidad', { exact: true }).fill('10');
  await elegir(page, 'Depósito de los insumos', 'Depósito central');
  await page.getByRole('button', { name: 'Crear orden' }).click();
  await expect(page.getByText(/Orden de producción N° \d+/)).toBeVisible();
  await expect(page.getByText('Pendiente', { exact: true })).toBeVisible();

  // Terminar 4: queda en curso
  await page.getByRole('button', { name: 'Terminar' }).click();
  await page.getByLabel('Cantidad terminada').fill('4');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Parte registrada')).toBeVisible();
  await expect(page.getByText('En curso', { exact: true })).toBeVisible();
  await expect(page.getByRole('row', { name: /\d+-1.*4.*80,00.*20,00/ })).toBeVisible();

  await page.goto('/stock/existencias');
  await expect(page.getByRole('row', { name: /PRD-E63/ })).toBeVisible();
});
