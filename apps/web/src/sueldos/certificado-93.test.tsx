import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { TarjetaEgreso } from './DialogoBaja';

const egreso = { causa: 'RENUNCIA' as const, fechaEgreso: '2026-11-15', preavisoOtorgado: false, descontarPreaviso: false, mejorRemuneracion: null, gratificacion: '0', empleado: null };

describe('certificado de trabajo (E93)', () => {
  it('la tarjeta del egreso ofrece descargar el certificado', () => {
    const onCertificado = vi.fn();
    render(<MantineProvider><TarjetaEgreso egreso={egreso} onCertificado={onCertificado} /></MantineProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Certificado de trabajo' }));
    expect(onCertificado).toHaveBeenCalled();
  });

  it('sin la acción no muestra el botón', () => {
    render(<MantineProvider><TarjetaEgreso egreso={egreso} /></MantineProvider>);
    expect(screen.queryByRole('button', { name: 'Certificado de trabajo' })).toBeNull();
  });
});
