import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { EvolucionPnPage, FlujoEfectivoPage } from './EstadosPages';

const PN = {
  desde: '2026-01-01', hasta: '2026-12-31', control: '0',
  columnas: [{ clave: 'c1', codigo: '3.1.01', nombre: 'Capital social' }, { clave: 'RESULTADO', codigo: null, nombre: 'Resultado del ejercicio' }],
  filas: [
    { concepto: 'Saldos al inicio', importes: { c1: '0', RESULTADO: '0' }, total: '0' },
    { concepto: '01/03/2026 - Aporte de capital (asiento 1)', importes: { c1: '1000000', RESULTADO: '0' }, total: '1000000' },
    { concepto: 'Resultado del período', importes: { c1: '0', RESULTADO: '200000' }, total: '200000' },
    { concepto: 'Saldos al cierre', importes: { c1: '1000000', RESULTADO: '200000' }, total: '1200000' },
  ],
};
const EFE = {
  desde: '2026-01-01', hasta: '2026-12-31', rubroEfectivo: '1.1.01', efectivoInicio: '0', variacion: '900000', efectivoCierre: '900000', control: '0',
  operativas: { total: '-100000', filas: [{ codigo: '5.2.01', nombre: 'Gastos generales', importe: '-100000' }] },
  inversion: { total: '0', filas: [] },
  financiacion: { total: '1000000', filas: [{ codigo: '3.1.01', nombre: 'Capital social', importe: '1000000' }] },
};
beforeEach(() => {
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['plancuentas.ver'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string) => new Response(JSON.stringify(String(u).includes('evolucion-pn') ? PN : EFE), { status: 200 })));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

describe('estados contables complementarios (web, E73)', () => {
  it('E73: evolución del PN con columnas por cuenta, resultado y total', async () => {
    envolver(<EvolucionPnPage />);
    expect(await screen.findByRole('columnheader', { name: '3.1.01 Capital social' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Resultado del ejercicio' })).toBeInTheDocument();
    expect(screen.getByText('01/03/2026 - Aporte de capital (asiento 1)')).toBeInTheDocument();
    expect(screen.getByTestId('pn-total-cierre')).toHaveTextContent('$ 1.200.000,00');
    expect(screen.getByTestId('control-pn')).toHaveTextContent('$ 0,00');
  });

  it('E73: flujo de efectivo con las tres actividades y el efectivo al cierre', async () => {
    envolver(<FlujoEfectivoPage />);
    expect(await screen.findByText('Actividades operativas')).toBeInTheDocument();
    expect(screen.getByText('Actividades de inversión')).toBeInTheDocument();
    expect(screen.getByText('Actividades de financiación')).toBeInTheDocument();
    expect(screen.getByText('3.1.01 Capital social')).toBeInTheDocument();
    expect(screen.getByTestId('efectivo-cierre')).toHaveTextContent('$ 900.000,00');
  });
});
