import { describe, expect, it } from 'vitest';
import { reconvertir, type PrecioOrigen } from './formato';

const origen = (o: Partial<PrecioOrigen> = {}): PrecioOrigen => ({ precio: '1000', monedaCodigo: 'ARS', cotizacion: '1', convertido: '1000', etiqueta: 'OC 0001-00000001', ...o });
const renglon = (o: Partial<PrecioOrigen> = {}, precioUnitario = '1000') => ({ descripcion: 'Caño', precioUnitario, etiqueta: 'OC 0001-00000001', precioOrigen: origen(o) });

describe('reconvertir precios traídos de la orden de compra (E142)', () => {
  it('al pasar la factura a dólares convierte el precio en pesos de la OC y marca la etiqueta', () => {
    const [r] = reconvertir([renglon()], { monedaCodigo: 'USD', cotizacion: '1000' });
    expect(r.precioUnitario).toBe('1');
    expect(r.etiqueta).toBe('OC 0001-00000001 (precio convertido de ARS)');
    expect(r.precioOrigen.convertido).toBe('1');
  });

  it('sin cotización deja el precio y lo convierte cuando se carga', () => {
    const rs = reconvertir([renglon()], { monedaCodigo: 'USD', cotizacion: '' });
    expect(rs[0].precioUnitario).toBe('1000');
    expect(reconvertir(rs, { monedaCodigo: 'USD', cotizacion: '500' })[0].precioUnitario).toBe('2');
  });

  it('un precio editado a mano no se pisa', () => {
    const [r] = reconvertir([renglon({}, '950')], { monedaCodigo: 'USD', cotizacion: '1000' });
    expect(r.precioUnitario).toBe('950');
  });

  it('un renglón sin origen queda igual', () => {
    const r = { descripcion: 'Flete', precioUnitario: '50' };
    expect(reconvertir([r], { monedaCodigo: 'USD', cotizacion: '1000' })[0]).toBe(r);
  });

  it('al volver a la moneda de la OC restituye el precio original y la etiqueta sin sufijo', () => {
    const usd = reconvertir([renglon()], { monedaCodigo: 'USD', cotizacion: '1000' });
    const usd2 = reconvertir(usd, { monedaCodigo: 'USD', cotizacion: '800' });
    expect(usd2[0].etiqueta).toBe('OC 0001-00000001 (precio convertido de ARS)');
    const [r] = reconvertir(usd2, { monedaCodigo: 'ARS', cotizacion: '' });
    expect([r.precioUnitario, r.etiqueta]).toEqual(['1000', 'OC 0001-00000001']);
  });

  it('un precio editado no se pisa, pero la etiqueta sigue a la moneda de la factura (revisión E142)', () => {
    const [usd] = reconvertir([renglon({}, '950')], { monedaCodigo: 'USD', cotizacion: '1000' });
    expect([usd.precioUnitario, usd.etiqueta]).toEqual(['950', 'OC 0001-00000001 (precio editado; la orden está en ARS)']);
    const [ars] = reconvertir([usd], { monedaCodigo: 'ARS', cotizacion: '' });
    expect([ars.precioUnitario, ars.etiqueta]).toEqual(['950', 'OC 0001-00000001']);
  });
});
