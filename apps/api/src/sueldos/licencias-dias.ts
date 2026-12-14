import { TxEmpresa } from '../prisma/tenant-prisma.service';

const DIA = 86400000;
const diasEntre = (desde: Date, hasta: Date) => Math.round((hasta.getTime() - desde.getTime()) / DIA) + 1;

const max = (a: Date, b: Date) => (a > b ? a : b), min = (a: Date, b: Date) => (a < b ? a : b);

/**
 * Días de licencia sin goce de cada empleado dentro de [desde, hasta] (E95), recortados a su relación laboral:
 * una licencia cargada antes de un egreso (o de un cambio de ingreso) no cuenta los días fuera de ella.
 */
export async function diasSinGoceEntre(tx: TxEmpresa, empleados: { id: string; fechaIngreso: Date; fechaEgreso: Date | null }[], desde: Date, hasta: Date): Promise<Map<string, number>> {
  const ls = await tx.licenciaEmpleado.findMany({ where: { empleadoId: { in: empleados.map((e) => e.id) }, tipo: 'SIN_GOCE', desde: { lte: hasta }, hasta: { gte: desde } } });
  const porId = new Map(empleados.map((e) => [e.id, e]));
  const m = new Map<string, number>();
  for (const l of ls) {
    const e = porId.get(l.empleadoId)!;
    const d = max(max(l.desde, desde), e.fechaIngreso), h = min(min(l.hasta, hasta), e.fechaEgreso ?? hasta);
    if (h >= d) m.set(l.empleadoId, (m.get(l.empleadoId) ?? 0) + diasEntre(d, h));
  }
  return m;
}
