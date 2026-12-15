import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { DatosConfigIntereses } from './dto';

export interface TramoInteres { desdeDias: number; tasaMensual: Prisma.Decimal }

/** Tramos guardados, ordenados por días (E113). */
export const tramosDe = (j: Prisma.JsonValue | undefined): TramoInteres[] =>
  (Array.isArray(j) ? (j as { desdeDias: number; tasaMensual: number }[]) : [])
    .map((t) => ({ desdeDias: t.desdeDias, tasaMensual: new Prisma.Decimal(t.tasaMensual) }))
    .sort((a, b) => a.desdeDias - b.desdeDias);

/** Tasa de un renglón (E113): la del cliente; si no, la del tramo de mayor «desde» alcanzado por los días de mora; si no, la base. */
export function tasaAplicable(base: Prisma.Decimal, tramos: TramoInteres[], diasMora: number, delCliente: Prisma.Decimal | null): Prisma.Decimal {
  if (delCliente) return delCliente;
  return tramos.filter((t) => t.desdeDias <= diasMora).pop()?.tasaMensual ?? base;
}

/** Tasa mensual de intereses por mora de la empresa (spec E27 §3). */
@Injectable()
export class ConfigInteresesService {
  constructor(private readonly tenant: TenantPrisma) {}

  async ver() {
    const c = await this.tenant.db.configIntereses.findFirst();
    return {
      tasaMensual: c ? c.tasaMensual.toFixed(2) : null, descripcion: c?.descripcion ?? 'Intereses por mora',
      tramos: tramosDe(c?.tramos).map((t) => ({ desdeDias: t.desdeDias, tasaMensual: t.tasaMensual.toFixed(2) })),
      compuesto: c?.compuesto ?? false, chequesRechazados: c?.chequesRechazados ?? false,
    };
  }

  async guardar(d: DatosConfigIntereses) {
    // Upsert por empresa: dos guardados simultáneos no chocan con la clave única
    // Los campos que no vienen no cambian (una pantalla que no los conoce no los borra)
    const opcionales = {
      ...(d.tramos !== undefined ? { tramos: [...d.tramos].sort((a, b) => a.desdeDias - b.desdeDias) as unknown as Prisma.InputJsonValue } : {}),
      ...(d.compuesto !== undefined ? { compuesto: d.compuesto } : {}),
      ...(d.chequesRechazados !== undefined ? { chequesRechazados: d.chequesRechazados } : {}),
    };
    await this.tenant.db.configIntereses.upsert({
      where: { empresaId: this.tenant.empresaId },
      update: { tasaMensual: d.tasaMensual, ...(d.descripcion !== undefined ? { descripcion: d.descripcion } : {}), ...opcionales },
      create: { empresaId: this.tenant.empresaId, tasaMensual: d.tasaMensual, descripcion: d.descripcion ?? 'Intereses por mora', ...opcionales },
    });
    return this.ver();
  }

  /** Configuración obligatoria para calcular o liquidar. */
  async requerida(tx: TxEmpresa) {
    const c = await tx.configIntereses.findFirst();
    if (!c) throw new BadRequestException('Configure la tasa de interés por mora');
    return c;
  }
}
