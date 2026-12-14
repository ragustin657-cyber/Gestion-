import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';

const dia = (f: Date) => f.toISOString().slice(0, 10);

/** Feriados de la empresa entre dos fechas, como 'AAAA-MM-DD' (E94). */
export async function feriadosEntre(tx: TxEmpresa, desde: Date, hasta: Date): Promise<Set<string>> {
  return new Set((await tx.feriado.findMany({ where: { fecha: { gte: desde, lte: hasta } }, select: { fecha: true } })).map((f) => dia(f.fecha)));
}

/** Calendario de feriados de la empresa (E94). */
@Injectable()
export class FeriadosService {
  constructor(private readonly tenant: TenantPrisma) {}

  async listar(anio: number) {
    if (!Number.isInteger(anio)) throw new BadRequestException('Año inválido');
    const fs = await this.tenant.db.feriado.findMany({ where: { fecha: { gte: new Date(Date.UTC(anio, 0, 1)), lte: new Date(Date.UTC(anio, 11, 31)) } }, orderBy: { fecha: 'asc' } });
    return fs.map((f) => ({ id: f.id, fecha: dia(f.fecha), descripcion: f.descripcion }));
  }

  async crear(d: { fecha: string; descripcion: string }) {
    const descripcion = d.descripcion.trim();
    if (!descripcion) throw new BadRequestException('Indique la descripción');
    const fecha = new Date(`${d.fecha}T00:00:00Z`);
    if (Number.isNaN(fecha.getTime()) || dia(fecha) !== d.fecha) throw new BadRequestException('Fecha inválida');
    if (await this.tenant.db.feriado.findFirst({ where: { fecha } })) throw new BadRequestException(`Ya hay un feriado cargado el ${d.fecha.split('-').reverse().join('/')}`);
    const f = await this.tenant.db.feriado.create({ data: { empresaId: this.tenant.empresaId, fecha, descripcion } });
    return { id: f.id, fecha: d.fecha, descripcion };
  }

  async eliminar(id: string) {
    if (!(await this.tenant.db.feriado.findFirst({ where: { id } }))) throw new NotFoundException('Feriado inexistente');
    await this.tenant.db.feriado.delete({ where: { id } });
    return { ok: true };
  }
}
