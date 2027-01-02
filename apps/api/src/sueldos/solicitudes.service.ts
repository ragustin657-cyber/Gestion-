import { TIEMPO_SUELDOS } from './tiempo';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ClaseSolicitud, EstadoSolicitud, SolicitudAusencia, TipoLicencia } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { CLAVE_CONTEXTO, ContextoRequest } from '../contexto/contexto';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { LicenciasService } from './licencias.service';
import { VacacionesService } from './vacaciones.service';

const DIA = 86400000;
const aFecha = (s: string) => new Date(`${s}T00:00:00Z`);
const dia = (f: Date) => f.toISOString().slice(0, 10);
const ddmmaaaa = (f: Date) => dia(f).split('-').reverse().join('/');
const ESTADOS: EstadoSolicitud[] = ['PENDIENTE', 'APROBADA', 'RECHAZADA', 'CANCELADA'];

export interface DatosSolicitud { empleadoId: string; clase: ClaseSolicitud; tipoLicencia?: TipoLicencia | null; anio?: number | null; desde: string; hasta: string; observaciones?: string | null }

/** Solicitudes de vacaciones y licencias con aprobación (spec E96). */
@Injectable()
export class SolicitudesService {
  constructor(private readonly tenant: TenantPrisma, private readonly vacaciones: VacacionesService, private readonly licencias: LicenciasService, private readonly cls: ClsService) {}

  private get usuarioId() { return this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId; }

