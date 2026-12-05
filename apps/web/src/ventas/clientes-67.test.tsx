import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { hoy } from '../compras/formato';
import { ComprobanteVentaPage } from './ComprobanteVentaPage';
import { PedidoVentaPage } from './PedidoVentaPage';

const LEJANO = { id: 'c9', razonSocial: 'Zapatería Lejana', cuit: '20111111112', condicionIva: 'CONSUMIDOR_FINAL', tipoDocumento: 'DNI', diasPago: 45, activo: true };
const pedido = { id: 'p1', numero: 1, terceroId: 'c9', estado: 'PRESUPUESTO', fecha: '2026-12-01T00:00:00.000Z', validoHasta: null, monedaCodigo: 'ARS', cotizacion: null, depositoId: null, observaciones: null, vendedorId: null, renglones: [] };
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
      // El cliente solo aparece al buscarlo (está fuera de los primeros)
      const q = (p.searchParams.get('q') ?? '').toLowerCase();
      return json(q && 'zapatería lejana'.includes(q) ? { items: [LEJANO], total: 1 } : { items: [], total: 500 });
    }
    if (p.pathname === '/api/ventas/datos') return json({ condicionIva: 'RESPONSABLE_INSCRIPTO', razonSocial: 'E', puntosVenta: [{ id: 'pv', numero: 1, descripcion: null, electronico: true }] });
    if (p.pathname === '/api/ventas/pedidos/p1') return json(pedido);
    return json([]);
  }));
}

const envolver = (n: React.ReactNode, ruta = '/') => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[ruta]}><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
const sumar = (f: string, d: number) => { const x = new Date(`${f}T00:00:00`); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };

describe('clientes en ventas (E67)', () => {
  beforeEach(() => {
    localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E' }, permisos: ['ventas.operar', 'ventas.ver'] }));
    servir();
  });
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

  it('E67: factura — elegir un cliente fuera de toda lista completa el vencimiento y la letra', async () => {
    envolver(<ComprobanteVentaPage />);
    const caja = screen.getByRole('textbox', { name: 'Cliente' });
    fireEvent.click(caja);
    fireEvent.change(caja, { target: { value: 'zapa' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Zapatería Lejana' }));
    await waitFor(() => expect(screen.getByLabelText('Vencimiento')).toHaveValue(sumar(hoy(), 45)));
    expect(await screen.findByRole('heading', { name: /Factura B/ })).toBeTruthy();
  });

  it('E67: pedido guardado — el cliente se ve aunque no esté en la búsqueda', async () => {
    envolver(<PedidoVentaPage />, '/ventas/pedido?id=p1');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Cliente' })).toHaveValue('Zapatería Lejana'));
    expect(urls.some((u) => u.includes('ids=c9'))).toBe(true);
  });
});
