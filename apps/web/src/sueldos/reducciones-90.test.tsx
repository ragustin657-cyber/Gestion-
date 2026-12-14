import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { FormReduccion, TablaReducciones } from './EmpleadosPage';

describe('reducciones de contribuciones (E90)', () => {
  it('lista régimen, porcentaje y vigencia, y permite eliminar', () => {
    const onEliminar = vi.fn();
    const filas = [
      { id: 'a', empleadoId: 'e', regimen: 'Ley 26.940 art. 24', porcentaje: '50', desde: '2026-11', hasta: '2027-10' },
      { id: 'b', empleadoId: 'e', regimen: 'Nuevas contrataciones', porcentaje: '12.5', desde: '2027-11', hasta: null },
    ];
    render(<MantineProvider><TablaReducciones filas={filas} onEliminar={onEliminar} /></MantineProvider>);
    const a = screen.getByText('Ley 26.940 art. 24').closest('tr')!;
    expect(a).toHaveTextContent('50 %');
    expect(a).toHaveTextContent('11/2026');
    expect(a).toHaveTextContent('10/2027');
    const b = screen.getByText('Nuevas contrataciones').closest('tr')!;
    expect(b).toHaveTextContent('12,5 %');
    expect(b).toHaveTextContent('Sin fin');
    fireEvent.click(screen.getAllByRole('button', { name: 'Eliminar' })[1]);
    expect(onEliminar).toHaveBeenCalledWith(filas[1]);
  });

  it('el formulario envía régimen, porcentaje, desde y hasta (vacío = sin fin)', () => {
    const onGuardar = vi.fn();
    render(<MantineProvider><FormReduccion onGuardar={onGuardar} /></MantineProvider>);
    fireEvent.change(screen.getByLabelText('Régimen'), { target: { value: 'Ley 26.940' } });
    fireEvent.change(screen.getByLabelText('Porcentaje de reducción'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-11' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar reducción' }));
    expect(onGuardar).toHaveBeenCalledWith({ regimen: 'Ley 26.940', porcentaje: 50, desde: '2026-11', hasta: null });
  });
});
