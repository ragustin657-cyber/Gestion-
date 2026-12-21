import { importeFila } from './pdf-recibo';

describe('PDF del recibo: moneda de cada fila (E127)', () => {
  it('en pesos va sin etiqueta; en otra moneda lleva su código', () => {
    expect(importeFila({ descripcion: 'Factura', importe: '1210', moneda: 'ARS' })).toBe('1.210,00');
    expect(importeFila({ descripcion: 'Efectivo USD', importe: '100', moneda: 'USD' })).toBe('USD 100,00');
    expect(importeFila({ descripcion: 'Retención', importe: '5' })).toBe('5,00');
  });
});

describe('filas de valores del recibo (revisión E127)', () => {
  it('cheques y transferencias llevan la moneda en que se cobraron', async () => {
    const { filasValores } = await import('./recibos.service');
    const f = filasValores({
      efectivo: [{ monedaCodigo: 'USD', importe: 100 }],
      cheques: [{ banco: 'Galicia', numero: '1', fechaPago: new Date('2026-12-01'), importe: 500, monedaCodigo: 'USD' }],
      transferencias: [{ referencia: null, fecha: new Date('2026-12-02'), importe: 50, monedaCodigo: 'USD' }],
      cupones: [{ tarjeta: 'Visa', numero: null, cuotas: 1, importe: 10 }],
    });
    expect(f.map((x) => x.moneda)).toEqual(['USD', 'USD', 'USD', 'ARS']);
  });
});
