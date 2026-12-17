import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { formatoMoneda } from '../compras/formato';
import { MonedasPage } from '../paginas/MonedasPage';
import { pesosMedio } from '../pagos/MediosPago';
import { totalSeleccion } from '../pagos/SelectorComprobantes';
import { convertirPrecio } from '../ventas/precios';
import { monedaExtranjeraOp } from '../pagos/OrdenPagoPage';
import { totalEnPesos } from '../ventas/ComprobanteVentaPage';

const CATALOGO = [
  { codigo: 'ARS', nombre: 'Peso argentino', simbolo: '$', codigoArca: 'PES', habilitada: true },
  { codigo: 'EUR', nombre: 'Euro', simbolo: '€', codigoArca: '060', habilitada: false },
  { codigo: 'USD', nombre: 'Dólar estadounidense', simbolo: 'US$', codigoArca: 'DOL', habilitada: true },
];
let llamadas: { url: string; metodo: string; body: unknown }[] = [];
beforeEach(() => {
  llamadas = [];
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['moneda.editar'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string, o?: RequestInit) => {
    const url = String(u);
    llamadas.push({ url, metodo: o?.method ?? 'GET', body: o?.body ? JSON.parse(String(o.body)) : null });
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (url.includes('/monedas?todas=true')) return json(CATALOGO);
    if (url.includes('/monedas/EUR')) return json({ ...CATALOGO[1], habilitada: true });
    if (url.includes('/monedas')) return json(CATALOGO.filter((m) => m.habilitada));
    return json([]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe('monedas (web, E118)', () => {
  it('formato y conversiones con cualquier moneda', () => {
    expect(formatoMoneda('1234.5', 'EUR')).toBe('EUR 1.234,50');
    expect(formatoMoneda('10', 'USD')).toBe('US$ 10,00');
    // Pedido en EUR (cot. 1500) facturado en USD (cot. 1000)
    expect(convertirPrecio('10', 'EUR', 'USD', '1000', '1500')).toBe('15');
    expect(convertirPrecio('10', 'EUR', 'ARS', '', '1500')).toBe('15000');
    expect(convertirPrecio('15000', 'ARS', 'EUR', '1500', '1')).toBe('10');
    expect(pesosMedio({ tipo: 'EFECTIVO', monedaCodigo: 'EUR', importe: '10' } as never, '1500')).toBe(15000);
    expect(totalSeleccion([{ movimientoId: 'm', monedaCodigo: 'EUR' } as never], { m: '10' }, '1500')).toBe(15000);
  });

  it('pantalla de monedas: habilitar una moneda del catálogo', async () => {
    render(<MantineProvider><Notifications /><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider><MonedasPage /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
    expect(await screen.findByText('Euro')).toBeInTheDocument();
    expect(screen.getByText('060')).toBeInTheDocument();
    expect((screen.getByLabelText('Habilitar USD') as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Habilitar EUR'));
    await waitFor(() => expect(llamadas.find((l) => l.metodo === 'PUT')).toMatchObject({ url: '/api/monedas/EUR', body: { habilitada: true } }));
  });

  it('revisión: sin cotización de destino no se convierte a 1; OP y FCE con cualquier moneda', () => {
    expect(convertirPrecio('10', 'EUR', 'USD', '', '1500')).toBe('');
    expect(convertirPrecio('10', 'EUR', 'USD', '1000', '1500')).toBe('15');
    expect(monedaExtranjeraOp([{ movimientoId: 'a', monedaCodigo: 'ARS' }, { movimientoId: 'b', monedaCodigo: 'EUR' }], { b: '1' }, null)).toBe('EUR');
    expect(monedaExtranjeraOp([{ movimientoId: 'a', monedaCodigo: 'ARS' }], { a: '1' }, { monedaCodigo: 'BRL' })).toBe('BRL');
    expect(monedaExtranjeraOp([{ movimientoId: 'a', monedaCodigo: 'ARS' }], { a: '1' }, null)).toBeNull();
    expect(totalEnPesos(100, 'EUR', '1500')).toBe(150000);
    expect(totalEnPesos(100, 'ARS', '1500')).toBe(100);
  });
});
