import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MOMENTOS_COMISION, TablaComisiones } from './ComisionesPages';

describe('comisiones sobre lo facturado (E108)', () => {
  it('momentos de la comisión', () => {
    expect(MOMENTOS_COMISION).toEqual([{ value: 'COBRADO', label: 'Sobre lo cobrado' }, { value: 'FACTURADO', label: 'Sobre lo facturado' }]);
  });

  it('el detalle nombra factura y nota de crédito', () => {
    const d = (tipo: 'FACTURA' | 'NOTA_CREDITO', comision: string) => ({ tipo, fecha: '2026-11-02', cliente: 'Norte', comprobante: 'FC A 0001-00000001', cobro: '', cobrado: '1210.00', neto: '1000.00', porcentaje: '3.00', comision });
    render(<MantineProvider><MemoryRouter><TablaComisiones vendedores={[{ vendedorId: 'v1', nombre: 'Pérez', tipo: 'EXTERNO', renglones: 2, neto: '500.00', comision: '15.00', liquidable: true, detalle: [d('FACTURA', '30.00'), d('NOTA_CREDITO', '-15.00')] }]} puedeLiquidar={false} onConfirmar={() => undefined} /></MemoryRouter></MantineProvider>);
    fireEvent.click(screen.getByText('Pérez'));
    expect(screen.getByText('Factura')).toBeTruthy();
    expect(screen.getByText('Nota de crédito')).toBeTruthy();
  });
});
