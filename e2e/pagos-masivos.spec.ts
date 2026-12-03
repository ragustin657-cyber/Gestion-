import { expect, Page, test } from '@playwright/test';

async function ingresar(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
}

async function apiDesde(page: Page, metodo: string, url: string, body?: unknown) {
  return page.evaluate(async ({ metodo, url, body }) => {
    const s = JSON.parse(localStorage.getItem('gestion.sesion') ?? '{}');
    const r = await fetch(`/api${url}`, { method: metodo, headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json', ...(s.empresaId ? { 'X-Empresa-Id': s.empresaId } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  }, { metodo, url, body });
}

const numeroOP = (n: number) => `0001-${String(n).padStart(8, '0')}`;

test('pagos masivos: formato de la cuenta, lote con archivo y confirmación', async ({ page }) => {
  test.setTimeout(120000);
  await ingresar(page, 'admin@demo.com', 'admin1234');
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());

  // Proveedor con CBU, factura y orden de pago aprobada (por debajo del límite de aprobación)
  const prov = await apiDesde(page, 'POST', '/terceros', {
    esProveedor: true, razonSocial: 'Proveedor Lote E65', cuit: '30717650650', condicionIva: 'RESPONSABLE_INSCRIPTO', cbu: '2850590940090418135201',
  });
  expect(prov.status).toBe(201);
  const fc = await apiDesde(page, 'POST', '/compras/comprobantes', {
    terceroId: prov.body.id, tipo: 'FACTURA', letra: 'A', puntoVenta: 65, numero: 1, fechaEmision: hoy, fechaContable: hoy, monedaCodigo: 'ARS', cotizacion: null,
    totalDeclarado: 1210, renglones: [{ origen: 'DIRECTO', descripcion: 'Servicio', cantidad: 1, precioUnitario: 1000, alicuotaIva: 21 }],
  });
  expect(fc.status).toBe(201);
  const pend = (await apiDesde(page, 'GET', `/pagos/pendientes?terceroId=${prov.body.id}`)).body as { movimientoId: string }[];
  const op = await apiDesde(page, 'POST', '/pagos/ordenes', { terceroId: prov.body.id, fecha: hoy, imputaciones: [{ movimientoId: pend[0].movimientoId, importe: 1210 }] });
  const conf = await apiDesde(page, 'POST', `/pagos/ordenes/${op.body.id}/confirmar`, { version: op.body.version });
  expect(conf.body.estado).toBe('APROBADA');

  // Cuenta bancaria propia del recorrido: la del demo puede estar conciliada por otras pruebas
  const demo = ((await apiDesde(page, 'GET', '/tesoreria/cuentas-bancarias')).body as { bancoId: string; cuentaContableId: string; banco: { nombre: string }; monedaCodigo: string }[]).find((c) => c.monedaCodigo === 'ARS')!;
  const cta = await apiDesde(page, 'POST', '/tesoreria/cuentas-bancarias', { bancoId: demo.bancoId, numero: 'E65-1', monedaCodigo: 'ARS', cuentaContableId: demo.cuentaContableId });
  expect(cta.status).toBe(201);
  const nombreCuenta = `${demo.banco.nombre} - E65-1`;

  // Formato de archivo de la cuenta: el ejemplo genérico
  await page.goto('/maestros/tesoreria');
  await page.getByRole('tab', { name: 'Formatos de archivo de pago' }).click();
  await page.getByRole('textbox', { name: 'Cuenta bancaria' }).click();
  await page.getByRole('option', { name: new RegExp(nombreCuenta) }).first().click();
  await page.getByRole('button', { name: 'Cargar ejemplo genérico' }).click();
  await expect(page.getByLabel('Dato del detalle 3')).toHaveValue('CBU_PROVEEDOR');
  await page.getByRole('button', { name: 'Vista previa' }).click();
  await expect(page.getByText(/^H/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Guardar formato' }).click();
  await expect(page.getByText('Formato guardado')).toBeVisible();

  // Nuevo lote con la orden
  await page.goto('/pagos/lotes');
  await page.getByRole('link', { name: 'Nuevo lote' }).click();
  await page.getByLabel('Cuenta bancaria').selectOption({ label: `${nombreCuenta} · ARS` });
  const incluir = page.getByRole('checkbox', { name: `Incluir ${numeroOP(conf.body.numero)}` });
  await incluir.check();
  await expect(page.getByText(/Seleccionadas: 1/)).toBeVisible();
  await page.getByRole('button', { name: 'Generar archivo' }).click();
  await expect(page.getByText('Lote generado: baje el archivo y súbalo al banco')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Lote de pago \d+/ })).toBeVisible();
  await expect(page.getByText('Generado', { exact: true })).toBeVisible();
  expect((await apiDesde(page, 'GET', `/pagos/ordenes/${op.body.id}`)).body.estado).toBe('ENVIADA_BANCO');

  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Bajar archivo' }).click();
  expect((await descarga).suggestedFilename()).toMatch(/^pagos-\d+-\d{8}\.txt$/);

  // Confirmación: el banco la pagó
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar lote' }).click();
  await expect(page.getByText('Lote confirmado')).toBeVisible();
  await expect(page.getByText('Confirmado', { exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Pagada', exact: true })).toBeVisible();
  const pagada = (await apiDesde(page, 'GET', `/pagos/ordenes/${op.body.id}`)).body;
  expect(pagada.estado).toBe('PAGADA');
  expect(pagada.medios[0]).toMatchObject({ tipo: 'TRANSFERENCIA' });
});
