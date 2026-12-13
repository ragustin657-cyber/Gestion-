import { Prisma } from '@prisma/client';
import { antiguedadEnDolares } from './dolares';

const fila = (id: string, aVencer: string, d1_30: string, aFavor = '0.00') => {
  const total = (Number(aVencer) + Number(d1_30) + Number(aFavor)).toFixed(2);
  return { terceroId: id, nombre: id, aVencer, d1_30, d31_60: '0.00', d61_90: '0.00', mas90: '0.00', aFavor, total };
};

describe('antigüedad en dólares (revisión E79)', () => {
  it('los totales son la suma de los importes convertidos, con signo', () => {
    const r = antiguedadEnDolares({
      filas: [fila('a', '100.00', '100.00'), fila('b', '100.00', '0.00', '-100.00')],
      totales: { aVencer: '200.00', d1_30: '100.00', d31_60: '0.00', d61_90: '0.00', mas90: '0.00', aFavor: '-100.00', total: '200.00' },
    }, () => new Prisma.Decimal(300));
    expect(r.filas[0]).toMatchObject({ aVencer: '0.33', d1_30: '0.33', total: '0.66' });
    expect(r.filas[1]).toMatchObject({ aVencer: '0.33', aFavor: '-0.33', total: '0.00' });
    expect(r.totales).toMatchObject({ aVencer: '0.66', d1_30: '0.33', aFavor: '-0.33', total: '0.66' });
  });

  it('sin saldos no pide cotización', () => {
    const r = antiguedadEnDolares({ filas: [], totales: { aVencer: '0.00', d1_30: '0.00', d31_60: '0.00', d61_90: '0.00', mas90: '0.00', aFavor: '0.00', total: '0.00' } }, () => { throw new Error('no'); });
    expect(r.totales.total).toBe('0.00');
  });
});
