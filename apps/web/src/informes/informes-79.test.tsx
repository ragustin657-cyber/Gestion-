import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { AntiguedadPage, RotacionPage, VentasInformePage } from './InformesPages';
import { destinoTarjeta, TableroPage } from './TableroPage';

const tot = { ventas: '14.60', costo: '3.30', margen: '8.30', margenPct: '71.55', sinCosto: '3.00', cobertura: '79.45' };
const tramos = { aVencer: '10.00', d1_30: '0.00', d31_60: '0.00', d61_90: '0.00', mas90: '0.00', aFavor: '0.00', total: '10.00' };
const rot = { stockInicial: '0.00', stockFinal: '5.00', costoVendido: '3.30', rotacion: '1.32', diasCobertura: '45.0' };
let urls: string[] = [];
beforeEach(() => {
  urls = [];
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['informes.ver'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const url = String(u);
    urls.push(url);
    const usd = url.includes('moneda=USD');
    const moneda = usd ? 'USD' : 'ARS';
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (url.includes('/informes/ventas')) return json({ moneda, filas: [{ clave: 'c', nombre: 'Cliente X', ...tot }], totales: tot });
    if (url.includes('/informes/antiguedad')) return json({ moneda, filas: [{ terceroId: 't', nombre: 'Cliente X', ...tramos }], totales: tramos });
    if (url.includes('/informes/rotacion')) return json({ moneda, filas: [{ articuloId: 'a', codigo: 'A1', descripcion: 'Tornillo', ...rot }], totales: rot });
    if (url.includes('/informes/tableros')) return json([]);
    if (url.includes('/informes/tablero')) return json({ moneda, periodo: { desde: '2026-12-01', hasta: '2026-12-13' }, indicadores: { ventas: { valor: '14.60', anterior: null, anioAnterior: '0.00' }, margenPct: { valor: '71.55', anterior: null, anioAnterior: null }, cobranzasVencidas: { valor: '0.00' }, deudaVencida: { valor: '0.00' }, stock: { valor: '5.00' }, presupuesto: null }, ventasPorMes: [], topClientes: [], topArticulos: [] });
    return json([]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const montar = (n: ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

describe('informes en dólares (web, E79)', () => {
  it('ventas: "En dólares" pide moneda=USD, desmarca moneda de hoy y muestra US$', async () => {
    montar(<VentasInformePage />);
    await screen.findByText('Cliente X');
    fireEvent.click(screen.getByLabelText('En moneda de hoy'));
    fireEvent.click(screen.getByLabelText('En dólares'));
    expect(screen.getByLabelText('En moneda de hoy')).not.toBeChecked();
    await waitFor(() => expect(urls.some((u) => u.includes('/informes/ventas') && u.includes('moneda=USD') && !u.includes('reexpresar=true'))).toBe(true));
    expect((await screen.findAllByText('US$ 14,60')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByLabelText('En moneda de hoy'));
    expect(screen.getByLabelText('En dólares')).not.toBeChecked();
  });

  it('antigüedad y rotación con casilla en dólares', async () => {
    const r = montar(<AntiguedadPage />);
    await screen.findByText('Cliente X');
    fireEvent.click(screen.getByLabelText('En dólares'));
    expect((await screen.findAllByText('US$ 10,00')).length).toBeGreaterThan(0);
    r.unmount();
    montar(<RotacionPage />);
    await screen.findByText('A1 Tornillo');
    fireEvent.click(screen.getByLabelText('En dólares'));
    expect((await screen.findAllByText('US$ 5,00')).length).toBeGreaterThan(0);
  });

  it('tablero en dólares: tarjetas en US$ y el destino lleva la moneda', async () => {
    montar(<TableroPage />);
    await screen.findByText('Tablero de dirección');
    fireEvent.click(screen.getByLabelText('En dólares'));
    expect(await screen.findByText('US$ 14,60')).toBeInTheDocument();
    expect(urls.some((u) => u.includes('/informes/tablero') && u.includes('moneda=USD'))).toBe(true);
    expect(destinoTarjeta('/informes/ventas?desde=x', false, true)).toBe('/informes/ventas?desde=x&moneda=USD');
    expect(destinoTarjeta('/informes/antiguedad', true)).toBe('/informes/antiguedad?reexpresar=true');
  });
});
