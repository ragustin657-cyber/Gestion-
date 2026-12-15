import { MantineProvider } from '@mantine/core';
import { render, screen } from '@testing-library/react';
import { CAMPO_COMISION } from '../articulos/RubrosArticulosPage';
import { FormAbm } from '../abm/FormAbm';
import { BASES_COMISION } from './ComisionesPages';

describe('comisiones por artículo o rubro y margen (E107)', () => {
  it('campo de comisión del artículo y del rubro', () => {
    render(<MantineProvider><FormAbm campos={[CAMPO_COMISION]} valoresIniciales={{}} onEnviar={async () => undefined} onExito={() => undefined} /></MantineProvider>);
    expect(screen.getByLabelText('Comisión (%)')).toBeTruthy();
    expect(CAMPO_COMISION.tipo).toBe('numero');
  });

  it('bases de la comisión del vendedor', () => {
    expect(BASES_COMISION).toEqual([{ value: 'NETO', label: 'Sobre el neto' }, { value: 'MARGEN', label: 'Sobre el margen (neto − costo)' }]);
  });
});
