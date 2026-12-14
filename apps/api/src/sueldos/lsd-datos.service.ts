import { normalizarCuit, validarCuit } from '@gestion/shared';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AsignacionEventual } from '@prisma/client';
import { TenantPrisma } from '../prisma/tenant-prisma.service';

export interface DatosAsignacion { cuitUsuaria: string; categoria: string; puesto: string; desde: string; hasta?: string | null }

const fecha = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Caracteres que se pueden escribir en el archivo del Libro (codificado en latin1). */
const esLatin1 = (s: string) => [...s].every((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) <= 255);

/** Datos propios del Libro de Sueldos: asignaciones eventuales (registro 05) y observaciones (registro 06) (spec E99). */
@Injectable()
export class LsdDatosService {
  constructor(private readonly tenant: TenantPrisma) {}

  private salida(a: AsignacionEventual) {
    return { id: a.id, empleadoId: a.empleadoId, cuitUsuaria: a.cuitUsuaria, categoria: a.categoria, puesto: a.puesto, desde: iso(a.desde), hasta: a.hasta ? iso(a.hasta) : null };
  }

  async eventuales(empleadoId: string) {
    const xs = await this.tenant.db.asignacionEventual.findMany({ where: { empleadoId }, orderBy: { desde: 'asc' } });
    return xs.map((a) => this.salida(a));
  }

  crearEventual(empleadoId: string, d: DatosAsignacion) {
    const cuit = normalizarCuit(d.cuitUsuaria);
    if (!validarCuit(cuit)) throw new BadRequestException('CUIT de la empresa usuaria inválido');
    if (!esLatin1(d.categoria) || !esLatin1(d.puesto)) throw new BadRequestException('La categoría o el puesto tienen caracteres que el Libro no admite');
    const desde = fecha(d.desde), hasta = d.hasta ? fecha(d.hasta) : null;
    if (hasta && hasta < desde) throw new BadRequestException('La fecha hasta no puede ser anterior a la desde');
    return this.tenant.transaccion(async (tx) => {
      // Bloquea al empleado para que dos altas simultáneas no se superpongan
      const [e] = await tx.$queryRawUnsafe<{ fechaIngreso: Date }[]>(`SELECT "fechaIngreso" FROM "Empleado" WHERE id = $1::uuid AND "empresaId" = $2::uuid FOR UPDATE`, empleadoId, this.tenant.empresaId);
      if (!e) throw new NotFoundException('Empleado inexistente');
      if (desde < e.fechaIngreso) throw new BadRequestException('La asignación no puede empezar antes del ingreso del empleado');
      const otras = await tx.asignacionEventual.findMany({ where: { empleadoId } });
      const fin = (x: Date | null) => x ?? new Date(8640000000000000);
      if (otras.some((o) => o.desde <= fin(hasta) && desde <= fin(o.hasta))) throw new BadRequestException('El empleado ya tiene una asignación eventual en ese período');
      const a = await tx.asignacionEventual.create({ data: { empresaId: this.tenant.empresaId, empleadoId, cuitUsuaria: cuit, categoria: d.categoria.trim(), puesto: d.puesto.trim(), desde, hasta } });
      return this.salida(a);
    });
  }

  async eliminarEventual(id: string) {
    const r = await this.tenant.db.asignacionEventual.deleteMany({ where: { id } });
    if (!r.count) throw new NotFoundException('Asignación inexistente');
    return { ok: true };
  }

  async observaciones(liquidacionId: string) {
    const xs = await this.tenant.db.observacionLsd.findMany({ where: { liquidacionId }, orderBy: { empleadoId: 'asc' } });
    return xs.map((o) => ({ empleadoId: o.empleadoId, texto: o.texto }));
  }

  /** Guarda la observación del empleado en la liquidación; vacía la borra. Solo cambia el Libro: se permite también cerrada. */
  async observar(liquidacionId: string, empleadoId: string, texto: string) {
    const t = texto.trim();
    if (!esLatin1(t)) throw new BadRequestException('La observación tiene caracteres que el Libro no admite');
    return this.tenant.transaccion(async (tx) => {
      const l = await tx.liquidacion.findUnique({ where: { id: liquidacionId } });
      if (!l) throw new NotFoundException('Liquidación inexistente');
      if (l.tipo === 'QUINCENA') throw new BadRequestException('La primera quincena no va al Libro');
      if (!(await tx.reciboSueldo.count({ where: { liquidacionId, empleadoId } }))) throw new BadRequestException('El empleado no está en la liquidación');
      if (!t) await tx.observacionLsd.deleteMany({ where: { liquidacionId, empleadoId } });
      else await tx.observacionLsd.upsert({ where: { liquidacionId_empleadoId: { liquidacionId, empleadoId } }, create: { empresaId: this.tenant.empresaId, liquidacionId, empleadoId, texto: t }, update: { texto: t } });
      return { empleadoId, texto: t };
    });
  }
}
