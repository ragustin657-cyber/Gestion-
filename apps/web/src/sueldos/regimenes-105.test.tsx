import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { RUBROS_EXENTOS } from './ConceptosPage';
import { CasillasBeneficios, TIPOS_DEDUCCION, type BeneficiosWeb } from './GananciasPages';

describe('regímenes especiales de Ganancias (E105)', () => {
  it('rubros exentos y tipos de deducción nuevos', () => {
    expect(RUBROS_EXENTOS.map((r) => r.value)).toEqual(expect.arrayContaining(['TIERRA_DEL_FUEGO', 'PETROLEROS_POZO', 'PODER_JUDICIAL']));
    expect(TIPOS_DEDUCCION.map((r) => r.value)).toEqual(expect.arrayContaining(['ANTARTIDA', 'ACTORES']));
  });

  it('las casillas del F.572 conservan las demás al cambiar una', () => {
    const v: BeneficiosWeb[] = [];
    render(<MantineProvider><CasillasBeneficios valor={{ jubilado: false, zonaPatagonica: true }} onChange={(x) => v.push(x)} /></MantineProvider>);
    expect((screen.getByLabelText('Zona patagónica: deducciones del art. 30 con el 22 %') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByLabelText('Jubilado, pensionado o retirado: deducción específica (sección 5)'));
    fireEvent.click(screen.getByLabelText('Medida cautelar sobre la retención de Ganancias'));
    expect(v).toEqual([{ jubilado: true, zonaPatagonica: true }, { jubilado: false, zonaPatagonica: true, cautelar: true }]);
  });
});
