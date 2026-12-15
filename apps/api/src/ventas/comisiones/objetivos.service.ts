import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { ComisionesCalculoService, finDeMes } from './calculo.service';
import { DatosObjetivo } from './dto';

const D = Prisma.Decimal;
const mm = (anio: number, mes: number) => `${String(mes).padStart(2, '0')}/${anio}`;

/** Objetivos de venta mensuales por vendedor (E109). */
@Injectable()
export class ObjetivosVendedorService {
  constructor(private readonly tenant: TenantPrisma, private readonly calculo: ComisionesCalculoService) {}

  async listar(anio: number, mes: number) {
    finDeMes(anio, mes);
    const os = await this.tenant.db.objetivoVendedor.findMany({ where: { anio, mes } });
    const vendedores = new Map((await this.tenant.db.vendedor.findMany({ where: { id: { in: os.map((o) => o.vendedorId) } } })).map((v) => [v.id, v.nombre]));
    const ventas = await this.calculo.ventasDelMes(this.tenant.db, anio, mes);
    return os.map((o) => {
      const v = ventas.get(o.vendedorId) ?? new D(0);
      return { id: o.id, vendedorId: o.vendedorId, vendedor: vendedores.get(o.vendedorId) ?? '', anio, mes, monto: o.monto.toFixed(2), premio: o.premio.toFixed(2), ventas: v.toFixed(2), alcanzado: v.gte(o.monto) };
    }).sort((a, b) => a.vendedor.localeCompare(b.vendedor));
  }

  /** Un objetivo de un mes con comisiones confirmadas ya se pagó (o no): no se cambia. */
  private async abierto(tx: TxEmpresa, anio: number, mes: number) {
    if (await tx.liquidacionComisiones.findFirst({ where: { anio, mes, estado: 'CONFIRMADA' } }))
      throw new BadRequestException(`Las comisiones de ${mm(anio, mes)} ya están liquidadas: el objetivo no se puede cambiar`);
  }

  guardar(d: DatosObjetivo) {
    return this.tenant.transaccion(async (tx) => {
      if (!(await tx.vendedor.findUnique({ where: { id: d.vendedorId } }))) throw new BadRequestException('Vendedor inexistente');
      await this.abierto(tx, d.anio, d.mes);
      const datos = { monto: d.monto, premio: d.premio };
      const o = await tx.objetivoVendedor.upsert({
        where: { empresaId_vendedorId_anio_mes: { empresaId: this.tenant.empresaId, vendedorId: d.vendedorId, anio: d.anio, mes: d.mes } },
        create: { empresaId: this.tenant.empresaId, vendedorId: d.vendedorId, anio: d.anio, mes: d.mes, ...datos }, update: datos,
      });
      return { id: o.id, monto: o.monto.toFixed(2), premio: o.premio.toFixed(2) };
    });
  }

  borrar(id: string) {
    return this.tenant.transaccion(async (tx) => {
      const o = await tx.objetivoVendedor.findUnique({ where: { id } });
      if (!o) throw new NotFoundException('Objetivo inexistente');
      await this.abierto(tx, o.anio, o.mes);
      await tx.objetivoVendedor.delete({ where: { id } });
      return { ok: true };
    });
  }
}
