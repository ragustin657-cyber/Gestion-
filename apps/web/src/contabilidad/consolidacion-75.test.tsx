import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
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
beforeEach(() => {
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'a', razonSocial: 'Controlante SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['plancuentas.ver', 'contabilidad.cerrar'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const url = String(u);
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (url.includes('/balance')) return json(BALANCE);
    if (url.includes('/consolidacion/grupos')) return json([{ id: 'g1', nombre: 'Grupo', empresas: ['b'], cuentasEliminacion: ['1.1.02.001'] }]);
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
});
