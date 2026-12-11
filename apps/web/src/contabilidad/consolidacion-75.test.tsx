import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { ConsolidacionPage } from './ConsolidacionPage';

const fila = (codigo: string, nombre: string, a: string, b: string, eliminacion: string, consolidado: string) => ({ codigo, nombre, nivel: codigo.split('.').length, importes: { a, b }, eliminacion, consolidado });
const vacio = { filas: [], totales: { a: '0', b: '0', eliminacion: '0', consolidado: '0' } };
const BALANCE = {
  grupo: { id: 'g1', nombre: 'Grupo' }, fecha: '2026-12-31', control: '0', avisos: ['Subsidiaria SRL no tiene ejercicio contable para la fecha'],
  empresas: [{ id: 'a', razonSocial: 'Controlante SA', ejercicio: 1 }, { id: 'b', razonSocial: 'Subsidiaria SRL', ejercicio: null }],
  bloques: {
    activo: { filas: [fila('1.1.02.001', 'Deudores por ventas', '100000', '0', '-100000', '0'), fila('1.1.01.002', 'Bancos', '500000', '200000', '0', '700000')], totales: { a: '600000', b: '200000', eliminacion: '-100000', consolidado: '700000' } },
    pasivo: vacio, patrimonioNeto: vacio, resultadosPositivos: vacio, resultadosNegativos: vacio,
  },
};
let grupos = [{ id: 'g1', nombre: 'Grupo', empresas: ['b'], cuentasEliminacion: ['1.1.02.001'] }];
beforeEach(() => {
  grupos = [{ id: 'g1', nombre: 'Grupo', empresas: ['b'], cuentasEliminacion: ['1.1.02.001'] }];
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'a', razonSocial: 'Controlante SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['plancuentas.ver', 'contabilidad.cerrar'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const url = String(u);
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (init?.method === 'POST') { const g = { id: 'g2', ...JSON.parse(String(init.body)) }; grupos = [...grupos, g]; return json(g); }
    if (url.includes('/balance')) return json(BALANCE);
    if (url.includes('/consolidacion/grupos')) return json(grupos);
    if (url.includes('/consolidacion/empresas')) return json([{ id: 'b', razonSocial: 'Subsidiaria SRL' }]);
    return json([]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe('consolidación (web, E75)', () => {
  it('E75: balance con una columna por empresa, eliminaciones, consolidado y avisos', async () => {
    render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider><ConsolidacionPage /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
    expect(await screen.findByText('1.1.02.001 Deudores por ventas')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader', { name: 'Controlante SA' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('columnheader', { name: 'Subsidiaria SRL' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('columnheader', { name: 'Eliminaciones' }).length).toBeGreaterThan(0);
    expect(screen.getByText('Subsidiaria SRL no tiene ejercicio contable para la fecha')).toBeInTheDocument();
    expect(screen.getByTestId('control-consolidado')).toHaveTextContent('$ 0,00');
  });

  it('E75 revisión: al crear un grupo la lista se actualiza y queda seleccionado', async () => {
    render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider><ConsolidacionPage /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
    await screen.findByText('1.1.02.001 Deudores por ventas');
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo grupo' }));
    const dialogo = await screen.findByRole('dialog');
    fireEvent.change(within(dialogo).getByLabelText('Nombre'), { target: { value: 'Grupo nuevo' } });
    fireEvent.click(within(dialogo).getByRole('textbox', { name: 'Otras empresas del grupo' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Subsidiaria SRL' }));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Grupo' })).toHaveValue('Grupo nuevo'));
  });
});
