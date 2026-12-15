import { Prisma } from '@prisma/client';
import { comisionComprobante } from './comision-comprobante';

const D = (x: number) => new Prisma.Decimal(x);
const r = (neto: number, o: { cantidad?: number; art?: number; rubro?: number; costo?: number } = {}) =>
  ({ neto: D(neto), cantidad: D(o.cantidad ?? 1), pctArticulo: o.art === undefined ? null : D(o.art), pctRubro: o.rubro === undefined ? null : D(o.rubro), costoUnitario: o.costo === undefined ? null : D(o.costo) });

describe('comisión del comprobante (E107)', () => {
  it('porcentaje del artículo, si no del rubro, si no del vendedor', () => {
    const c = comisionComprobante({ renglones: [r(1000, { art: 10, rubro: 5 }), r(1000, { rubro: 5 }), r(1000)], netoComprobante: D(3000), cotizacion: D(1), pctVendedor: D(3), base: 'NETO' });
    expect(c.toFixed(2)).toBe('180.00');
  });

  it('si los netos de los renglones no suman el neto del comprobante, se prorratean (hoy ya vienen con el descuento general)', () => {
    const c = comisionComprobante({ renglones: [r(1000, { art: 10 }), r(1000)], netoComprobante: D(1800), cotizacion: D(1), pctVendedor: D(5), base: 'NETO' });
    expect(c.toFixed(2)).toBe('135.00');
  });

  it('margen: neto menos costo (en la moneda del comprobante); negativo da 0; sin artículo = neto', () => {
    const c = comisionComprobante({
      renglones: [r(100, { cantidad: 2, costo: 30000 }), r(50, { costo: 100000 }), r(10)],
      netoComprobante: D(160), cotizacion: D(1000), pctVendedor: D(10), base: 'MARGEN',
    });
    // (100 − 2×30) × 10 % + 0 + 10 × 10 % = 4 + 0 + 1
    expect(c.toFixed(2)).toBe('5.00');
  });

  it('sin renglones o neto 0', () => {
    expect(comisionComprobante({ renglones: [], netoComprobante: D(0), cotizacion: D(1), pctVendedor: D(3), base: 'NETO' }).toFixed(2)).toBe('0.00');
  });
});
