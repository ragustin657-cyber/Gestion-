import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { CAMPOS_PAGO } from '../paginas/TercerosPage';
import { DetalleOrdenPago } from './DetalleOrdenPago';
import { LotePagoPage, LotesPagoPage, NuevoLotePage } from './LotesPagoPage';

const sesion = (permisos: string[]) =>
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U', superadmin: false }, empresa: { id: 'e', razonSocial: 'E' }, permisos }));
const envolver = (ui: React.ReactElement) =>
  render(
    <MantineProvider><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><AuthProvider>{ui}</AuthProvider></MemoryRouter>
    </QueryClientProvider></MantineProvider>,
  );
const responder = (rutas: Record<string, unknown>) =>
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const clave = Object.keys(rutas).find((k) => String(url).includes(k));
    return new Response(JSON.stringify(clave ? rutas[clave] : []), { status: 200 });
  }));

const OP = {
  id: 'op1', numero: 120, estado: 'ENVIADA_BANCO', version: 2, terceroId: 't1', fecha: '2026-11-10', cotizacion: '1', observaciones: null,
  totalCancelarPesos: '1210', totalRetenciones: '0', netoPagar: '1210', fechaPago: '2026-11-20', creadoPor: 'u', aprobadoPor: 'u', motivoRechazo: null,
  motivoAnulacion: null, asientoId: null, tercero: { id: 't1', razonSocial: 'Proveedor Uno', cuit: '20123456786' }, imputaciones: [], anticipo: null,
  retenciones: [], medios: [], lote: { id: 'l3', numero: 3, estado: 'GENERADO' },
};

