import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { VentasPresupuestoPage } from './VentasPresupuestoPage';

const VENTAS = (moneda: string) => ({
  presupuesto: { id: 'p', nombre: 'Plan', estado: 'BORRADOR' }, por: 'articulo', desde: '2026-01', hasta: '2026-11', moneda, indiceBase: moneda === 'HOY' ? '2026-11' : null,
  filas: [
    { id: 'a', nombre: 'A1 Tornillo', presupuesto: '1000.00', real: '760.00', desvio: '-240.00', desvioPct: '-24.00', sinPresupuesto: false },
    { id: 's', nombre: 'SRV Servicio', presupuesto: '0.00', real: '300.00', desvio: '300.00', desvioPct: null, sinPresupuesto: true },
  ],
  totales: { presupuesto: '1000.00', real: '1060.00', desvio: '60.00', desvioPct: '6.00' },
});
let urls: string[] = [];
beforeEach(() => {
  urls = [];
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['presupuesto.ver', 'presupuesto.editar'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const url = String(u);
    urls.push(url);
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (url.includes('/contabilidad/ejercicios')) return json([{ id: 'e1', numero: 1, desde: '2026-01-01', hasta: '2026-12-31', estado: 'ABIERTO', periodos: [] }, { id: 'e0', numero: 0, desde: '2025-01-01', hasta: '2025-12-31', estado: 'CERRADO', periodos: [] }]);
    if (url.includes('/ventas')) return json(VENTAS(url.includes('moneda=hoy') ? 'HOY' : 'NOMINAL'));
    if (url.includes('/presupuestos')) return json([{ id: 'p', nombre: 'Plan', vigente: false, estado: 'BORRADOR', motivoRechazo: null, observaciones: null, ejercicioId: 'e1', totalIngresos: '0', totalEgresos: '0' }]);
    return json([]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe('presupuesto de ventas (web, E78)', () => {
  it('E78: presupuesto contra facturado por artículo, sin presupuestar marcado y en moneda de hoy', async () => {
    render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider><VentasPresupuestoPage /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
    expect(await screen.findByText('A1 Tornillo')).toBeInTheDocument();
    expect(screen.getByText('-24,00 %')).toBeInTheDocument();
    expect(screen.getByText('Sin presupuestar')).toBeInTheDocument();
    expect(screen.getByTestId('total-ventas')).toHaveTextContent('1.060,00');
    expect(screen.getByRole('button', { name: 'Agregar o cambiar línea' })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('En moneda de hoy'));
    expect(await screen.findByText('Importes en moneda de 11/2026')).toBeInTheDocument();
    await waitFor(() => expect(urls.some((u) => u.includes('/ventas') && u.includes('moneda=hoy'))).toBe(true));
  });

  it('revisión E78: al cambiar de ejercicio se olvida el rango elegido', async () => {
    render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider><VentasPresupuestoPage /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
    expect(await screen.findByText('A1 Tornillo')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-03' } });
    await waitFor(() => expect(urls.some((u) => u.includes('/ventas') && u.includes('desde=2026-03'))).toBe(true));
    fireEvent.click(screen.getByRole('textbox', { name: 'Ejercicio' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Ejercicio 0 (2025)' }));
    await waitFor(() => expect(urls.filter((u) => u.includes('/presupuestos?') || u.includes('ejercicioId=e0')).length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 50));
    const ultima = urls.filter((u) => u.includes('/ventas')).at(-1)!;
    expect(ultima).not.toContain('desde=2026-03');
  });
});
