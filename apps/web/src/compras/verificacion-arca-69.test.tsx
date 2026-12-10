import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { ComprobantesCompraPage } from './consultas/ComprobantesCompraPage';
import { DetalleComprobante } from './consultas/DetalleComprobante';
import { avisosAltaComprobante } from './devolucion-proveedor';
import { autorizacionParaApi, FacturaProveedorPage } from './FacturaProveedorPage';

const COMP = {
  id: 'c1', numeroInterno: 7, tipo: 'FACTURA', letra: 'A', puntoVenta: 1, numero: 15, fechaEmision: '2026-11-07', fechaContable: '2026-11-07', fechaVencimiento: '2026-12-07',
  monedaCodigo: 'ARS', cotizacion: '1', netoGravado: '1000', iva: '210', percepcionIva: '0', impuestosInternos: '0', noGravado: '0', exento: '0', total: '1210', totalPesos: '1210',
  estado: 'CONFIRMADO', motivoAnulacion: null, aceptoDiferencias: false, tercero: { razonSocial: 'Proveedor SA', cuit: '30700123452' }, renglones: [], ivas: [], percepcionesIibb: [],
  asiento: null, asientoAnulacion: null, recepciones: [], ordenes: [],
  codigoAutorizacion: '74123456789012', modoAutorizacion: 'CAE', verificacionArca: 'OBSERVADO', verificacionDetalle: '(102) El CAE informado no corresponde', verificadoEn: '2026-11-07T15:00:00.000Z',
};
let llamadas: { url: string; metodo: string; body: unknown }[] = [];
function servir() {
  llamadas = [];
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const url = String(u);
    llamadas.push({ url, metodo: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : null });
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (url.includes('/compras/comprobantes/c1')) return json({ ...COMP, verificacionArca: init?.method && init.method !== 'GET' ? 'VERIFICADO' : COMP.verificacionArca });
    if (url.includes('/compras/comprobantes')) return json({ items: [COMP], total: 1 });
    if (/\/api\/(compras|ordenes|pagos|terceros)/.test(url)) return json({ items: [], total: 0 });
    return json([]);
  }));
}
const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

beforeEach(() => {
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['fc.ver', 'fc.crear', 'fc.anular'] }));
  servir();
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe('verificación del CAE en ARCA (web, E69)', () => {
  it('E69: la factura manda codigoAutorizacion y modoAutorizacion; en ticket no se muestra el campo', async () => {
    expect(autorizacionParaApi('FACTURA', ' 74123456789012 ', 'CAI')).toEqual({ codigoAutorizacion: '74123456789012', modoAutorizacion: 'CAI' });
    expect(autorizacionParaApi('FACTURA', '', 'CAE')).toEqual({ codigoAutorizacion: null, modoAutorizacion: null });
    expect(autorizacionParaApi('TICKET', '74123456789012', 'CAE')).toEqual({ codigoAutorizacion: null, modoAutorizacion: null });
    envolver(<FacturaProveedorPage />);
    expect(await screen.findByLabelText('CAE / CAI')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('textbox', { name: 'Tipo' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Ticket' }));
    await waitFor(() => expect(screen.queryByLabelText('CAE / CAI')).toBeNull());
  });

  it('E69: al guardar una factura observada la notificación dice "ARCA lo observó"', () => {
    expect(avisosAltaComprobante({ numeroInterno: 7, verificacionArca: 'OBSERVADO', verificacionDetalle: '(102) No corresponde' })).toEqual([
      { color: 'green', message: 'Comprobante cargado (N° interno 7)' },
      { color: 'orange', message: 'ARCA lo observó: (102) No corresponde' },
    ]);
    expect(avisosAltaComprobante({ numeroInterno: 8, verificacionArca: 'SIN_VERIFICAR', verificacionDetalle: 'Ambiente simulado: no se consultó a ARCA' })[1])
      .toEqual({ color: 'yellow', message: 'No se verificó en ARCA: Ambiente simulado: no se consultó a ARCA' });
    expect(avisosAltaComprobante({ numeroInterno: 9, verificacionArca: 'VERIFICADO', verificacionDetalle: null })).toHaveLength(1);
  });

  it('E69: el detalle muestra la insignia y el motivo; "Verificar en ARCA" hace POST verificar-arca', async () => {
    envolver(<DetalleComprobante id="c1" />);
    expect(await screen.findByText('Observado en ARCA')).toBeInTheDocument();
    expect(screen.getByText(/\(102\) El CAE informado no corresponde/)).toBeInTheDocument();
    expect(screen.getByText(/74123456789012/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Verificar en ARCA' }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo === 'POST' && l.url.endsWith('/compras/comprobantes/c1/verificar-arca'))).toBe(true));
  });

  it('E69: "Corregir CAE" hace PATCH autorizacion con el código nuevo', async () => {
    envolver(<DetalleComprobante id="c1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Corregir CAE' }));
    await screen.findByRole('dialog', { name: 'Corregir CAE' });
    fireEvent.change(screen.getByLabelText('Código de autorización'), { target: { value: '74123456789099' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y verificar' }));
    await waitFor(() => expect(llamadas.find((l) => l.metodo === 'PATCH')).toMatchObject({
      url: expect.stringContaining('/compras/comprobantes/c1/autorizacion'), body: { codigoAutorizacion: '74123456789099', modoAutorizacion: 'CAE' },
    }));
  });

  it('E69: la lista pide verificacion=OBSERVADO al elegir el filtro y muestra la columna ARCA', async () => {
    envolver(<ComprobantesCompraPage />);
    expect(await screen.findByText('ARCA')).toBeInTheDocument();
    expect(await screen.findByText('Observado')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('textbox', { name: 'Verificación ARCA' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Observados' }));
    await waitFor(() => expect(llamadas.some((l) => l.url.includes('verificacion=OBSERVADO'))).toBe(true));
  });
});
