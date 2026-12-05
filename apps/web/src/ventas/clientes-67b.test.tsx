import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { ComprobantesVentaPage } from './ConsultasVentasPages';
import { FacturacionLotesPage } from './FacturacionLotesPage';
import { ReciboPage } from './ReciboPage';

const LEJANO = { id: 'c9', razonSocial: 'Zapatería Lejana', cuit: '20111111112', condicionIva: 'CONSUMIDOR_FINAL', tipoDocumento: 'DNI', diasPago: 45, activo: true };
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
      if (ids) return json({ items: ids.split(',').includes('c9') ? [LEJANO] : [], total: 1 });
      const q = (p.searchParams.get('q') ?? '').toLowerCase();
      return json(q && 'zapatería lejana'.includes(q) ? { items: [LEJANO], total: 1 } : { items: [], total: 500 });
    }
    if (p.pathname === '/api/ventas/datos') return json({ condicionIva: 'RESPONSABLE_INSCRIPTO', razonSocial: 'E', puntosVenta: [{ id: 'pv', numero: 1, descripcion: null, electronico: true }] });
    if (p.pathname.endsWith('/pendientes')) return json({ creditos: [], debitos: [] });
    if (p.pathname === '/api/ventas/comprobantes' || p.pathname.startsWith('/api/ventas/lotes')) return json({ items: [], total: 0 });
    return json([]);
  }));
}

const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
async function elegir(nombre: string) {
  const caja = screen.getByRole('textbox', { name: nombre });
  fireEvent.click(caja);
  fireEvent.change(caja, { target: { value: 'zapa' } });
  fireEvent.click(await screen.findByRole('option', { name: 'Zapatería Lejana' }));
}

describe('clientes en cobranzas y consultas (E67)', () => {
  beforeEach(() => {
    localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E' }, permisos: ['ventas.operar', 'ventas.ver'] }));
    servir();
  });
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

  it('E67: recibo — elegir el cliente por búsqueda pide sus pendientes', async () => {
    envolver(<ReciboPage />);
    await elegir('Cliente');
    await waitFor(() => expect(urls.some((u) => u.includes('/ventas/clientes/c9/pendientes'))).toBe(true));
  });

  it('E67: facturación por lotes — sin clientes elegidos muestra "Todos"; quitar el último vuelve a "Todos"', async () => {
    const { container } = envolver(<FacturacionLotesPage />);
    const caja = screen.getByRole('textbox', { name: 'Clientes' });
    expect(caja).toHaveAttribute('placeholder', 'Todos');
    await elegir('Clientes');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Clientes' })).not.toHaveAttribute('placeholder', 'Todos'));
    fireEvent.click(container.querySelector('.mantine-Pill-remove')!);
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Clientes' })).toHaveAttribute('placeholder', 'Todos'));
  });

  it('E67: consulta de comprobantes — vaciar el cliente quita el filtro', async () => {
    envolver(<ComprobantesVentaPage />);
    await elegir('Cliente');
    await waitFor(() => expect(urls.filter((u) => u.includes('/ventas/comprobantes')).at(-1)).toContain('terceroId=c9'));
    // Volver a elegir el mismo lo quita (como la cruz de vaciar)
    const caja = screen.getByRole('textbox', { name: 'Cliente' });
    fireEvent.click(caja);
    fireEvent.click(await screen.findByRole('option', { name: 'Zapatería Lejana' }));
    await waitFor(() => expect(urls.filter((u) => u.includes('/ventas/comprobantes')).at(-1)).not.toContain('terceroId'));
  });
});
