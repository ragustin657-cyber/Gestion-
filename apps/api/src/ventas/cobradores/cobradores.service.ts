import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';

export interface DatosCobrador { nombre: string; activo?: boolean }

/** Maestro de cobradores (E112). */
@Injectable()
export class CobradoresService {
  constructor(private readonly tenant: TenantPrisma) {}

  listar() {
    return this.tenant.db.cobrador.findMany({ orderBy: { nombre: 'asc' } });
  }

  crear(d: DatosCobrador) {
    return this.guardado(d.nombre, () => this.tenant.db.cobrador.create({ data: { empresaId: this.tenant.empresaId, nombre: d.nombre, activo: d.activo ?? true } }));
  }

  async modificar(id: string, d: DatosCobrador) {
    if (!(await this.tenant.db.cobrador.findUnique({ where: { id } }))) throw new NotFoundException('Cobrador inexistente');
    return this.guardado(d.nombre, () => this.tenant.db.cobrador.update({ where: { id }, data: { nombre: d.nombre, activo: d.activo ?? true } }));
  }

  private async guardado<T>(nombre: string, f: () => Promise<T>) {
    try {
      return await f();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new BadRequestException(`Ya existe el cobrador ${nombre}`);
      throw e;
    }
  }
}
