import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { ListasPreciosPage } from './ListasPreciosPage';
import { TablaDevolvibles } from './RemitoDevolucionPage';
import { RemitoPage } from './RemitoPage';

const INACTIVO = { id: 'i', codigo: 'VIE', descripcion: 'Viejo', alicuotaIva: '21', controlLote: 'NINGUNO', controlaStock: true, unidad: null, activo: false };
const LOTE = { id: 'x', codigo: 'LOT-X', descripcion: 'Con lote', alicuotaIva: '21', controlLote: 'LOTE', controlaStock: true, unidad: null, activo: true };
let llamadas: { url: string; init?: RequestInit }[] = [];

function servir() {
  llamadas = [];
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const url = String(u);
    llamadas.push({ url, init });
    const p = new URL(url, 'http://x');
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (p.pathname === '/api/articulos') {
      const ids = p.searchParams.get('ids');
      const items = ids ? [INACTIVO, LOTE].filter((a) => ids.split(',').includes(a.id)) : [INACTIVO];
      return json({ items, total: items.length });
    }
    if (p.pathname === '/api/terceros') return json({ items: [] });
    if (p.pathname === '/api/ventas/datos') return json({ condicionIva: 'RESPONSABLE_INSCRIPTO', razonSocial: 'E', puntosVenta: [] });
    if (p.pathname === '/api/ventas/listas') return json([{ id: 'l1', nombre: 'General', monedaCodigo: 'ARS', activa: true, porDefecto: true, base: 'MANUAL' }]);
    return json(init?.method === 'PUT' ? {} : []);
  }));
}

const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

describe('remitos y listas de precios (E66)', () => {
  beforeEach(() => {
    localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E' }, permisos: ['precios.editar', 'precios.ver'] }));
    servir();
  });
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

  it('E66: remito directo elige un artículo inactivo (soloActivos=false) y completa la descripción', async () => {
    envolver(<RemitoPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Agregar renglón' }));
    fireEvent.click(screen.getByRole('textbox', { name: 'Artículo' }));
    fireEvent.click(await screen.findByRole('option', { name: 'VIE - Viejo' }));
    await waitFor(() => expect(screen.getByLabelText('Descripción')).toHaveValue('Viejo'));
    const busqueda = llamadas.find((l) => l.url.includes('/api/articulos?') && l.url.includes('porPagina=20'))!;
    expect(busqueda.url).not.toContain('activo=');
  });

  it('E66: remito de devolución muestra Lotes para un artículo pedido por id', async () => {
    envolver(<TablaDevolvibles filas={[{ remitoRenglonId: 'r1', numero: 'R 0001-00000001', articuloId: 'x', descripcion: 'Con lote', entregado: '10', devuelto: '0', quedan: '10' }]}
      cantidades={{ r1: 2 }} onChange={() => {}} lotes={{ fecha: '2026-12-01', valor: {}, onChange: () => {} }} />);
    expect(await screen.findByRole('button', { name: 'Lotes de Con lote' })).toBeTruthy();
  });

  it('E66: listas de precios agrega un artículo elegido con el selector', async () => {
    envolver(<ListasPreciosPage />);
    fireEvent.click(await screen.findByRole('textbox', { name: 'Artículo' }));
    fireEvent.click(await screen.findByRole('option', { name: 'VIE - Viejo' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Precio (ARS)' }), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(llamadas.some((l) => l.init?.method === 'PUT' && l.url.includes('/precios/i'))).toBe(true));
  });
});
