import { Prisma } from '@prisma/client';
import { repartir } from './reparto';

const D = Prisma.Decimal;
const r = { vendedorId: 'p', comision: new D('10.01'), neto: new D('333.67'), cobrado: new D('403.74'), tipo: 'COBRO' };

describe('reparto de la comisión entre vendedores (E110)', () => {
  it('sin adicionales queda igual', () => {
    expect(repartir(r, [])).toEqual([r]);
  });
  it('70/30: el principal se lleva la diferencia de redondeo', () => {
    const [p, a] = repartir(r, [{ vendedorId: 'a', participacion: '30.00' }]);
    expect([p.vendedorId, p.comision.toFixed(2), p.neto.toFixed(2), p.cobrado.toFixed(2), p.tipo]).toEqual(['p', '7.01', '233.57', '282.62', 'COBRO']);
    expect([a.vendedorId, a.comision.toFixed(2), a.neto.toFixed(2), a.cobrado.toFixed(2)]).toEqual(['a', '3.00', '100.10', '121.12']);
  });
  it('negativos y tres vendedores suman exacto', () => {
    const neg = { ...r, comision: new D('-10.00') };
    const partes = repartir(neg, [{ vendedorId: 'a', participacion: '33.33' }, { vendedorId: 'b', participacion: '33.33' }]);
    expect(partes.map((x) => [x.vendedorId, x.comision.toFixed(2)])).toEqual([['p', '-3.34'], ['a', '-3.33'], ['b', '-3.33']]);
  });
});
