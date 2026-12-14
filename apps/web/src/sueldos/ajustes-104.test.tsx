import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { EditorAjustes, type AjustesWeb } from './GananciasPages';

const VACIO: AjustesWeb = { retroactivos: [], sgr: [] };
const m = (a: AjustesWeb, on: (x: AjustesWeb) => void) => render(<MantineProvider><EditorAjustes ajustes={a} onChange={on} /></MantineProvider>);

describe('F.572 sección 6: ajustes (E104)', () => {
  it('agrega un retroactivo y un reintegro de SGR', () => {
    const c: AjustesWeb[] = [];
    m(VACIO, (x) => c.push(x));
    fireEvent.click(screen.getByRole('button', { name: 'Agregar retroactivo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Agregar reintegro de SGR' }));
    expect(c).toEqual([
      { retroactivos: [{ cuit: '', nombre: '', mes: 1, gravado: '0', exento: '0', aportes: '0' }], sgr: [] },
      { retroactivos: [], sgr: [{ mes: 1, importe: '0' }] },
    ]);
  });

  it('edita y quita un retroactivo', () => {
    const c: AjustesWeb[] = [];
    m({ retroactivos: [{ cuit: '', nombre: '', mes: 1, gravado: '0', exento: '0', aportes: '0' }], sgr: [] }, (x) => c.push(x));
    fireEvent.change(screen.getByLabelText('CUIT del otro empleador'), { target: { value: '30-70000000-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Quitar retroactivo' }));
    expect(c[0].retroactivos[0].cuit).toBe('30-70000000-1');
    expect(c[1].retroactivos).toEqual([]);
  });
});
