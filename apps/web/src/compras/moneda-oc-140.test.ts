import { precioEnMonedaFactura } from './formato';

describe('precio de la orden de compra en la moneda de la factura (E140)', () => {
  it('misma moneda: el precio no cambia', () => {
    expect(precioEnMonedaFactura('1000', { monedaCodigo: 'USD', cotizacion: '900' }, { monedaCodigo: 'USD', cotizacion: '1000' })).toBe('1000');
  });
  it('OC en dólares y factura en pesos: se pasa con la cotización de la OC', () => {
    expect(precioEnMonedaFactura('10', { monedaCodigo: 'USD', cotizacion: '950.5' }, { monedaCodigo: 'ARS', cotizacion: '' })).toBe('9505');
  });
  it('OC en pesos y factura en dólares: se divide por la cotización de la factura (hasta 4 decimales)', () => {
    expect(precioEnMonedaFactura('1000', { monedaCodigo: 'ARS', cotizacion: '1' }, { monedaCodigo: 'USD', cotizacion: '1450' })).toBe('0.6897');
  });
  it('factura en dólares sin cotización cargada: no se puede convertir (null)', () => {
    expect(precioEnMonedaFactura('1000', { monedaCodigo: 'ARS', cotizacion: '1' }, { monedaCodigo: 'USD', cotizacion: '' })).toBeNull();
  });
});
