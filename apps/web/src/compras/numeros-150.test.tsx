import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { numeroAR, precioEnMonedaFactura } from './formato';
import { GrillaRenglones, RenglonEditable } from './GrillaRenglones';

const base: RenglonEditable = { descripcion: 'Tornillos', cantidad: '1', precioUnitario: '0', bonificacionPct: '0', alicuotaIva: '21' };

function Grilla({ alCambiar }: { alCambiar: (r: RenglonEditable[]) => void }) {
  const [rs, setRs] = useState([base]);
  return <GrillaRenglones renglones={rs} onChange={(r) => { setRs(r); alCambiar(r); }} discriminaIva centrosCosto={[]} />;
}
const montar = () => {
  const alCambiar = vi.fn();
  render(<MantineProvider><QueryClientProvider client={new QueryClient()}><Grilla alCambiar={alCambiar} /></QueryClientProvider></MantineProvider>);
  return () => alCambiar.mock.calls.at(-1)![0][0] as RenglonEditable;
};

describe('números con punto de miles (E150, diferido de E143)', () => {
  it('numeroAR lee el punto de miles sin coma y deja los decimales con punto', () => {
    expect([numeroAR('1.050'), numeroAR('1.234.567'), numeroAR('1.234.567,8'), numeroAR('1.5'), numeroAR('0.125'), numeroAR('1050.25')]).toEqual([1050, 1234567, 1234567.8, 1.5, 0.125, 1050.25]);
  });

  it('en la grilla «1.050,5» se lee 1050,5 en precio y cantidad', () => {
    const ultimo = montar();
    fireEvent.change(screen.getByLabelText('Precio unitario'), { target: { value: '1.050,5' } });
    expect(ultimo().precioUnitario).toBe('1050.5');
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '1.050,5' } });
    expect(ultimo().cantidad).toBe('1050.5');
    expect(screen.getByTestId('total-comprobante')).toHaveTextContent('$ 1.335.295,80');
  });

  it('un precio «1.050» sin coma se toma como mil cincuenta al salir del campo; la cantidad «1.125» sigue siendo decimal', () => {
    const ultimo = montar();
    const precio = screen.getByLabelText('Precio unitario');
    fireEvent.change(precio, { target: { value: '1.050' } });
    fireEvent.blur(precio);
    expect(ultimo().precioUnitario).toBe('1050');
    const cantidad = screen.getByLabelText('Cantidad');
    fireEvent.change(cantidad, { target: { value: '1.125' } });
    fireEvent.blur(cantidad);
    expect(ultimo().cantidad).toBe('1.125');
  });

  it('revisión E150: un precio puesto por el sistema («1.125», convertido) no cambia al pasar por el campo sin editarlo', () => {
    const alCambiar = vi.fn();
    function G() {
      const [rs, setRs] = useState([{ ...base, precioUnitario: '1.125' }]);
      return <GrillaRenglones renglones={rs} onChange={(r) => { setRs(r); alCambiar(r); }} discriminaIva centrosCosto={[]} />;
    }
    render(<MantineProvider><QueryClientProvider client={new QueryClient()}><G /></QueryClientProvider></MantineProvider>);
    const precio = screen.getByLabelText('Precio unitario');
    fireEvent.focus(precio);
    fireEvent.blur(precio);
    expect(alCambiar).not.toHaveBeenCalled();
    expect(precio).toHaveValue('1.125');
  });

  it('revisión E150: la cotización de la orden (de la API, punto decimal) no se lee con punto de miles', () => {
    expect(precioEnMonedaFactura('100', { monedaCodigo: 'BRL', cotizacion: '215.375' }, { monedaCodigo: 'ARS', cotizacion: '' })).toBe('21537.5');
  });
});
