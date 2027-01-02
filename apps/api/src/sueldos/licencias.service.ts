import { TIEMPO_SUELDOS } from './tiempo';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TipoLicencia } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { CLAVE_CONTEXTO, ContextoRequest } from '../contexto/contexto';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { LiquidacionesService } from './liquidaciones.service';

const DIA = 86400000;
const aFecha = (s: string) => new Date(`${s}T00:00:00Z`);
const dia = (f: Date) => f.toISOString().slice(0, 10);
const ddmmaaaa = (f: Date) => dia(f).split('-').reverse().join('/');
const mmaaaa = (anio: number, mes: number) => `${String(mes).padStart(2, '0')}/${anio}`;
const diasEntre = (desde: Date, hasta: Date) => Math.round((hasta.getTime() - desde.getTime()) / DIA) + 1;

export interface DatosLicencia { empleadoId: string; tipo: TipoLicencia; desde: string; hasta: string; observaciones?: string | null }

/** Días legales del art. 158 LCT por tipo (los convenios pueden dar más: superarlos es un aviso). */
const LEGALES: Partial<Record<TipoLicencia, [number, string]>> = {
  NACIMIENTO: [2, 'nacimiento'], MATRIMONIO: [10, 'matrimonio'], FALLECIMIENTO: [3, 'fallecimiento'], FALLECIMIENTO_HERMANO: [1, 'fallecimiento de hermano'], EXAMEN: [2, 'examen'],
};
const EXAMEN_ANUAL = 10;

/** Meses (año, mes) que toca un rango de fechas. */
function mesesEntre(desde: Date, hasta: Date) {
  const r: { anio: number; mes: number }[] = [];
  for (let a = desde.getUTCFullYear(), m = desde.getUTCMonth() + 1; a < hasta.getUTCFullYear() || (a === hasta.getUTCFullYear() && m <= hasta.getUTCMonth() + 1); m === 12 ? (a++, m = 1) : m++) r.push({ anio: a, mes: m });
  return r;
}

/** Licencias especiales y sin goce (spec E95). */
@Injectable()
export class LicenciasService {
  constructor(private readonly tenant: TenantPrisma, private readonly liquidaciones: LiquidacionesService, private readonly cls: ClsService) {}

  private salida(l: { id: string; empleadoId: string; tipo: TipoLicencia; desde: Date; hasta: Date; dias: number; observaciones: string | null }, e?: { legajo: number; apellido: string; nombre: string }) {
    return { id: l.id, empleadoId: l.empleadoId, ...(e ? { legajo: e.legajo, nombre: `${e.apellido}, ${e.nombre}` } : {}), tipo: l.tipo, desde: dia(l.desde), hasta: dia(l.hasta), dias: l.dias, observaciones: l.observaciones };
  }

  async listar(anio: number) {
    if (!Number.isInteger(anio)) throw new BadRequestException('Año inválido');
    const db = this.tenant.db;
    const ls = await db.licenciaEmpleado.findMany({ where: { desde: { lte: new Date(Date.UTC(anio, 11, 31)) }, hasta: { gte: new Date(Date.UTC(anio, 0, 1)) } }, orderBy: [{ desde: 'asc' }, { createdAt: 'asc' }] });
    const empleados = new Map((await db.empleado.findMany({ where: { id: { in: [...new Set(ls.map((l) => l.empleadoId))] } } })).map((e) => [e.id, e]));
    return ls.map((l) => this.salida(l, empleados.get(l.empleadoId)));
  }

  async delEmpleado(empleadoId: string) {
    const db = this.tenant.db;
    const e = await db.empleado.findUnique({ where: { id: empleadoId } });
    if (!e) throw new NotFoundException('Empleado inexistente');
    return (await db.licenciaEmpleado.findMany({ where: { empleadoId }, orderBy: { desde: 'asc' } })).map((l) => this.salida(l, e));
  }

