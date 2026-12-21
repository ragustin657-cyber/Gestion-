import { importeFila } from './pdf-recibo';

describe('PDF del recibo: moneda de cada fila (E127)', () => {
  it('en pesos va sin etiqueta; en otra moneda lleva su código', () => {
    expect(importeFila({ descripcion: 'Factura', importe: '1210', moneda: 'ARS' })).toBe('1.210,00');
    expect(importeFila({ descripcion: 'Efectivo USD', importe: '100', moneda: 'USD' })).toBe('USD 100,00');
    expect(importeFila({ descripcion: 'Retención', importe: '5' })).toBe('5,00');
  });
});
