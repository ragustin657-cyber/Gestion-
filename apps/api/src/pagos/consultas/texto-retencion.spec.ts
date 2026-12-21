import { textoComprobanteRetenido } from './consultas-pagos.service';

describe('textoComprobanteRetenido (E123)', () => {
  it('nombra la nota de débito y muestra fecha y total en formato local', () => {
    expect(textoComprobanteRetenido('Régimen IVA', { tipo: 'NOTA_DEBITO', letra: 'A', puntoVenta: '3', numero: '12', fecha: '2026-11-05', total: '121000.5' }))
      .toBe('Régimen IVA — nota de débito A 00003-00000012 del 05/11/2026 por $ 121.000,50');
    expect(textoComprobanteRetenido('Régimen IVA', { tipo: 'FACTURA', letra: 'A', puntoVenta: '3', numero: '12', fecha: '2026-11-05', total: '100' }))
      .toBe('Régimen IVA — factura A 00003-00000012 del 05/11/2026 por $ 100,00');
  });
});