  /** Liquidaciones que una licencia sin goce en [desde, hasta] afecta: mensuales y finales del empleado de esos meses y SAC de sus semestres. */
  private async afectadas(tx: TxEmpresa, empleadoId: string, desde: Date, hasta: Date) {
    const meses = mesesEntre(desde, hasta);
    const sacs = [...new Map(meses.map((x) => [`${x.anio}-${x.mes <= 6 ? 6 : 12}`, { anio: x.anio, mes: x.mes <= 6 ? 6 : 12 }])).values()];
    const ls = await tx.liquidacion.findMany({
      where: { OR: [...meses.map((x) => ({ anio: x.anio, mes: x.mes, OR: [{ tipo: 'MENSUAL' as const }, { tipo: 'FINAL' as const, egreso: { empleadoId } }] })),
        // Primera quincena (E98): solo si la licencia toca los días 1 a 15 y el empleado está en ella
        ...meses.filter((x) => desde <= new Date(Date.UTC(x.anio, x.mes - 1, 15))).map((x) => ({ anio: x.anio, mes: x.mes, tipo: 'QUINCENA' as const, recibos: { some: { empleadoId } } })), ...sacs.map((x) => ({ tipo: 'SAC' as const, anio: x.anio, mes: x.mes }))] },
      orderBy: [{ anio: 'asc' }, { mes: 'asc' }], select: { id: true, tipo: true, anio: true, mes: true, estado: true },
    });
    // Bloquea las liquidaciones: un cierre en curso termina antes de validar (mismo criterio que vacaciones, E22 §2.4)
    if (ls.length) await tx.$queryRawUnsafe(`SELECT id FROM "Liquidacion" WHERE id = ANY($1::uuid[]) AND "empresaId" = $2::uuid ORDER BY id FOR UPDATE`, ls.map((x) => x.id).sort(), this.tenant.empresaId);
    const estados = new Map((await tx.liquidacion.findMany({ where: { id: { in: ls.map((x) => x.id) } }, select: { id: true, estado: true } })).map((x) => [x.id, x.estado]));
    return ls.map((x) => ({ ...x, estado: estados.get(x.id) ?? x.estado }));
  }

  private async sinGoceAbierto(tx: TxEmpresa, empleadoId: string, desde: Date, hasta: Date) {
    const ls = await this.afectadas(tx, empleadoId, desde, hasta);
    const cerrada = ls.find((x) => x.estado === 'CERRADA');
    if (cerrada) throw new BadRequestException(`La liquidación ${cerrada.tipo === 'MENSUAL' ? 'mensual' : cerrada.tipo === 'SAC' ? 'del SAC' : cerrada.tipo === 'QUINCENA' ? 'de la primera quincena' : 'final'} de ${mmaaaa(cerrada.anio, cerrada.mes)} ya está cerrada: reábrala para cargar o cambiar la licencia sin goce`);
    return ls;
  }

  private async validar(tx: TxEmpresa, d: DatosLicencia, id?: string) {
    const e = await tx.empleado.findUnique({ where: { id: d.empleadoId } });
    if (!e) throw new BadRequestException('Empleado inexistente');
    const desde = aFecha(d.desde), hasta = aFecha(d.hasta);
    if ([desde, hasta].some((x, i) => Number.isNaN(x.getTime()) || dia(x) !== [d.desde, d.hasta][i])) throw new BadRequestException('Fecha inválida');
    if (hasta < desde) throw new BadRequestException('La fecha hasta es anterior a la fecha desde');
    if (desde < e.fechaIngreso) throw new BadRequestException('La licencia empieza antes del ingreso del empleado');
    if (e.fechaEgreso && hasta > e.fechaEgreso) throw new BadRequestException(`La licencia termina después del egreso del empleado (${ddmmaaaa(e.fechaEgreso)})`);
    const otra = await tx.licenciaEmpleado.findFirst({ where: { empleadoId: e.id, id: id ? { not: id } : undefined, desde: { lte: hasta }, hasta: { gte: desde } } });
    if (otra) throw new BadRequestException(`La licencia se superpone con otra del empleado (${ddmmaaaa(otra.desde)} al ${ddmmaaaa(otra.hasta)})`);
    const vac = await tx.vacacionPeriodo.findFirst({ where: { empleadoId: e.id, desde: { lte: hasta }, hasta: { gte: desde } } });
    if (vac) throw new BadRequestException(`La licencia se superpone con vacaciones del empleado (${ddmmaaaa(vac.desde)} al ${ddmmaaaa(vac.hasta)})`);
    const dias = diasEntre(desde, hasta);
    const avisos: string[] = [];
    const legal = LEGALES[d.tipo];
    if (legal && dias > legal[0]) avisos.push(`Supera los ${legal[0]} días de la licencia por ${legal[1]} (art. 158 LCT)`);
    if (d.tipo === 'EXAMEN') {
      const anio = desde.getUTCFullYear();
      const previos = (await tx.licenciaEmpleado.aggregate({ where: { empleadoId: e.id, tipo: 'EXAMEN', id: id ? { not: id } : undefined, desde: { gte: new Date(Date.UTC(anio, 0, 1)), lte: new Date(Date.UTC(anio, 11, 31)) } }, _sum: { dias: true } }))._sum.dias ?? 0;
      if (previos + dias > EXAMEN_ANUAL) avisos.push(`Supera los ${EXAMEN_ANUAL} días de licencia por examen del año (lleva ${previos + dias})`);
    }
    return { desde, hasta, dias, avisos };
  }

