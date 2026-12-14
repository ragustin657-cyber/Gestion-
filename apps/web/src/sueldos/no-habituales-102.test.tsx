import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { CampoNoHabitual, cambiarClase, type Form } from './ConceptosPage';

describe('conceptos no habituales (E102)', () => {
  it('casilla de no habitual', () => {
    const v: boolean[] = [];
    render(<MantineProvider><CampoNoHabitual valor={false} onChange={(x) => v.push(x)} /></MantineProvider>);
    fireEvent.click(screen.getByLabelText('No habitual (Ganancias: se prorratea)'));
    expect(v).toEqual([true]);
  });

  it('un descuento no es no habitual', () => {
    const f = { clase: 'REMUNERATIVO', noHabitualGanancias: true, exentoGanancias: false, rubroExentoGanancias: null } as unknown as Form;
    expect(cambiarClase(f, 'DESCUENTO').noHabitualGanancias).toBe(false);
    expect(cambiarClase(f, 'NO_REMUNERATIVO').noHabitualGanancias).toBe(true);
  });
});
