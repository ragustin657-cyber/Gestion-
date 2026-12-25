import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { ComprobanteVentaPage } from './ComprobanteVentaPage';

const CLIENTE = { id: 'c1', razonSocial: 'Cliente Uno', cuit: '20111111112', condicionIva: 'CONSUMIDOR_FINAL', tipoDocumento: 'DNI', diasPago: 0, activo: true };
const base = { terceroId: 'c1', puntoVentaId: 'pv', letra: 'B', puntoVenta: 1, fecha: '2026-12-01T00:00:00.000Z', fechaVencimiento: null, concepto: 1, fechaServicioDesde: null, fechaServicioHasta: null, fechaVencimientoPago: null, monedaCodigo: 'ARS', cotizacion: '1', descuentoPct: null, fce: false, vendedorId: null, vendedoresAdicionales: [], aplicarAAsociado: true, depositoId: null, renglones: [] };
const FACTURA = { ...base, id: 'f1', tipo: 'FACTURA', numero: 7, estado: 'AUTORIZADO', saldo: '1000', comprobanteAsociadoId: null };
const NOTA = { ...base, id: 'n1', tipo: 'NOTA_CREDITO', numero: null, estado: 'PENDIENTE', saldo: '0', comprobanteAsociadoId: 'f1' };

function servir() {
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const p = new URL(String(u), 'http://x');
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (p.pathname === '/api/terceros') return json({ items: [CLIENTE], total: 1 });
    if (p.pathname === '/api/ventas/datos') return json({ condicionIva: 'RESPONSABLE_INSCRIPTO', razonSocial: 'E', puntosVenta: [{ id: 'pv', numero: 1, descripcion: null, electronico: true }] });
    if (p.pathname === '/api/ventas/comprobantes/n1') return json(NOTA);
    if (p.pathname === '/api/ventas/comprobantes') return json({ items: [FACTURA], total: 1 });
    return json([]);
  }));
}

describe('pulido (139)', () => {
  beforeEach(() => {
    localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E' }, permisos: ['ventas.operar', 'ventas.ver'] }));
    servir();
  });
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

  it('E133: la leyenda del vendedor va como descripción del campo «Comprobante asociado»', async () => {
    render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/ventas/comprobante?id=n1']}><AuthProvider><ComprobanteVentaPage /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
    const campo = await screen.findByRole('textbox', { name: 'Comprobante asociado' });
    await waitFor(() => expect(campo).toHaveAccessibleDescription('El vendedor y la comisión se toman del comprobante asociado'));
  });
});
