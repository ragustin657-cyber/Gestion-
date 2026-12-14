import { Prisma } from '@prisma/client';
import { calcularEmbargos, cupoLegal, EmbargoCalc } from './embargos';

const D = Prisma.Decimal;
const smvm = new D(300000);
const comun = (id: string, fecha: string, saldo: number): EmbargoCalc => ({ id, tipo: 'COMUN', fechaOficio: new Date(fecha), saldo: new D(saldo), porcentaje: null, importeMensual: null });
const alim = (id: string, fecha: string, d: { porcentaje?: number; importeMensual?: number }): EmbargoCalc => ({ id, tipo: 'ALIMENTOS', fechaOficio: new Date(fecha), saldo: null, porcentaje: d.porcentaje != null ? new D(d.porcentaje) : null, importeMensual: d.importeMensual != null ? new D(d.importeMensual) : null });
const ver = (r: { embargoId: string; importe: Prisma.Decimal }[]) => r.map((x) => [x.embargoId, x.importe.toFixed(2)]);

describe('embargos (E88)', () => {
  it('cupo legal del Decreto 484/87', () => {
    expect(cupoLegal(new D(300000), smvm).toFixed(2)).toBe('0.00');
    expect(cupoLegal(new D(450000), smvm).toFixed(2)).toBe('15000.00');
    expect(cupoLegal(new D(600000), smvm).toFixed(2)).toBe('30000.00');
    expect(cupoLegal(new D(900000), smvm).toFixed(2)).toBe('120000.00');
  });

  it('dos comunes: el segundo toma lo que deja el primero, en orden de oficio', () => {
    expect(ver(calcularEmbargos(new D(900000), smvm, [comun('b', '2026-05-01', 500000), comun('a', '2026-03-01', 100000)]))).toEqual([['a', '100000.00'], ['b', '20000.00']]);
  });

  it('saldo menor que el cupo y comunes sin cupo', () => {
    expect(ver(calcularEmbargos(new D(900000), smvm, [comun('a', '2026-03-01', 5000.5)]))).toEqual([['a', '5000.50']]);
    expect(calcularEmbargos(new D(250000), smvm, [comun('a', '2026-03-01', 5000)])).toEqual([]);
  });

  it('alimentos primero, por porcentaje o importe, sin el límite legal y nunca más que la base', () => {
    expect(ver(calcularEmbargos(new D(900000), smvm, [comun('c', '2026-01-01', 500000), alim('a', '2026-06-01', { porcentaje: 20 })]))).toEqual([['a', '180000.00'], ['c', '120000.00']]);
    expect(ver(calcularEmbargos(new D(250000), null, [alim('a', '2026-06-01', { importeMensual: 50000 })]))).toEqual([['a', '50000.00']]);
    expect(ver(calcularEmbargos(new D(40000), null, [alim('a', '2026-06-01', { importeMensual: 50000 }), alim('b', '2026-07-01', { porcentaje: 10 })]))).toEqual([['a', '40000.00']]);
  });

  it('el común no supera lo que queda después de alimentos', () => {
    expect(ver(calcularEmbargos(new D(900000), smvm, [alim('a', '2026-06-01', { porcentaje: 90 }), comun('c', '2026-01-01', 500000)]))).toEqual([['a', '810000.00'], ['c', '90000.00']]);
  });

  it('nunca retiene más que el neto disponible (otros descuentos)', () => {
    expect(ver(calcularEmbargos(new D(900000), smvm, [alim('a', '2026-06-01', { importeMensual: 850000 }), comun('c', '2026-01-01', 500000)], new D(860000)))).toEqual([['a', '850000.00'], ['c', '10000.00']]);
  });
});
