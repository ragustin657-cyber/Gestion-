import { BadRequestException } from '@nestjs/common';
import { monedaArcaApi } from './codigo-arca';

describe('moneda sin código de ARCA (E135)', () => {
  it('las conocidas devuelven su código', () => {
    expect([monedaArcaApi('ARS'), monedaArcaApi('USD'), monedaArcaApi('EUR')]).toEqual(['PES', 'DOL', '060']);
  });
  it('una moneda sin código es un 400 que la nombra, no un 500', () => {
    expect(() => monedaArcaApi('XAU')).toThrow(BadRequestException);
    expect(() => monedaArcaApi('XAU')).toThrow('La moneda XAU no tiene código de ARCA: no se puede informar a ARCA un comprobante en esa moneda');
  });
});
