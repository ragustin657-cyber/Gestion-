import { describe, expect, it } from 'vitest';
import { numeroAR, precioEnMonedaFactura, reconvertir, type PrecioOrigen } from './formato';

describe('cotización escrita con coma y aviso de cotización pendiente (E143)', () => {
  it('numeroAR acepta coma decimal y punto de miles', () => {
    expect([numeroAR('1050,5'), numeroAR('1.050,5'), numeroAR('1050.5'), numeroAR(' 1000 '), numeroAR('')]).toEqual([1050.5, 1050.5, 1050.5, 1000, 0]);
    expect(numeroAR('abc')).toBeNaN();
  });

  it('una cotización con coma convierte el precio de la orden', () => {
    expect(precioEnMonedaFactura('2101', { monedaCodigo: 'ARS', cotizacion: '1' }, { monedaCodigo: 'USD', cotizacion: '1050,5' })).toBe('2');
    expect(precioEnMonedaFactura('2', { monedaCodigo: 'USD', cotizacion: '1050,5' }, { monedaCodigo: 'ARS', cotizacion: '' })).toBe('2101');
  });

  it('mientras falta la cotización la etiqueta avisa que el precio sigue en la moneda de la orden', () => {
    const o: PrecioOrigen = { precio: '1000', monedaCodigo: 'ARS', cotizacion: '1', convertido: '1000', etiqueta: 'OC 0001-00000001' };
    const [r] = reconvertir([{ precioUnitario: '1000', etiqueta: 'OC 0001-00000001', precioOrigen: o }], { monedaCodigo: 'USD', cotizacion: '' });
    expect([r.precioUnitario, r.etiqueta]).toEqual(['1000', 'OC 0001-00000001 (precio en ARS: cargue la cotización)']);
    const [c] = reconvertir([r], { monedaCodigo: 'USD', cotizacion: '1000' });
    expect([c.precioUnitario, c.etiqueta]).toEqual(['1', 'OC 0001-00000001 (precio convertido de ARS)']);
  });
});
