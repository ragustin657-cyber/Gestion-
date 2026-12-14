import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { DialogoBaja, TarjetaEgreso } from './DialogoBaja';

const empleado = { id: 'e', legajo: 1, apellido: 'Pérez', nombre: 'Juan' };
const inicial = { fechaEgreso: '2026-11-15', fechaPago: '2026-11-19' };

describe('indemnizaciones agravadas y otros importes (E92)', () => {
  it('despido sin causa: art. 182, discriminatorio con porcentaje y otros importes', () => {
    const onConfirmar = vi.fn();
    render(<MantineProvider><DialogoBaja empleado={empleado} onConfirmar={onConfirmar} inicial={inicial} /></MantineProvider>);
    fireEvent.click(screen.getByLabelText('Maternidad o matrimonio (art. 182)'));
    fireEvent.click(screen.getByRole('button', { name: 'Agregar otro importe' }));
    fireEvent.change(screen.getByLabelText('Descripción'), { target: { value: 'Acuerdo homologado' } });
    fireEvent.change(screen.getByLabelText('Importe'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dar de baja' }));
    expect(onConfirmar).toHaveBeenCalledWith(expect.objectContaining({ agravantes: [{ tipo: 'MATERNIDAD_MATRIMONIO' }, { tipo: 'OTRO', descripcion: 'Acuerdo homologado', importe: 1000 }] }));
  });

  it('discriminatorio con porcentaje; con renuncia solo se envían los otros importes', () => {
    const onConfirmar = vi.fn();
    render(<MantineProvider><DialogoBaja empleado={empleado} onConfirmar={onConfirmar} inicial={inicial} /></MantineProvider>);
    fireEvent.click(screen.getByLabelText('Despido discriminatorio (art. 245 bis)'));
    fireEvent.change(screen.getByLabelText('Agravamiento'), { target: { value: '75' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dar de baja' }));
    expect(onConfirmar).toHaveBeenLastCalledWith(expect.objectContaining({ agravantes: [{ tipo: 'DISCRIMINATORIO', porcentaje: 75 }] }));
  });

  it('con otra causa no se ofrecen las agravadas pero sí otros importes', () => {
    const onConfirmar = vi.fn();
    render(<MantineProvider><DialogoBaja empleado={empleado} causaInicial="RENUNCIA" onConfirmar={onConfirmar} inicial={{ ...inicial, agravantes: [{ tipo: 'MATERNIDAD_MATRIMONIO' }] }} /></MantineProvider>);
    expect(screen.queryByLabelText('Maternidad o matrimonio (art. 182)')).toBeNull();
    expect(screen.getByRole('button', { name: 'Agregar otro importe' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dar de baja' }));
    expect(onConfirmar).toHaveBeenCalledWith(expect.objectContaining({ agravantes: [] }));
  });

  it('la tarjeta lista los agravantes', () => {
    render(<MantineProvider><TarjetaEgreso egreso={{ causa: 'DESPIDO_SIN_CAUSA', fechaEgreso: '2026-11-15', preavisoOtorgado: false, mejorRemuneracion: null, gratificacion: '0', empleado: null, agravantes: [{ tipo: 'DISCRIMINATORIO', porcentaje: 75 }, { tipo: 'OTRO', descripcion: 'Multa', importe: 10 }] }} /></MantineProvider>);
    expect(screen.getByText('Discriminatorio 75 %')).toBeInTheDocument();
    expect(screen.getByText('Multa')).toBeInTheDocument();
  });
});
