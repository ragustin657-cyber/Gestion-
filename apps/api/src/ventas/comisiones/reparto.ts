import { Prisma } from '@prisma/client';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
const r2 = (x: Dec) => x.toDecimalPlaces(2, D.ROUND_HALF_UP);

export interface Adicional { vendedorId: string; participacion: string }

/**
 * Reparte un renglón de comisión entre el vendedor principal y los adicionales (E110): comisión, neto y cobrado proporcionales a la
 * participación, redondeados; el principal (100 − suma) se lleva la diferencia para que el total no cambie.
 */
export function repartir<T extends { vendedorId: string; comision: Dec; neto: Dec; cobrado: Dec }>(r: T, adicionales: Adicional[]): T[] {
  if (!adicionales.length) return [r];
  const partes = adicionales.map((a) => {
    const p = new D(a.participacion).div(100);
    return { ...r, vendedorId: a.vendedorId, comision: r2(r.comision.times(p)), neto: r2(r.neto.times(p)), cobrado: r2(r.cobrado.times(p)) };
  });
  const resto = (campo: 'comision' | 'neto' | 'cobrado') => r[campo].minus(partes.reduce((s, x) => s.plus(x[campo]), new D(0)));
  return [{ ...r, comision: resto('comision'), neto: resto('neto'), cobrado: resto('cobrado') }, ...partes];
}
