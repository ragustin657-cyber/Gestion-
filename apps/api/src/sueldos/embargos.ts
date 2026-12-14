import { Prisma } from '@prisma/client';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;

/** Embargo vigente para el cálculo de un recibo (spec E88). `saldo` solo en los comunes. */
export interface EmbargoCalc { id: string; tipo: 'COMUN' | 'ALIMENTOS'; fechaOficio: Date; saldo: Dec | null; porcentaje: Dec | null; importeMensual: Dec | null }

const r2 = (d: Dec) => d.toDecimalPlaces(2, D.ROUND_HALF_UP);

/** Parte embargable de la base según el Decreto 484/87: 10 % del excedente del SMVM hasta 2 SMVM, 20 % por encima. */
export function cupoLegal(base: Dec, smvm: Dec): Dec {
  if (base.lte(smvm)) return new D(0);
  return r2(base.minus(smvm).times(base.lte(smvm.times(2)) ? '0.10' : '0.20'));
}

/** Retención de cada embargo: alimentos primero y después los comunes, cada grupo por fecha del oficio; `tope` = neto disponible. */
export function calcularEmbargos(base: Dec, smvm: Dec | null, embargos: EmbargoCalc[], tope: Dec = base): { embargoId: string; importe: Dec }[] {
  const orden = (t: EmbargoCalc['tipo']) => embargos.filter((e) => e.tipo === t).sort((a, b) => a.fechaOficio.getTime() - b.fechaOficio.getTime() || a.id.localeCompare(b.id));
  const res: { embargoId: string; importe: Dec }[] = [];
  let resto = D.max(0, D.min(base, tope));
  for (const e of orden('ALIMENTOS')) {
    const pedido = e.importeMensual ?? r2(base.times(e.porcentaje ?? 0).div(100));
    const importe = D.min(pedido, resto);
    if (importe.gt(0)) { res.push({ embargoId: e.id, importe }); resto = resto.minus(importe); }
  }
  let cupo = smvm ? D.min(cupoLegal(base, smvm), resto) : new D(0);
  for (const e of orden('COMUN')) {
    const importe = D.min(cupo, e.saldo ?? 0);
    if (importe.gt(0)) { res.push({ embargoId: e.id, importe }); cupo = cupo.minus(importe); }
  }
  return res;
}
