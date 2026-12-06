import { expect, Page, test } from '@playwright/test';

// E68: una OC que cae en un tramo de dos niveles pasa por dos firmas, cada una desde la bandeja de quien le toca
const unico = String(Date.now()).slice(-7);
const PROVEEDOR = 'Transportes Ruta 9 S.A.';
const JEFE = { email: `jefe${unico}@demo.com`, nombre: `Jefe de compras ${unico}`, password: 'jefe123456' };

async function apiDesde(page: Page, metodo: string, url: string, body?: unknown) {
  return page.evaluate(async ({ metodo, url, body }) => {
    const s = JSON.parse(localStorage.getItem('gestion.sesion') ?? '{}');
    const r = await fetch(`/api${url}`, { method: metodo, headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json', ...(s.empresaId ? { 'X-Empresa-Id': s.empresaId } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  }, { metodo, url, body });
}

async function ingresar(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('Estás trabajando en')).toBeVisible();
}

async function elegirProveedor(page: Page) {
  const caja = page.getByRole('textbox', { name: 'Proveedor' }).first();
  await caja.click();
  const busqueda = page.waitForResponse((r) => r.url().includes('/api/terceros?') && new URL(r.url()).searchParams.get('q') === PROVEEDOR, { timeout: 5000 }).catch(() => undefined);
  await caja.fill(PROVEEDOR);
  await busqueda;
  await page.getByRole('option', { name: PROVEEDOR }).click();
}

/** Abre en la bandeja de aprobación la OC cuyo nivel pendiente es `nivel` y firma con el botón `boton`. */
async function firmarDesdeBandeja(page: Page, nivel: string, boton: string) {
  await page.goto('/compras/oc/aprobacion');
  await page.getByRole('cell', { name: nivel, exact: true }).first().click();
  const detalle = page.getByRole('dialog');
  await expect(detalle.getByText(`Equipo ${unico}`)).toBeVisible();
  await detalle.getByRole('button', { name: boton }).click();
  await page.getByRole('dialog', { name: boton }).getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Operación realizada')).toBeVisible();
}

test('E68: OC en un tramo de dos niveles — firma el jefe de compras y aprueba la gerencia', async ({ page }) => {
  test.setTimeout(90000);

  // 1. El administrador crea el rol y el usuario del primer nivel
  await ingresar(page, 'admin@demo.com', 'admin1234');
  const rol = await apiDesde(page, 'POST', '/roles', { nombre: `Jefe de compras ${unico}`, permisos: ['oc.ver', 'oc.aprobar'] });
  expect(rol.status).toBe(201);
  const usuario = await apiDesde(page, 'POST', '/usuarios', { ...JEFE, rolId: rol.body.id });
  expect(usuario.status).toBe(201);

  // 2. Configura un tramo desde $ 50.000.000 con dos niveles: jefe de compras y gerencia (rol Aprobador)
  await page.goto('/admin/compras');
  await page.getByRole('button', { name: 'Agregar tramo' }).click();
  const tramo = page.locator('.mantine-Paper-root').filter({ has: page.getByLabel('Desde $') }).last();
  await tramo.getByLabel('Desde $').fill('50000000');
  await tramo.getByLabel('Nombre del nivel').fill('Jefe de compras');
  await tramo.getByRole('textbox', { name: 'Roles' }).click();
  await page.getByRole('option', { name: `Jefe de compras ${unico}` }).click();
  await page.keyboard.press('Escape');
  await tramo.getByRole('button', { name: 'Agregar nivel' }).click();
  await tramo.getByLabel('Nombre del nivel').last().fill('Gerencia');
  await tramo.getByRole('textbox', { name: 'Roles' }).last().click();
  await page.getByRole('option', { name: 'Aprobador', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Guardar tramos' }).click();
  await expect(page.getByText('Tramos guardados')).toBeVisible();

  // 3. Crea y confirma una OC de $ 60.500.000 (cae en el tramo nuevo)
  await page.goto('/compras/oc/nueva');
  await elegirProveedor(page);
  await page.getByLabel('Descripción').first().fill(`Equipo ${unico}`);
  await page.getByLabel('Cantidad').first().fill('1');
  await page.getByLabel('Precio unitario').first().fill('50000000');
  await expect(page.getByTestId('total-comprobante')).toContainText('$ 60.500.000,00');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Pendiente de aprobación').first()).toBeVisible();
  await page.getByRole('button', { name: 'Salir' }).click();

  // 4. El jefe de compras la ve en su bandeja y firma el primer nivel
  await ingresar(page, JEFE.email, JEFE.password);
  await firmarDesdeBandeja(page, 'Jefe de compras', 'Firmar (Jefe de compras)');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Salir' }).click();

  // 5. La gerencia la ve en su bandeja, con el nivel que le toca, y la aprueba
  await ingresar(page, 'aprobador@demo.com', 'aprobador1234');
  await firmarDesdeBandeja(page, 'Gerencia', 'Aprobar');

  // 6. El detalle muestra las dos firmas y la orden aprobada
  const detalle = page.getByRole('dialog').first();
  await expect(detalle.getByText(JEFE.nombre)).toBeVisible();
  await expect(detalle.getByText('Gerente (aprobador)')).toBeVisible();
  await expect(detalle.getByText('Aprobada', { exact: true })).toBeVisible();
});
