import { ejercicioPorDefecto } from './comun';

describe('ejercicio propuesto en las pantallas (revisión E62)', () => {
  const lista = [
    { id: 'e2027', desde: '2027-01-01', hasta: '2027-12-31', estado: 'ABIERTO' },
    { id: 'e2026', desde: '2026-01-01', hasta: '2026-12-31', estado: 'ABIERTO' },
    { id: 'e2025', desde: '2025-01-01', hasta: '2025-12-31', estado: 'CERRADO' },
  ];
  it('propone el ejercicio que contiene la fecha de hoy aunque exista el siguiente', () => {
    expect(ejercicioPorDefecto(lista, '2026-12-01')?.id).toBe('e2026');
  });
  it('sin ejercicio para hoy, el primero abierto; sin abiertos, el primero', () => {
    expect(ejercicioPorDefecto(lista, '2028-03-01')?.id).toBe('e2027');
    expect(ejercicioPorDefecto([lista[2]], '2028-03-01')?.id).toBe('e2025');
    expect(ejercicioPorDefecto([], '2028-03-01')).toBeUndefined();
  });
});
