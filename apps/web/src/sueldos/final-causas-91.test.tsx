import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { DialogoBaja, TarjetaEgreso } from './DialogoBaja';

const empleado = { id: 'e', legajo: 1, apellido: 'Pérez', nombre: 'Juan' };

describe('final: causas nuevas y falta de preaviso (E91)', () => {
  it('la renuncia ofrece descontar el preaviso y lo envía', () => {
    const onConfirmar = vi.fn();
    render(<MantineProvider><DialogoBaja empleado={empleado} causaInicial="RENUNCIA" onConfirmar={onConfirmar} inicial={{ fechaEgreso: '2026-11-15', fechaPago: '2026-11-19' }} /></MantineProvider>);
    fireEvent.click(screen.getByLabelText('Descontar preaviso no otorgado (15 días)'));
    fireEvent.click(screen.getByRole('button', { name: 'Dar de baja' }));
    expect(onConfirmar).toHaveBeenCalledWith(expect.objectContaining({ causa: 'RENUNCIA', descontarPreaviso: true }));
  });

  it('con otra causa no se ofrece ni se envía el descuento', () => {
    const onConfirmar = vi.fn();
    render(<MantineProvider><DialogoBaja empleado={empleado} causaInicial="FALLECIMIENTO" onConfirmar={onConfirmar} inicial={{ fechaEgreso: '2026-11-15', fechaPago: '2026-11-19', descontarPreaviso: true }} /></MantineProvider>);
    expect(screen.queryByLabelText('Descontar preaviso no otorgado (15 días)')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dar de baja' }));
    expect(onConfirmar).toHaveBeenCalledWith(expect.objectContaining({ causa: 'FALLECIMIENTO', descontarPreaviso: false }));
  });

  it('la tarjeta muestra las causas nuevas y el descuento', () => {
    render(<MantineProvider><TarjetaEgreso egreso={{ causa: 'RENUNCIA', fechaEgreso: '2026-11-15', preavisoOtorgado: false, descontarPreaviso: true, mejorRemuneracion: null, gratificacion: '0', empleado: null }} /></MantineProvider>);
    expect(screen.getByText('Descuenta preaviso')).toBeInTheDocument();
    render(<MantineProvider><TarjetaEgreso egreso={{ causa: 'JUBILACION', fechaEgreso: '2026-11-15', preavisoOtorgado: false, descontarPreaviso: false, mejorRemuneracion: null, gratificacion: '0', empleado: null }} /></MantineProvider>);
    expect(screen.getByText('Jubilación')).toBeInTheDocument();
  });
});
