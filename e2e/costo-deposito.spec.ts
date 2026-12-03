import { expect, Page, test } from '@playwright/test';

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

test('costo por depósito: encender la casilla y ver el valor de cada depósito', async ({ page }) => {
  test.setTimeout(90000);
  await ingresar(page, 'admin@demo.com', 'admin1234');
  await page.goto('/admin/stock');
  await page.getByLabel('Costo promedio por depósito').click();
  await expect(page.getByText('Se valuará el stock de cada depósito al costo promedio actual')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Configuración guardada')).toBeVisible();

  await page.goto('/stock/existencias');
  await expect(page.getByText(/Depósito central: [\d.,]+ \(\$/).first()).toBeVisible();

  // E64: deja la base compartida como estaba (casilla apagada)
  const apagar = await apiDesde(page, 'PUT', '/stock/config', { costoPorDeposito: false });
  expect(apagar.status).toBe(200);
});
