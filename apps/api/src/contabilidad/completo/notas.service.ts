import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';

export interface DatosNota { titulo: string; texto: string }

/** Notas a los estados contables, numeradas por ejercicio. */
@Injectable()
export class NotasService {
  constructor(private readonly tenant: TenantPrisma, private readonly auditoria: AuditoriaService) {}

  private async ejercicio(tx: TxEmpresa, id: string) {
    const e = await tx.ejercicio.findUnique({ where: { id } });
    if (!e) throw new NotFoundException('Ejercicio inexistente');
    return e;
  }

  private async nota(tx: TxEmpresa, id: string) {
    const n = await tx.notaContable.findUnique({ where: { id } });
    if (!n) throw new NotFoundException('Nota no encontrada');
    return n;
  }

  /** Bloquea el ejercicio para serializar los cambios de numeración de sus notas. */
  private async bloquear(tx: TxEmpresa, ejercicioId: string) {
    await tx.$queryRaw`SELECT id FROM "Ejercicio" WHERE id = ${ejercicioId}::uuid AND "empresaId" = ${this.tenant.empresaId}::uuid FOR UPDATE`;
  }

  async listar(ejercicioId: string) {
    await this.ejercicio(this.tenant.db, ejercicioId);
    return this.tenant.db.notaContable.findMany({ where: { ejercicioId }, orderBy: { orden: 'asc' } });
  }

  crear(ejercicioId: string, d: DatosNota) {
    return this.tenant.transaccion(async (tx) => {
      await this.ejercicio(tx, ejercicioId);
      await this.bloquear(tx, ejercicioId);
      const ultima = await tx.notaContable.findFirst({ where: { ejercicioId }, orderBy: { orden: 'desc' } });
      const n = await tx.notaContable.create({ data: { empresaId: this.tenant.empresaId, ejercicioId, orden: (ultima?.orden ?? 0) + 1, titulo: d.titulo, texto: d.texto } });
      await this.auditoria.registrar(tx, { entidad: 'NotaContable', entidadId: n.id, accion: 'CREAR', datos: { titulo: d.titulo } });
      return n;
    });
  }

  modificar(id: string, d: DatosNota) {
    return this.tenant.transaccion(async (tx) => {
      await this.nota(tx, id);
      const n = await tx.notaContable.update({ where: { id }, data: { titulo: d.titulo, texto: d.texto } });
      await this.auditoria.registrar(tx, { entidad: 'NotaContable', entidadId: id, accion: 'MODIFICAR', datos: { titulo: d.titulo } });
      return n;
    });
  }

  eliminar(id: string) {
    return this.tenant.transaccion(async (tx) => {
      const n = await this.nota(tx, id);
      await this.bloquear(tx, n.ejercicioId);
      await tx.notaContable.delete({ where: { id } });
      await tx.notaContable.updateMany({ where: { ejercicioId: n.ejercicioId, orden: { gt: n.orden } }, data: { orden: { decrement: 1 } } });
      await this.auditoria.registrar(tx, { entidad: 'NotaContable', entidadId: id, accion: 'ELIMINAR', datos: { titulo: n.titulo } });
      return { ok: true };
    });
  }

  /** Intercambia la nota con la anterior o la siguiente; en los bordes no hace nada. */
  mover(id: string, direccion: 'ARRIBA' | 'ABAJO') {
    return this.tenant.transaccion(async (tx) => {
      const n = await this.nota(tx, id);
      await this.bloquear(tx, n.ejercicioId);
      const otra = await tx.notaContable.findFirst({ where: { ejercicioId: n.ejercicioId, orden: direccion === 'ARRIBA' ? n.orden - 1 : n.orden + 1 } });
      if (!otra) return n;
      await tx.notaContable.update({ where: { id: otra.id }, data: { orden: n.orden } });
      return tx.notaContable.update({ where: { id }, data: { orden: otra.orden } });
    });
  }

  /** Copia las notas del ejercicio anterior a uno sin notas. */
  copiar(ejercicioId: string) {
    return this.tenant.transaccion(async (tx) => {
      const ej = await this.ejercicio(tx, ejercicioId);
      await this.bloquear(tx, ejercicioId);
      if (await tx.notaContable.count({ where: { ejercicioId } })) throw new BadRequestException('El ejercicio ya tiene notas');
      const anterior = await tx.ejercicio.findFirst({ where: { numero: ej.numero - 1 } });
      const notas = anterior ? await tx.notaContable.findMany({ where: { ejercicioId: anterior.id }, orderBy: { orden: 'asc' } }) : [];
      if (!notas.length) throw new BadRequestException('El ejercicio anterior no tiene notas');
      await tx.notaContable.createMany({ data: notas.map((x) => ({ empresaId: this.tenant.empresaId, ejercicioId, orden: x.orden, titulo: x.titulo, texto: x.texto })) });
      await this.auditoria.registrar(tx, { entidad: 'NotaContable', entidadId: ejercicioId, accion: 'CREAR', datos: { copiadas: notas.length } });
      return tx.notaContable.findMany({ where: { ejercicioId }, orderBy: { orden: 'asc' } });
    });
  }
}
