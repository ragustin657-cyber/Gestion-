import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { SelectProveedor } from './consultas/comun';
import { FacturaProveedorPage } from './FacturaProveedorPage';
import { OrdenCompraPage } from './OrdenCompraPage';

const LEJANO = { id: 'p9', razonSocial: 'Ferretería Lejana', cuit: '20111111112', condicionIva: 'MONOTRIBUTO', tipoDocumento: 'CUIT', diasPago: 30, activo: true };
let urls: string[] = [];

function servir() {
  urls = [];
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const url = String(u);
    urls.push(url);
    const p = new URL(url, 'http://x');
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (p.pathname === '/api/terceros') {
      const ids = p.searchParams.get('ids');
      if (ids) return json({ items: ids.split(',').includes('p9') ? [LEJANO] : [], total: 1 });
      const q = (p.searchParams.get('q') ?? '').toLowerCase();
      return json(q && 'ferretería lejana'.includes(q) ? { items: [LEJANO], total: 1 } : { items: [], total: 500 });
    }
    if (/\/api\/(compras|ordenes|pagos)/.test(p.pathname)) return json({ items: [], total: 0 });
    return json([]);
  }));
}

const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
async function elegir(nombre: string) {
  const caja = screen.getByRole('textbox', { name: nombre });
  fireEvent.click(caja);
  fireEvent.change(caja, { target: { value: 'ferre' } });
  fireEvent.click(await screen.findByRole('option', { name: 'Ferretería Lejana' }));
}
const busquedas = () => urls.filter((u) => u.includes('/api/terceros?') && !u.includes('ids='));

describe('proveedores en compras (E67)', () => {
  beforeEach(() => {
    localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['fc.operar', 'fc.ver', 'oc.operar', 'oc.ver', 'compras.operar'] }));
    servir();
  });
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

  it('E67: SelectProveedor (consultas) busca proveedores sin activo', async () => {
    let v: string | null = null;
    envolver(<SelectProveedor value={null} onChange={(x) => { v = x; }} />);
    await elegir('Proveedor');
    await waitFor(() => expect(v).toBe('p9'));
    expect(busquedas().length).toBeGreaterThan(0);
    for (const u of busquedas()) { expect(u).toContain('tipo=proveedor'); expect(u).not.toContain('activo='); }
  });

  it('E67: factura del proveedor — las letras salen del proveedor pedido por id', async () => {
    envolver(<FacturaProveedorPage />);
    await elegir('Proveedor');
    const letra = screen.getByRole('textbox', { name: 'Letra' });
    fireEvent.click(letra);
    await waitFor(() => expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['C']));
  });

  it('E67: orden de compra busca solo proveedores activos', async () => {
    envolver(<OrdenCompraPage />);
    await elegir('Proveedor');
    expect(busquedas().length).toBeGreaterThan(0);
    for (const u of busquedas()) expect(u).toContain('activo=true');
  });
});