describe('pagos masivos (web)', () => {
  afterEach(() => localStorage.clear());

  describe('orden y tercero', () => {
    it('la orden enviada al banco muestra el lote y no se anula', async () => {
      sesion(['op.ver', 'op.anular', 'op.aprobar', 'op.crear', 'pago.ejecutar']);
      responder({ '/pagos/ordenes/op1': OP });
      envolver(<DetalleOrdenPago id="op1" alCerrar={() => {}} />);
      expect(await screen.findByText('Enviada al banco')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Lote de pago 3' })).toHaveAttribute('href', '/pagos/lotes/l3');
      expect(screen.getByText(/Pago previsto el 20\/11\/2026/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Anular' })).toBeNull();
    });

    it('la ficha del proveedor tiene CBU y alias', () => {
      expect(CAMPOS_PAGO.map((c) => c.nombre)).toEqual(['cbu', 'alias']);
    });
  });

  describe('lotes', () => {
    const llamadas: { url: string; metodo: string; body: unknown }[] = [];
    const stub = (rutas: [string, unknown][]) => {
      llamadas.length = 0;
      vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
        const metodo = init?.method ?? 'GET';
        llamadas.push({ url: String(url), metodo, body: init?.body ? JSON.parse(String(init.body)) : null });
        const r = rutas.find(([k]) => `${metodo} ${String(url)}`.includes(k));
        return new Response(JSON.stringify(r ? r[1] : []), { status: 200 });
      }));
    };
    const enRuta = (ruta: string) =>
      render(
        <MantineProvider><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter initialEntries={[ruta]}><AuthProvider>
            <Routes>
              <Route path="/pagos/lotes" element={<LotesPagoPage />} />
              <Route path="/pagos/lotes/nuevo" element={<NuevoLotePage />} />
              <Route path="/pagos/lotes/:id" element={<LotePagoPage />} />
            </Routes>
          </AuthProvider></MemoryRouter>
        </QueryClientProvider></MantineProvider>,
      );
    const LOTE = {
      id: 'l1', numero: 1, cuenta: 'Banco X - 1', cuentaBancariaId: 'c1', fechaPago: '2026-12-05T00:00:00.000Z', estado: 'GENERADO', cantidad: 2, total: '3630',
      nombreArchivo: 'pagos-1-20261205.txt', version: 0, motivoAnulacion: null,
      renglones: [
        { ordenPagoId: 'op1', numeroOp: 120, razonSocial: 'Proveedor Uno', cuit: '20123456786', cbu: '2850590940090418135201', importe: '1210', resultado: null, motivoRechazo: null },
        { ordenPagoId: 'op2', numeroOp: 121, razonSocial: 'Proveedora Dos', cuit: '27234567891', cbu: '0170099220000067797370', importe: '2420', resultado: null, motivoRechazo: null },
      ],
    };

    it('lista de lotes con su estado y acceso al nuevo', async () => {
      sesion(['op.ver', 'pago.ejecutar']);
      stub([['GET /api/pagos/lotes', [{ id: 'l1', numero: 1, cuenta: 'Banco X - 1', fechaPago: '2026-12-05T00:00:00.000Z', cantidad: 2, total: '3630', estado: 'CONFIRMADO' }]]]);
      enRuta('/pagos/lotes');
      expect(await screen.findByRole('link', { name: '1' })).toHaveAttribute('href', '/pagos/lotes/l1');
      expect(screen.getByText('Confirmado')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Nuevo lote' })).toHaveAttribute('href', '/pagos/lotes/nuevo');
    });

    it('nuevo lote: candidatas, deshabilitada sin CBU, total y generación', async () => {
      sesion(['op.ver', 'pago.ejecutar']);
      stub([
        ['/tesoreria/cuentas-bancarias', [
          { id: 'c1', numero: '1', monedaCodigo: 'ARS', activa: true, banco: { nombre: 'Banco X' } },
          { id: 'c2', numero: '2', monedaCodigo: 'USD', activa: true, banco: { nombre: 'Banco X' } },
        ]],
        ['/pagos/lotes/candidatas', [
          { id: 'op1', numero: 120, version: 2, proveedor: 'Proveedor Uno', cbu: '2850590940090418135201', totalCancelarPesos: '1210', totalRetenciones: '0', netoPagar: '1210', motivo: null },
          { id: 'op2', numero: 121, version: 3, proveedor: 'Proveedora Dos', cbu: '0170099220000067797370', totalCancelarPesos: '2500', totalRetenciones: '80', netoPagar: '2420', motivo: null },
          { id: 'op3', numero: 122, version: 1, proveedor: 'Sin Datos', cbu: null, totalCancelarPesos: '100', totalRetenciones: '0', netoPagar: '100', motivo: 'El proveedor no tiene CBU' },
        ]],
        ['POST /api/pagos/lotes', { lote: { id: 'l9' }, advertencias: [] }],
      ]);
      enRuta('/pagos/lotes/nuevo');
      const cuenta = await screen.findByLabelText('Cuenta bancaria');
      await waitFor(() => expect((cuenta as HTMLSelectElement).options.length).toBe(2)); // vacía + la de pesos
      fireEvent.change(cuenta, { target: { value: 'c1' } });
      fireEvent.change(screen.getByLabelText('Fecha de pago'), { target: { value: '2026-12-05' } });
      expect(await screen.findByText('Proveedor Uno')).toBeInTheDocument();
      expect(llamadas.filter((l) => l.url.includes('candidatas')).at(-1)!.url).toContain('fechaPago=2026-12-05');
      expect(screen.getByText('El proveedor no tiene CBU')).toBeInTheDocument();
      expect(screen.getByRole('checkbox', { name: 'Incluir 0001-00000122' })).toBeDisabled();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Incluir 0001-00000120' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Incluir 0001-00000121' }));
      expect(screen.getByText(/Seleccionadas: 2/)).toHaveTextContent('3.630,00');
      fireEvent.click(screen.getByRole('button', { name: 'Generar archivo' }));
      await waitFor(() => expect(llamadas.some((l) => l.metodo === 'POST')).toBe(true));
      expect(llamadas.find((l) => l.metodo === 'POST')!.body).toEqual({ cuentaBancariaId: 'c1', fechaPago: '2026-12-05', ordenes: [{ id: 'op1', version: 2 }, { id: 'op2', version: 3 }] });
    });

    it('detalle generado: confirmar con una rechazada que exige motivo', async () => {
      sesion(['op.ver', 'pago.ejecutar']);
      stub([['GET /api/pagos/lotes/l1', LOTE], ['POST /api/pagos/lotes/l1/confirmar', { ...LOTE, estado: 'CONFIRMADO' }]]);
      enRuta('/pagos/lotes/l1');
      expect(await screen.findByText('Proveedor Uno')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Bajar archivo' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Anular' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
      fireEvent.click(screen.getByRole('switch', { name: 'Pagada 0001-00000121' }));
      const confirmar = screen.getByRole('button', { name: 'Confirmar lote' });
      expect(confirmar).toBeDisabled();
      fireEvent.change(screen.getByLabelText('Motivo del rechazo 0001-00000121'), { target: { value: 'CBU cerrado' } });
      expect(confirmar).not.toBeDisabled();
      fireEvent.click(confirmar);
      await waitFor(() => expect(llamadas.some((l) => l.metodo === 'POST')).toBe(true));
      expect(llamadas.find((l) => l.metodo === 'POST')!.body).toEqual({ version: 0, rechazadas: [{ ordenPagoId: 'op2', motivo: 'CBU cerrado' }] });
    });

    it('detalle confirmado: sin acciones, con el resultado', async () => {
      sesion(['op.ver', 'pago.ejecutar']);
      stub([['GET /api/pagos/lotes/l1', { ...LOTE, estado: 'CONFIRMADO', renglones: [{ ...LOTE.renglones[0], resultado: 'PAGADA' }, { ...LOTE.renglones[1], resultado: 'RECHAZADA', motivoRechazo: 'CBU cerrado' }] }]]);
      enRuta('/pagos/lotes/l1');
      expect(await screen.findByText('Rechazada: CBU cerrado')).toBeInTheDocument();
      expect(screen.getByText('Pagada')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Anular' })).toBeNull();
    });
  });
});
