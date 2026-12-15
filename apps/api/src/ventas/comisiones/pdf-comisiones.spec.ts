import { etiquetaRenglon, nombreComprobante } from './pdf-comisiones';

describe('PDF de comisiones: renglones (revisión E108)', () => {
  it('etiqueta de cada tipo de renglón', () => {
    expect(['COBRO', 'ANULACION', 'RECHAZO', 'FACTURA', 'NOTA_CREDITO'].map(etiquetaRenglon)).toEqual(['Cobro', 'Cobro anulado', 'Cheque rechazado', 'Factura', 'Nota de crédito']);
  });
  it('nombre del comprobante con su tipo', () => {
    expect(nombreComprobante({ tipo: 'NOTA_CREDITO', letra: 'A', puntoVenta: 2, numero: 15 })).toBe('NC A 0002-00000015');
    expect(nombreComprobante({ tipo: 'FACTURA', letra: 'B', puntoVenta: 1, numero: null })).toBe('FC B 0001-00000000');
  });
});
