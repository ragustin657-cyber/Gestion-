import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../../auth/AuthContext';
import { sesion } from '../../auth/sesion';
import { CuentaCorrientePage } from './CuentaCorrientePage';

const respuesta = {
  tercero: { id: 'p1', razonSocial: 'Proveedor Uno', cuit: '30700123452' },
  saldoInicialPesos: '0.00',
  movimientos: [
    { id: 'm1', origenId: 'c1', fecha: '2026-11-07', fechaVencimiento: null, comprobante: 'FC A 00001-00000010', monedaCodigo: 'ARS', importe: '1210.00', importePesos: '1210.00', saldo: '0.00', saldoPesos: '0.00', acumuladoPesos: '1210.00' },
    { id: 'o1', origenId: 'o1', fecha: '2026-11-08', fechaVencimiento: null, comprobante: 'OP 0001-00000007', monedaCodigo: 'ARS', importe: '-1210.00', importePesos: '-1210.00', saldo: null, saldoPesos: null, acumuladoPesos: '0.00' },
  ],
  saldos: { ARS: '0.00', USD: '0.00', pesos: '0.00' },
};

function montar(permisos: string[]) {
  localStorage.clear();
  sesion.guardar({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'A', razonSocial: 'A' }, permisos } as never);
  vi.stubGlobal('fetch', vi.fn(async (url: string) =>
    new Response(JSON.stringify(url.includes('/cuenta-corriente/') ? respuesta : { items: [{ id: 'p1', razonSocial: 'Proveedor Uno' }], total: 1 }), { status: 200 })));
  render(
    <MantineProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter><AuthProvider><CuentaCorrientePage terceroIdInicial="p1" /></AuthProvider></MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

describe('CuentaCorrientePage: órdenes de pago y op.ver (E153)', () => {
  it('sin op.ver la orden de pago se muestra como texto, sin abrirla', async () => {
    montar(['fc.ver']);
    expect(await screen.findByText('OP 0001-00000007')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'OP 0001-00000007' })).toBeNull();
    expect(screen.getByRole('button', { name: 'FC A 00001-00000010' })).toBeInTheDocument();
  });

  it('con op.ver la orden de pago se puede abrir', async () => {
    montar(['fc.ver', 'op.ver']);
    expect(await screen.findByRole('button', { name: 'OP 0001-00000007' })).toBeInTheDocument();
  });

  it('E158: sin op.ver un anticipo tampoco se ofrece para abrir', async () => {
    respuesta.movimientos.push({ id: 'a1', origenId: 'o2', fecha: '2026-11-09', fechaVencimiento: null, comprobante: 'Anticipo OP 0001-00000008', monedaCodigo: 'ARS', importe: '-500.00', importePesos: '-500.00', saldo: '-500.00', saldoPesos: '-500.00', acumuladoPesos: '-500.00' });
    try {
      montar(['fc.ver']);
      expect(await screen.findByText('Anticipo OP 0001-00000008')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Anticipo OP 0001-00000008' })).toBeNull();
    } finally {
      respuesta.movimientos.pop();
    }
  });
});
