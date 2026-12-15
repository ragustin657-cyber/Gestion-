import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { EditorVendedoresAdicionales } from './ComisionesPages';

const vendedores = [{ id: 'p', nombre: 'Pérez', activo: true }, { id: 'g', nombre: 'Gómez', activo: true }, { id: 'v', nombre: 'Viejo', activo: false }];

describe('varios vendedores por factura (E110)', () => {
  it('agrega, quita y muestra la participación del principal', () => {
    const onChange = vi.fn();
    const { rerender } = render(<MantineProvider><EditorVendedoresAdicionales vendedores={vendedores} principalId="p" value={[]} onChange={onChange} /></MantineProvider>);
    fireEvent.click(screen.getByText('Agregar vendedor'));
    expect(onChange).toHaveBeenLastCalledWith([{ vendedorId: null, participacion: '' }]);
    rerender(<MantineProvider><EditorVendedoresAdicionales vendedores={vendedores} principalId="p" value={[{ vendedorId: 'g', participacion: 30 }]} onChange={onChange} /></MantineProvider>);
    expect(screen.getByText('Pérez (principal): 70,00 %')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Quitar vendedor'));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('sin principal no se puede repartir', () => {
    render(<MantineProvider><EditorVendedoresAdicionales vendedores={vendedores} principalId={null} value={[]} onChange={() => undefined} /></MantineProvider>);
    expect(screen.queryByText('Agregar vendedor')).toBeNull();
  });
});
