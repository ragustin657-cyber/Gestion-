import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, TipoOrdenAprobacion } from '@prisma/client';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { DatosTramos, NivelConfig, TramoConfig } from './tipos';

/** E68: tramos de aprobación por monto de las órdenes de compra y de pago. */
@Injectable()
export class AprobacionesService {
  constructor(private readonly tenant: TenantPrisma, private readonly auditoria: AuditoriaService) {}

  get db(): TxEmpresa {
    return this.tenant.db;
  }

  /** Tramos del tipo, ordenados por monto desde. */
  async tramos(tx: TxEmpresa, tipo: TipoOrdenAprobacion): Promise<TramoConfig[]> {
    const t = await tx.tramoAprobacion.findMany({ where: { tipo }, orderBy: { desde: 'asc' } });
    return t.map((x) => ({ desde: x.desde.toString(), niveles: x.niveles as NivelConfig[] }));
  }

  reemplazarTramos(tipo: TipoOrdenAprobacion, d: DatosTramos) {
    return this.tenant.transaccion(async (tx) => {
      const desdes = d.tramos.map((t) => new Prisma.Decimal(t.desde).toFixed(2));
      if (new Set(desdes).size !== desdes.length) throw new BadRequestException('Hay dos tramos con el mismo monto desde');
      const rolIds = [...new Set(d.tramos.flatMap((t) => t.niveles.flatMap((n) => n.rolIds)))];
      if (rolIds.length && (await tx.rol.count({ where: { id: { in: rolIds } } })) !== rolIds.length) throw new BadRequestException('Rol inválido');
      await tx.tramoAprobacion.deleteMany({ where: { tipo } });
      for (const t of d.tramos) {
        await tx.tramoAprobacion.create({
          data: { empresaId: this.tenant.empresaId, tipo, desde: t.desde, niveles: t.niveles.map((n) => ({ nombre: n.nombre, rolIds: n.rolIds })) },
        });
      }
      await this.auditoria.registrar(tx, { entidad: 'TramoAprobacion', entidadId: this.tenant.empresaId, accion: 'MODIFICAR', datos: { tipo, tramos: d.tramos } });
      return { tramos: await this.tramos(tx, tipo) };
    });
  }
}
