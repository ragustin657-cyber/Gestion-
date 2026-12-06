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

async function apiDesde(page: Page, metodo: string, url: string, body?: unknown) {
  return page.evaluate(async ({ metodo, url, body }) => {
    const s = JSON.parse(localStorage.getItem('gestion.sesion') ?? '{}');
    const r = await fetch(`/api${url}`, { method: metodo, headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json', ...(s.empresaId ? { 'X-Empresa-Id': s.empresaId } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  }, { metodo, url, body });
}

test('devolución al proveedor: sale del stock y queda pendiente de nota de crédito', async ({ page }) => {
  test.setTimeout(90000);
  await ingresar(page, 'admin@demo.com', 'admin1234');
  // Artículo con stock inicial en el depósito central
  const art = await apiDesde(page, 'POST', '/articulos', { codigo: 'DEV-E60', descripcion: 'Caja de tornillos E60', alicuotaIva: 21, controlaStock: true });
  expect(art.status).toBe(201);
  const cuentas = (await apiDesde(page, 'GET', '/plan-cuentas/imputables')).body as { id: string; codigo: string }[];
  const depositos = (await apiDesde(page, 'GET', '/depositos')).body as { id: string; codigo: string }[];
  const ini = await apiDesde(page, 'POST', '/stock/documentos', {
    tipo: 'INICIAL', fecha: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date()), depositoId: depositos.find((d) => d.codigo === 'CEN')!.id, conAsiento: true, cuentaContableId: cuentas.find((c) => c.codigo === '3.2.01')!.id,
    renglones: [{ articuloId: art.body.id, cantidad: 10, costoUnitario: 100 }],
  });
  expect(ini.status).toBe(201);

  await page.goto('/compras/devolucion-proveedor');
  await elegir(page, 'Proveedor', 'Distribuidora Andina S.A.');
  await elegir(page, 'Depósito', /Depósito central/);
  await elegirArticulo(page, 'Artículo 1', 'DEV-E60');
  await page.getByRole('textbox', { name: 'Cantidad 1' }).fill('3');
  await page.getByRole('button', { name: 'Confirmar devolución' }).click();
  await expect(page.getByText(/Devolución al proveedor R \d{4}-\d{8} registrada: queda pendiente/)).toBeVisible();

  await page.goto('/compras/devoluciones');
  await expect(page.getByRole('cell', { name: 'Pendiente de NC' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cerrar pendiente' }).first()).toBeVisible();
});
