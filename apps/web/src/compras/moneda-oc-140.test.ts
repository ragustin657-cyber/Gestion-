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
  it('E176: el redondeo a 4 decimales es exacto, como el de la API (mitad hacia arriba)', () => {
    // 0,0017 × 1,5 = 0,00255 → 0,0026 (en coma flotante daba 0,0025)
    expect(precioEnMonedaFactura('0.0017', { monedaCodigo: 'USD', cotizacion: '1.5' }, { monedaCodigo: 'ARS', cotizacion: '' })).toBe('0.0026');
    // 0,0725 ÷ 1450 = 0,00005 → 0,0001 (en coma flotante daba 0)
    expect(precioEnMonedaFactura('0.0725', { monedaCodigo: 'ARS', cotizacion: '1' }, { monedaCodigo: 'USD', cotizacion: '1450' })).toBe('0.0001');
  });
  it('E176 (revisión): una cotización enorme, infinita o diminuta no rompe la conversión', () => {
    const f = (cot: string) => precioEnMonedaFactura('1000', { monedaCodigo: 'ARS', cotizacion: '1' }, { monedaCodigo: 'USD', cotizacion: cot });
    expect(f('1111111111111111111111')).toBe('0');
    expect(f('1e400')).toBe('0');
    expect(() => f('0,00000000001')).not.toThrow();
    expect(precioEnMonedaFactura('1', { monedaCodigo: 'USD', cotizacion: '1e400' }, { monedaCodigo: 'ARS', cotizacion: '' })).toBe('Infinity');
  });
  it('E177: con precios grandes el empate se redondea desde el texto, sin el ruido de la coma flotante', () => {
    // 12.345.678,0001 × 0,5 = 6.172.839,00005 → 6.172.839,0001
    expect(precioEnMonedaFactura('12345678.0001', { monedaCodigo: 'USD', cotizacion: '0.5' }, { monedaCodigo: 'ARS', cotizacion: '' })).toBe('6172839.0001');
  });
  it('E178: un resultado de más de un billón conserva todos sus decimales', () => {
    // 987.654.321.012,3457 × 1 → sin pasar por la coma flotante
    expect(precioEnMonedaFactura('987654321012.3457', { monedaCodigo: 'USD', cotizacion: '1' }, { monedaCodigo: 'ARS', cotizacion: '' })).toBe('987654321012.3457');
    expect(precioEnMonedaFactura('-5', { monedaCodigo: 'USD', cotizacion: '0.00001' }, { monedaCodigo: 'ARS', cotizacion: '' })).toBe('-0.0001');
  });
});
