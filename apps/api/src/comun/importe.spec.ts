import { importeAR, menosAR, pesosAR } from './importe';

describe('importes en formato argentino (E136)', () => {
  it('pesosAR pone el signo antes del $', () => {
    expect([pesosAR(1234.5), pesosAR('-1234.5'), pesosAR('0'), pesosAR('-0.001')]).toEqual(['$ 1.234,50', '-$ 1.234,50', '$ 0,00', '$ 0,00']);
  });
  it('menosAR muestra una resta como -$ x', () => {
    expect([menosAR('100'), menosAR(0)]).toEqual(['-$ 100,00', '$ 0,00']);
  });
  it('importeAR sin símbolo', () => {
    expect(importeAR('1234567.891')).toBe('1.234.567,89');
  });
});
