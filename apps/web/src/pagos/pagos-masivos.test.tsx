import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { CAMPOS_PAGO } from '../paginas/TercerosPage';
import { DetalleOrdenPago } from './DetalleOrdenPago';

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
});
