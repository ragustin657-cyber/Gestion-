import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { DialogoCategoria, etiquetaValor } from './ConveniosPage';
import { PanelNovedades } from './LiquidacionPage';

const m = (ui: React.ReactNode) => render(<MantineProvider>{ui}</MantineProvider>);

describe('jornalizados por día u hora (E97)', () => {
  it('novedades de un jornalizado por día: días trabajados', () => {
    const cambios: unknown[] = [];
    m(<PanelNovedades remuneracion="DIARIA" novedades={[{ tipo: 'DIAS_TRABAJADOS', cantidad: 18 }]} onCambiar={(n) => cambios.push(n)} />);
    expect(screen.queryByLabelText('Horas trabajadas')).toBeNull();
    const dias = screen.getByLabelText('Días trabajados') as HTMLInputElement;
    expect(dias.value).toBe('18');
    fireEvent.change(dias, { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar novedades' }));
    expect(cambios[0]).toEqual([{ tipo: 'DIAS_TRABAJADOS', cantidad: 20 }]);
  });

  it('por hora: horas trabajadas; mensualizado: ninguno de los dos', () => {
    const { unmount } = m(<PanelNovedades remuneracion="HORARIA" novedades={[]} onCambiar={vi.fn()} />);
    expect(screen.getByLabelText('Horas trabajadas')).toBeTruthy();
    expect(screen.queryByLabelText('Días trabajados')).toBeNull();
    unmount();
    m(<PanelNovedades novedades={[]} onCambiar={vi.fn()} />);
    expect(screen.queryByLabelText('Horas trabajadas')).toBeNull();
    expect(screen.queryByLabelText('Días trabajados')).toBeNull();
  });

  it('etiqueta del valor de la escala', () => {
    expect([etiquetaValor('MENSUAL'), etiquetaValor('DIARIA'), etiquetaValor('HORARIA')]).toEqual(['Básico mensual', 'Valor del jornal', 'Valor de la hora']);
  });

  it('el diálogo de categoría elige la remuneración', () => {
    const onGuardar = vi.fn();
    m(<DialogoCategoria inicial={{ nombre: 'Ayudante', orden: 3, remuneracion: 'MENSUAL' }} onGuardar={onGuardar} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Por hora' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(onGuardar).toHaveBeenCalledWith({ nombre: 'Ayudante', orden: 3, remuneracion: 'HORARIA' });
  });
});