  private async bloquearEmpleado(tx: TxEmpresa, empleadoId: string) {
    await tx.$queryRawUnsafe(`SELECT id FROM "Empleado" WHERE id = $1::uuid AND "empresaId" = $2::uuid FOR UPDATE`, empleadoId, this.tenant.empresaId);
  }

  private async recalcular(tx: TxEmpresa, ls: { id: string; estado: string }[]) {
    for (const l of ls) if (l.estado === 'BORRADOR') await this.liquidaciones.recalcularEn(tx, l.id);
  }

  /** Valida una licencia sin crearla (solicitudes, E96). El empleado debe estar bloqueado. */
  async validarEn(tx: TxEmpresa, d: DatosLicencia) {
    const v = await this.validar(tx, d);
    if (d.tipo === 'SIN_GOCE') await this.sinGoceAbierto(tx, d.empleadoId, v.desde, v.hasta);
    return v.avisos;
  }

  /** Crea la licencia dentro de una transacción en curso (carga directa y aprobación de solicitudes, E96). */
  async crearEn(tx: TxEmpresa, d: DatosLicencia) {
    await this.bloquearEmpleado(tx, d.empleadoId);
    const v = await this.validar(tx, d);
    const afectadas = d.tipo === 'SIN_GOCE' ? await this.sinGoceAbierto(tx, d.empleadoId, v.desde, v.hasta) : [];
    const l = await tx.licenciaEmpleado.create({ data: {
      empresaId: this.tenant.empresaId, empleadoId: d.empleadoId, tipo: d.tipo, desde: v.desde, hasta: v.hasta, dias: v.dias,
      observaciones: d.observaciones?.trim() || null, creadoPor: this.cls.get<ContextoRequest>(CLAVE_CONTEXTO)?.usuarioId ?? null,
    } });
    await this.recalcular(tx, afectadas);
    return { id: l.id, avisos: v.avisos };
  }

  crear(d: DatosLicencia) {
    return this.tenant.transaccion((tx) => this.crearEn(tx, d), TIEMPO_SUELDOS);
  }

  private async existente(tx: TxEmpresa, id: string) {
    const l = await tx.licenciaEmpleado.findUnique({ where: { id } });
    if (!l) throw new NotFoundException('Licencia inexistente');
    return l;
  }

  modificar(id: string, d: DatosLicencia) {
    return this.tenant.transaccion(async (tx) => {
      await this.bloquearEmpleado(tx, d.empleadoId);
      const actual = await this.existente(tx, id);
      if (actual.empleadoId !== d.empleadoId) throw new BadRequestException('La licencia es de otro empleado');
      const v = await this.validar(tx, d, id);
      const antes = actual.tipo === 'SIN_GOCE' ? await this.sinGoceAbierto(tx, actual.empleadoId, actual.desde, actual.hasta) : [];
      const despues = d.tipo === 'SIN_GOCE' ? await this.sinGoceAbierto(tx, d.empleadoId, v.desde, v.hasta) : [];
      await tx.licenciaEmpleado.update({ where: { id }, data: { tipo: d.tipo, desde: v.desde, hasta: v.hasta, dias: v.dias, observaciones: d.observaciones?.trim() || null } });
      await this.recalcular(tx, [...new Map([...antes, ...despues].map((x) => [x.id, x])).values()]);
      return { id, avisos: v.avisos };
    }, TIEMPO_SUELDOS);
  }

  eliminar(id: string) {
    return this.tenant.transaccion(async (tx) => {
      const actual = await this.existente(tx, id);
      await this.bloquearEmpleado(tx, actual.empleadoId);
      const afectadas = actual.tipo === 'SIN_GOCE' ? await this.sinGoceAbierto(tx, actual.empleadoId, actual.desde, actual.hasta) : [];
      await tx.licenciaEmpleado.delete({ where: { id } });
      await this.recalcular(tx, afectadas);
      return { ok: true };
    }, TIEMPO_SUELDOS);
  }
}
