import { TxEmpresa } from '../prisma/tenant-prisma.service';

const DIA = 86400000;
const diasEntre = (desde: Date, hasta: Date) => Math.round((hasta.getTime() - desde.getTime()) / DIA) + 1;

/** Días de licencia sin goce de cada empleado dentro de [desde, hasta] (E95). */
export async function diasSinGoceEntre(tx: TxEmpresa, empleadoIds: string[], desde: Date, hasta: Date): Promise<Map<string, number>> {
  const ls = await tx.licenciaEmpleado.findMany({ where: { empleadoId: { in: empleadoIds }, tipo: 'SIN_GOCE', desde: { lte: hasta }, hasta: { gte: desde } } });
  const m = new Map<string, number>();
  for (const l of ls) m.set(l.empleadoId, (m.get(l.empleadoId) ?? 0) + diasEntre(l.desde > desde ? l.desde : desde, l.hasta < hasta ? l.hasta : hasta));
  return m;
}