  private async salida(ss: SolicitudAusencia[]) {
    const db = this.tenant.db;
    const empleados = new Map((await db.empleado.findMany({ where: { id: { in: [...new Set(ss.map((s) => s.empleadoId))] } } })).map((e) => [e.id, e]));
    const ids = [...new Set(ss.flatMap((s) => [s.solicitadoPor, s.resueltoPor]).filter((x): x is string => !!x))];
    const usuarios = new Map((await db.usuario.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } })).map((u) => [u.id, u.nombre]));
    const yo = this.usuarioId;
    return ss.map((s) => {
      const e = empleados.get(s.empleadoId);
      return {
        id: s.id, empleadoId: s.empleadoId, legajo: e?.legajo ?? null, nombre: e ? `${e.apellido}, ${e.nombre}` : null, clase: s.clase, tipoLicencia: s.tipoLicencia, anio: s.anio,
        desde: dia(s.desde), hasta: dia(s.hasta), dias: s.dias, observaciones: s.observaciones, estado: s.estado,
        solicitadoPor: s.solicitadoPor, solicitadoPorNombre: s.solicitadoPor ? usuarios.get(s.solicitadoPor) ?? null : null, solicitadoEn: s.solicitadoEn, propia: !!yo && s.solicitadoPor === yo,
        resueltoPorNombre: s.resueltoPor ? usuarios.get(s.resueltoPor) ?? null : null, resueltoEn: s.resueltoEn, motivoRechazo: s.motivoRechazo, vacacionPeriodoId: s.vacacionPeriodoId, licenciaId: s.licenciaId,
      };
    });
  }

  async listar(estado?: string) {
    if (estado && !ESTADOS.includes(estado as EstadoSolicitud)) throw new BadRequestException('Estado inválido');
    const ss = await this.tenant.db.solicitudAusencia.findMany({ where: estado ? { estado: estado as EstadoSolicitud } : {}, orderBy: [{ desde: 'asc' }, { solicitadoEn: 'asc' }] });
    return this.salida(ss);
  }

  /** Empleados activos para elegir al pedir (quien solo puede solicitar no ve el maestro de empleados). */
  async empleados() {
    return this.tenant.db.empleado.findMany({ where: { activo: true }, orderBy: { legajo: 'asc' }, select: { id: true, legajo: true, apellido: true, nombre: true } });
  }

  async mias() {
    const ss = await this.tenant.db.solicitudAusencia.findMany({ where: { solicitadoPor: this.usuarioId }, orderBy: [{ desde: 'asc' }, { solicitadoEn: 'asc' }] });
    return this.salida(ss);
  }

  private async validarCarga(tx: TxEmpresa, s: Pick<DatosSolicitud, 'empleadoId' | 'clase' | 'tipoLicencia' | 'anio' | 'desde' | 'hasta' | 'observaciones'>) {
    if (s.clase === 'VACACIONES') {
      if (!s.anio) throw new BadRequestException('Indique el año de las vacaciones');
      return this.vacaciones.validarEn(tx, { empleadoId: s.empleadoId, anio: s.anio, desde: s.desde, hasta: s.hasta, observaciones: s.observaciones });
    }
    if (!s.tipoLicencia) throw new BadRequestException('Indique el tipo de licencia');
    return this.licencias.validarEn(tx, { empleadoId: s.empleadoId, tipo: s.tipoLicencia, desde: s.desde, hasta: s.hasta, observaciones: s.observaciones });
  }

  pedir(d: DatosSolicitud) {
    return this.tenant.transaccion(async (tx) => {
      await tx.$queryRawUnsafe(`SELECT id FROM "Empleado" WHERE id = $1::uuid AND "empresaId" = $2::uuid FOR UPDATE`, d.empleadoId, this.tenant.empresaId);
      const avisos = await this.validarCarga(tx, d);
      const desde = aFecha(d.desde), hasta = aFecha(d.hasta);
      const otra = await tx.solicitudAusencia.findFirst({ where: { empleadoId: d.empleadoId, estado: 'PENDIENTE', desde: { lte: hasta }, hasta: { gte: desde } }, orderBy: { desde: 'asc' } });
      if (otra) throw new BadRequestException(`La solicitud se superpone con otra pendiente del empleado (${ddmmaaaa(otra.desde)} al ${ddmmaaaa(otra.hasta)})`);
      const s = await tx.solicitudAusencia.create({ data: {
        empresaId: this.tenant.empresaId, empleadoId: d.empleadoId, clase: d.clase, tipoLicencia: d.clase === 'LICENCIA' ? d.tipoLicencia : null, anio: d.clase === 'VACACIONES' ? d.anio : null,
        desde, hasta, dias: Math.round((hasta.getTime() - desde.getTime()) / DIA) + 1, observaciones: d.observaciones?.trim() || null, solicitadoPor: this.usuarioId,
      } });
      return { id: s.id, avisos };
    });
  }

  /** Bloquea la solicitud y verifica que siga pendiente. */
  private async pendiente(tx: TxEmpresa, id: string) {
    await tx.$queryRawUnsafe(`SELECT id FROM "SolicitudAusencia" WHERE id = $1::uuid AND "empresaId" = $2::uuid FOR UPDATE`, id, this.tenant.empresaId);
    const s = await tx.solicitudAusencia.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Solicitud inexistente');
    if (s.estado !== 'PENDIENTE') throw new BadRequestException('La solicitud ya está resuelta');
    return s;
  }

  aprobar(id: string) {
    return this.tenant.transaccion(async (tx) => {
      const s = await this.pendiente(tx, id);
      if (s.solicitadoPor === this.usuarioId) throw new BadRequestException('No puede aprobar una solicitud propia');
      const base = { empleadoId: s.empleadoId, desde: dia(s.desde), hasta: dia(s.hasta), observaciones: s.observaciones };
      const r = s.clase === 'VACACIONES'
        ? await this.vacaciones.crearEn(tx, { ...base, anio: s.anio! })
        : await this.licencias.crearEn(tx, { ...base, tipo: s.tipoLicencia! });
      await tx.solicitudAusencia.update({ where: { id }, data: {
        estado: 'APROBADA', resueltoPor: this.usuarioId, resueltoEn: new Date(), ...(s.clase === 'VACACIONES' ? { vacacionPeriodoId: r.id } : { licenciaId: r.id }),
      } });
      return { id, avisos: r.avisos };
    }, TIEMPO_SUELDOS);
  }

  rechazar(id: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      const s = await this.pendiente(tx, id);
      if (s.solicitadoPor === this.usuarioId) throw new BadRequestException('No puede rechazar una solicitud propia');
      if (!motivo?.trim()) throw new BadRequestException('Indique el motivo del rechazo');
      await tx.solicitudAusencia.update({ where: { id }, data: { estado: 'RECHAZADA', resueltoPor: this.usuarioId, resueltoEn: new Date(), motivoRechazo: motivo.trim() } });
      return { ok: true };
    });
  }

  cancelar(id: string) {
    return this.tenant.transaccion(async (tx) => {
      const s = await this.pendiente(tx, id);
      if (s.solicitadoPor !== this.usuarioId) throw new BadRequestException('Solo quien la pidió puede cancelarla');
      await tx.solicitudAusencia.update({ where: { id }, data: { estado: 'CANCELADA', resueltoPor: this.usuarioId, resueltoEn: new Date() } });
      return { ok: true };
    });
  }
}
