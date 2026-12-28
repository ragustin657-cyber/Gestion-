import { textoPresentacion } from './GananciasPages';

describe('F.572: de qué presentación salen los datos (E159)', () => {
  it('la importada sin número no se informa con el último número cargado', () => {
    expect(textoPresentacion({ origen: 'IMPORTADO', nroPresentacion: 5, sinNumero: true })).toBe('presentación sin número');
    expect(textoPresentacion({ origen: 'IMPORTADO', nroPresentacion: 0 })).toBe('presentación sin número');
    expect(textoPresentacion({ origen: 'IMPORTADO', nroPresentacion: 5, sinNumero: false })).toBe('presentación 5');
    expect(textoPresentacion({ origen: 'MANUAL', nroPresentacion: 0 })).toBe('cargado a mano');
  });
});
