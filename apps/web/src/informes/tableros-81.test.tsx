import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { EditorTablero, mover } from './EditorTablero';
import { TableroPage } from './TableroPage';

const TABLERO = {
  moneda: 'ARS', periodo: { desde: '2026-12-01', hasta: '2026-12-13' },
  indicadores: { ventas: { valor: '1000.00', anterior: null, anioAnterior: '0.00' }, margenPct: { valor: '40.00', anterior: null, anioAnterior: null }, cobranzasVencidas: { valor: '10.00' }, deudaVencida: { valor: '20.00' }, stock: { valor: '30.00' }, presupuesto: null },
  ventasPorMes: [], topClientes: [], topArticulos: [],
};
const MIO = { id: 't1', nombre: 'Caja', predeterminado: true, componentes: [{ tipo: 'disponibilidades' }, { tipo: 'saldoCuenta', cuentaContableId: 'c1' }, { tipo: 'ventas' }] };
let llamadas: { url: string; metodo: string; body: unknown }[] = [];
let llamadasTableros: unknown[] | null = null;
let fallarIndicadores = false;
beforeEach(() => {
  llamadas = [];
  llamadasTableros = null;
  fallarIndicadores = false;
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['informes.ver', 'tesoreria.ver', 'plancuentas.ver'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string, o?: RequestInit) => {
    const url = String(u);
    llamadas.push({ url, metodo: o?.method ?? 'GET', body: o?.body ? JSON.parse(String(o.body)) : null });
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (url.includes('/informes/tableros') && (o?.method ?? 'GET') === 'GET') return json(llamadasTableros ?? [MIO]);
    if (url.includes('/informes/indicadores') && fallarIndicadores) return new Response(JSON.stringify({ message: 'No hay cotización de EUR para el 13/12/2026' }), { status: 400 });
    if (url.includes('/informes/tableros')) return json({ ...MIO, id: 't2' });
    if (url.includes('/informes/indicadores')) return json({ moneda: 'ARS', hasta: '2026-12-13', disponibilidades: '5000.00', cuentas: [{ id: 'c1', codigo: '1.1.01', nombre: 'Caja y bancos', saldo: '4500.00' }] });
    if (url.includes('/informes/tablero')) return json(TABLERO);
    if (url.includes('/plan-cuentas')) return json([{ id: 'c1', codigo: '1.1.01', nombre: 'Caja y bancos', imputable: true, hijos: [] }]);
    return json([]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const montar = () => render(<MantineProvider><Notifications /><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AuthProvider><TableroPage /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

describe('tableros configurables (web, E81)', () => {
  it('abre el predeterminado con sus componentes en orden, incluidos disponibilidades y saldo de cuenta', async () => {
    montar();
    expect(await screen.findByText('$ 5.000,00')).toBeInTheDocument();
    expect(screen.getByText('1.1.01 Caja y bancos')).toBeInTheDocument();
    expect(screen.getByText('$ 4.500,00')).toBeInTheDocument();
    expect(screen.queryByText('Deuda vencida')).not.toBeInTheDocument();
    const titulos = screen.getAllByText(/^(Disponibilidades|1\.1\.01 Caja y bancos|Ventas)$/).map((n) => n.textContent);
    expect(titulos).toEqual(['Disponibilidades', '1.1.01 Caja y bancos', 'Ventas']);
    expect(llamadas.some((l) => l.url.includes('/informes/indicadores') && l.url.includes('disponibilidades=true') && l.url.includes('cuentas=c1'))).toBe(true);
  });

  it('el estándar muestra el tablero de siempre; un nuevo tablero se guarda con sus componentes', async () => {
    montar();
    await screen.findByText('$ 5.000,00');
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo tablero' }));
    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'Comercial' } });
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Ventas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo === 'POST' && l.url.endsWith('/informes/tableros'))).toBe(true));
    const alta = llamadas.find((l) => l.metodo === 'POST')!.body as { nombre: string; componentes: { tipo: string }[] };
    expect(alta.nombre).toBe('Comercial');
    expect(alta.componentes.map((c) => c.tipo)).toEqual(['margen', 'cobranzasVencidas', 'deudaVencida', 'stock', 'presupuesto', 'ventasPorMes', 'topClientes', 'topArticulos']);
    expect(mover(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(mover(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });

  it('revisión E81: el estándar mantiene "Ventas por mes" a todo el ancho y el resto de a dos', async () => {
    llamadasTableros = [];
    montar();
    expect(await screen.findByText('Ventas por mes')).toBeInTheDocument();
    const pares = screen.getByTestId('graficos-pares');
    expect(within(pares).queryByText('Ventas por mes')).toBeNull();
    expect(within(pares).getByText('Principales clientes')).toBeInTheDocument();
  });

  it('revisión E81: si fallan los indicadores la tarjeta muestra —, y el editor no ofrece lo que no se puede ver', async () => {
    fallarIndicadores = true;
    montar();
    expect(await screen.findByText('Disponibilidades')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2));
    localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['informes.ver'] }));
    render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider><EditorTablero tablero={null} abierto cerrar={() => {}} guardado={() => {}} /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
    fireEvent.click(screen.getByRole('textbox', { name: 'Agregar componente' }));
    expect(await screen.findByRole('option', { name: 'Ventas' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Saldo de una cuenta' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'Disponibilidades' })).toBeNull();
  });
});
