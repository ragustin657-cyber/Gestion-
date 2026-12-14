import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ReduccionContribuciones } from '@prisma/client';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';

const D = Prisma.Decimal;
export interface DatosReduccion { regimen: string; porcentaje: number; desde: string; hasta?: string | null }

const mes = (s: string) => ({ anio: Number(s.slice(0, 4)), mes: Number(s.slice(5, 7)) });
const clave = (anio: number, m: number) => anio * 12 + m;
const texto = (anio: number, m: number) => `${anio}-${String(m).padStart(2, '0')}`;
const desdeDe = (r: ReduccionContribuciones) => clave(r.desdeAnio, r.desdeMes);
const hastaDe = (r: ReduccionContribuciones) => (r.hastaAnio && r.hastaMes ? clave(r.hastaAnio, r.hastaMes) : Infinity);

/** Reducciones de contribuciones de seguridad social por regímenes promocionales (spec E90). */
@Injectable()
export class ReduccionesService {
  constructor(private readonly tenant: TenantPrisma) {}

  private salida(r: ReduccionContribuciones) {
    return { id: r.id, empleadoId: r.empleadoId, regimen: r.regimen, porcentaje: new D(r.porcentaje).toString(), desde: texto(r.desdeAnio, r.desdeMes), hasta: r.hastaAnio && r.hastaMes ? texto(r.hastaAnio, r.hastaMes) : null };
  }

  /** Las liquidaciones cerradas guardan sus contribuciones y el F.931 marca la reducción: no se cambia su período (revisión E90). */
  private async validarSinCerradas(tx: TxEmpresa, empleadoId: string, kd: number, kh: number) {
    const ls = await tx.liquidacion.findMany({ where: { estado: 'CERRADA', recibos: { some: { empleadoId } } }, select: { anio: true, mes: true } });
    if (ls.some((l) => kd <= clave(l.anio, l.mes) && clave(l.anio, l.mes) <= kh))
      throw new BadRequestException('Hay liquidaciones cerradas del empleado en ese período: reábralas antes de cambiar la reducción');
  }

  private async bloquearEmpleado(tx: TxEmpresa, empleadoId: string) {
    const [e] = await tx.$queryRawUnsafe<{ id: string }[]>(`SELECT id FROM "Empleado" WHERE id = $1::uuid AND "empresaId" = $2::uuid FOR UPDATE`, empleadoId, this.tenant.empresaId);
    if (!e) throw new NotFoundException('Empleado inexistente');
  }

  async listar(empleadoId: string) {
    const rs = await this.tenant.db.reduccionContribuciones.findMany({ where: { empleadoId }, orderBy: [{ desdeAnio: 'asc' }, { desdeMes: 'asc' }] });
    return rs.map((r) => this.salida(r));
  }

  crear(empleadoId: string, d: DatosReduccion) {
    if (!(d.porcentaje > 0 && d.porcentaje <= 100)) throw new BadRequestException('El porcentaje va de 0 a 100');
    const desde = mes(d.desde), hasta = d.hasta ? mes(d.hasta) : null;
    const kd = clave(desde.anio, desde.mes), kh = hasta ? clave(hasta.anio, hasta.mes) : Infinity;
    if (kh < kd) throw new BadRequestException('El mes hasta no puede ser anterior al desde');
    return this.tenant.transaccion(async (tx) => {
      // Bloquea al empleado para que dos altas simultáneas no se superpongan
      await this.bloquearEmpleado(tx, empleadoId);
      const otras = await tx.reduccionContribuciones.findMany({ where: { empleadoId } });
      if (otras.some((o) => desdeDe(o) <= kh && kd <= hastaDe(o))) throw new BadRequestException('El empleado ya tiene una reducción en ese período');
      await this.validarSinCerradas(tx, empleadoId, kd, kh);
      const r = await tx.reduccionContribuciones.create({ data: {
        empresaId: this.tenant.empresaId, empleadoId, regimen: d.regimen.trim(), porcentaje: d.porcentaje,
        desdeAnio: desde.anio, desdeMes: desde.mes, hastaAnio: hasta?.anio ?? null, hastaMes: hasta?.mes ?? null,
      } });
      return this.salida(r);
    });
  }

  eliminar(id: string) {
    return this.tenant.transaccion(async (tx) => {
      const r = await tx.reduccionContribuciones.findUnique({ where: { id } });
      if (!r) throw new NotFoundException('Reducción inexistente');
      await this.bloquearEmpleado(tx, r.empleadoId);
      await this.validarSinCerradas(tx, r.empleadoId, desdeDe(r), hastaDe(r));
      await tx.reduccionContribuciones.delete({ where: { id } });
      return { ok: true };
    });
  }
}

/** Porcentaje de reducción vigente en el mes para cada empleado que tiene una. */
export async function reduccionesVigentes(tx: TxEmpresa, empleadoIds: string[], anio: number, m: number): Promise<Map<string, Prisma.Decimal>> {
  if (!empleadoIds.length) return new Map();
  const k = clave(anio, m);
  const rs = await tx.reduccionContribuciones.findMany({ where: { empleadoId: { in: empleadoIds } } });
  return new Map(rs.filter((r) => desdeDe(r) <= k && k <= hastaDe(r)).map((r) => [r.empleadoId, new D(r.porcentaje)]));
}
