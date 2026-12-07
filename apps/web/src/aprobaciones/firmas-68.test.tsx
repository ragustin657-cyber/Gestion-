import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { DetalleOrdenCompra } from '../compras/DetalleOrdenCompra';
import { AprobacionOcPage } from '../compras/OrdenesCompraPage';
import { AprobacionOpPage } from '../pagos/OrdenesPagoPage';
import { Firmas } from './Firmas';

const CIRCUITO = [
  { nombre: 'Jefe', rolIds: ['r1'], firmadoPor: 'u1', firmadoPorNombre: 'Ana Pérez', firmadoEn: '2026-12-01T13:00:00.000Z' },
  { nombre: 'Gerente', rolIds: ['r2'] },
  { nombre: 'Director', rolIds: ['r3'] },
];
const oc = (o: object = {}) => ({
  id: 'oc1', numero: 3, estado: 'PENDIENTE_APROBACION', version: 2, terceroId: 't', fecha: '2026-12-01', fechaEntrega: null, depositoId: null, monedaCodigo: 'ARS', diasPago: 0,
  observaciones: null, neto: '100', iva: '21', total: '121', totalPesos: '121', creadoPor: 'u0', aprobadoPor: null, motivoRechazo: null, motivoAnulacion: null,
  tercero: { id: 't', razonSocial: 'Proveedor SA', cuit: '30' }, renglones: [], circuito: CIRCUITO, nivelActual: 1, puedoFirmar: true, ...o,
});
let urls: string[] = [];
function servir(detalle: object, filas: object[] = []) {
  urls = [];
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const url = String(u);
    urls.push(url);
    if (url.includes('/compras/ordenes/oc1')) return new Response(JSON.stringify(detalle), { status: 200 });
    return new Response(JSON.stringify({ items: filas, total: filas.length }), { status: 200 });
  }));
}
const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

beforeEach(() => localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E' }, permisos: ['oc.ver', 'oc.aprobar', 'op.ver', 'op.aprobar'] })));
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe('firmas de la orden (E68)', () => {
  it('E68: Firmas muestra cada nivel con quién firmó y cuándo, y "Pendiente" desde el actual', () => {
    envolver(<Firmas circuito={CIRCUITO} nivelActual={1} />);
    expect(screen.getByText('Ana Pérez')).toBeInTheDocument();
    expect(screen.getByText('01/12/2026')).toBeInTheDocument();
    expect(screen.getAllByText('Pendiente')).toHaveLength(2);
    expect(screen.getByText('Le toca')).toBeInTheDocument();
  });

  it('E68: detalle de OC — con puedoFirmar y niveles después, el botón dice "Firmar (Gerente)"; en el último, "Aprobar"', async () => {
    servir(oc());
    const { unmount } = envolver(<DetalleOrdenCompra id="oc1" alCerrar={() => {}} />);
    expect(await screen.findByRole('button', { name: 'Firmar (Gerente)' })).toBeInTheDocument();
    unmount();
    servir(oc({ nivelActual: 2 }));
    envolver(<DetalleOrdenCompra id="oc1" alCerrar={() => {}} />);
    expect(await screen.findByRole('button', { name: 'Aprobar' })).toBeInTheDocument();
  });

  it('E68: detalle de OC — sin puedoFirmar no hay Aprobar ni Rechazar aunque tenga oc.aprobar', async () => {
    servir(oc({ puedoFirmar: false }));
    envolver(<DetalleOrdenCompra id="oc1" alCerrar={() => {}} />);
    await screen.findByText('Ana Pérez');
    expect(screen.queryByRole('button', { name: /Firmar|Aprobar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rechazar' })).toBeNull();
  });

  it('E68: bandeja de OC pide paraMi=true; con "Ver todas las pendientes" pide estado=PENDIENTE_APROBACION sin paraMi', async () => {
    servir(oc(), [{ ...oc(), nivelActualNombre: 'Gerente' }]);
    envolver(<AprobacionOcPage />);
    expect(await screen.findByText('Gerente')).toBeInTheDocument();
    expect(urls.some((u) => u.includes('paraMi=true'))).toBe(true);
    fireEvent.click(screen.getByLabelText('Ver todas las pendientes'));
    await waitFor(() => expect(urls.some((u) => u.includes('estado=PENDIENTE_APROBACION') && !u.includes('paraMi'))).toBe(true));
  });

  it('E68: bandeja de OP muestra la columna Nivel', async () => {
    servir({}, [{ id: 'op1', numero: 1, fecha: '2026-12-01', estado: 'PENDIENTE_APROBACION', totalCancelarPesos: '1', netoPagar: '1', tercero: { razonSocial: 'X' }, nivelActualNombre: 'Tesorero' }]);
    envolver(<AprobacionOpPage />);
    expect(await screen.findByText('Tesorero')).toBeInTheDocument();
    expect(screen.getByText('Nivel')).toBeInTheDocument();
    expect(urls.some((u) => u.includes('/pagos/ordenes') && u.includes('paraMi=true'))).toBe(true);
  });
});
