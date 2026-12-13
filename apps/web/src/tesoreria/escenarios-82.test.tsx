import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { FlujoFondosPage, TablaFlujo, type Flujo } from './FlujoFondosPage';

const cero = { cheques: '0.00', transferencias: '0.00', cobranzas: '0.00', vencidoACobrar: '0.00', otrosIngresos: '0.00' };
const ceroE = { chequesPropios: '0.00', ordenesPago: '0.00', proveedores: '0.00', vencidoAPagar: '0.00', sueldos: '0.00', cargasSociales: '0.00', impuestos: '0.00', otrosEgresos: '0.00' };
const flujo = (egresos = {}): Flujo => ({
  desde: '2026-11-06', hasta: '2026-11-08', agrupar: 'semana', incluirVencidos: true, saldoInicial: '0.00', primerNegativo: null, escenario: null,
  filas: [{ desde: '2026-11-06', hasta: '2026-11-08', etiqueta: '06/11–08/11', ingresos: cero, egresos: { ...ceroE, ...egresos }, totalIngresos: '0.00', totalEgresos: '0.00', saldo: '0.00' }],
});
const ESC = { id: 'e1', nombre: 'Pesimista', demoraClientes: true, ajusteCobranzas: '-10', ajustePagos: '0', sueldos: false, impuestos: false, partidas: [] };
let llamadas: { url: string; metodo: string; body: unknown }[] = [];
let permisos: string[] = [];
beforeEach(() => {
  llamadas = [];
  permisos = ['tesoreria.ver', 'tesoreria.operar'];
});
const montar = () => {
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos }));
  vi.stubGlobal('fetch', vi.fn(async (u: string, o?: RequestInit) => {
    const url = String(u);
    llamadas.push({ url, metodo: o?.method ?? 'GET', body: o?.body ? JSON.parse(String(o.body)) : null });
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (url.includes('/tesoreria/escenarios') && (o?.method ?? 'GET') === 'GET') return json([ESC]);
    if (url.includes('/tesoreria/escenarios')) return json({ ...ESC, id: 'e2' });
    if (url.includes('/tesoreria/flujo')) return json(url.includes('escenarioId=e1') ? { ...flujo({ sueldos: '1000.00' }), escenario: { id: 'e1', nombre: 'Pesimista' } } : flujo());
    return json([]);
  }));
  return render(<MantineProvider><Notifications /><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AuthProvider><FlujoFondosPage /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
};
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe('escenarios del flujo de fondos (web, E82)', () => {
  it('las columnas de escenario se muestran solo con importe', () => {
    const { unmount } = render(<MantineProvider><TablaFlujo datos={flujo()} onPeriodo={() => {}} /></MantineProvider>);
    expect(screen.queryByRole('columnheader', { name: 'Sueldos' })).toBeNull();
    unmount();
    render(<MantineProvider><TablaFlujo datos={flujo({ sueldos: '1000.00' })} onPeriodo={() => {}} /></MantineProvider>);
    expect(screen.getByRole('columnheader', { name: 'Sueldos' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Impuestos' })).toBeNull();
  });

  it('elegir un escenario lo pide a la API y en la exportación', async () => {
    montar();
    fireEvent.click(await screen.findByRole('textbox', { name: 'Escenario' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Pesimista' }));
    await screen.findByRole('columnheader', { name: 'Sueldos' });
    expect(llamadas.some((l) => l.url.includes('/tesoreria/flujo?') && l.url.includes('escenarioId=e1'))).toBe(true);
  });

  it('editor: guarda el escenario nuevo con sus partidas', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo escenario' }));
    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'Optimista' } });
    fireEvent.click(screen.getByLabelText('Proyectar sueldos y cargas sociales (última liquidación mensual)'));
    fireEvent.click(screen.getByRole('button', { name: 'Agregar partida' }));
    fireEvent.change(screen.getByLabelText('Descripción 1'), { target: { value: 'Alquiler' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(llamadas.find((l) => l.metodo === 'POST')).toBeTruthy());
    expect(llamadas.find((l) => l.metodo === 'POST')!.body).toMatchObject({ nombre: 'Optimista', sueldos: true, demoraClientes: false, partidas: [{ descripcion: 'Alquiler', tipo: 'EGRESO', dia: 10, desde: null, hasta: null }] });
  });

  it('sin tesoreria.operar no se ofrece editar', async () => {
    permisos = ['tesoreria.ver'];
    montar();
    await screen.findByRole('textbox', { name: 'Escenario' });
    expect(screen.queryByRole('button', { name: 'Nuevo escenario' })).toBeNull();
  });
});
