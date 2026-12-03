import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import type { DatosFormula } from './dto';
import { insumoEnCero, porUnidad } from './calculo';

/** E63: fórmulas de producción (spec §2). */
@Injectable()
export class FormulasService {
  constructor(private readonly tenant: TenantPrisma, private readonly auditoria: AuditoriaService) {}

  async listar() {
    const db = this.tenant.db;
    const fs = await db.formula.findMany({ include: { renglones: { orderBy: { orden: 'asc' } } } });
    const arts = new Map((await db.articulo.findMany({ where: { id: { in: fs.map((f) => f.articuloId) } } })).map((a) => [a.id, a]));
    return fs.map((f) => ({ ...f, codigo: arts.get(f.articuloId)?.codigo ?? '', descripcion: arts.get(f.articuloId)?.descripcion ?? '' }))
      .sort((a, b) => a.codigo.localeCompare(b.codigo));
  }

  async obtener(id: string, tx: TxEmpresa = this.tenant.db) {
    const f = await tx.formula.findUnique({ where: { id }, include: { renglones: { orderBy: { orden: 'asc' } } } });
    if (!f) throw new NotFoundException('Fórmula no encontrada');
    return f;
  }

  /** Fórmula de un producto (para proponer los insumos de una orden). */
  porProducto(articuloId: string, tx: TxEmpresa = this.tenant.db) {
    return tx.formula.findUnique({ where: { empresaId_articuloId: { empresaId: this.tenant.empresaId, articuloId } }, include: { renglones: { orderBy: { orden: 'asc' } } } });
  }

  private async validar(tx: TxEmpresa, d: DatosFormula, id?: string) {
    const ids = [d.articuloId, ...d.renglones.map((r) => r.articuloId)];
    const arts = new Map((await tx.articulo.findMany({ where: { id: { in: ids } } })).map((a) => [a.id, a]));
    for (const aid of ids) {
      const a = arts.get(aid);
      if (!a) throw new BadRequestException('Artículo inexistente');
      if (!a.controlaStock) throw new BadRequestException(`El artículo ${a.codigo} no controla stock`);
    }
    if (d.renglones.some((r) => r.articuloId === d.articuloId)) throw new BadRequestException('El producto no puede ser insumo de su propia fórmula');
    const vistos = new Set<string>();
    for (const r of d.renglones) {
      if (vistos.has(r.articuloId)) throw new BadRequestException(`El insumo ${arts.get(r.articuloId)!.codigo} está repetido`);
      vistos.add(r.articuloId);
    }
    // E64: insumos que darían 0 por unidad
    for (const r of d.renglones) if (porUnidad(r.cantidad, r.mermaPct, d.cantidadBase).isZero()) throw new BadRequestException(insumoEnCero(arts.get(r.articuloId)!.codigo));
    if (d.costoConversion > 0 && !d.cuentaConversionId) throw new BadRequestException('Indique la cuenta del costo de conversión');
    // E64: la cuenta se valida siempre que venga (aunque el costo sea 0)
    if (d.cuentaConversionId) {
      const c = await tx.cuentaContable.findUnique({ where: { id: d.cuentaConversionId } });
      if (!c || !c.imputable) throw new BadRequestException('La cuenta contable debe ser imputable');
    }
    const otra = await tx.formula.findFirst({ where: { articuloId: d.articuloId, id: id ? { not: id } : undefined } });
    if (otra) throw new BadRequestException('El producto ya tiene fórmula');
  }

  private renglones(d: DatosFormula) {
    return d.renglones.map((r, i) => ({ empresaId: this.tenant.empresaId, orden: i, articuloId: r.articuloId, cantidad: r.cantidad, mermaPct: r.mermaPct }));
  }

  async crear(d: DatosFormula) {
    try {
      return await this.crearEnTx(d);
    } catch (e) {
      // E64: dos altas simultáneas del mismo producto: la segunda choca con el índice único
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new BadRequestException('El producto ya tiene fórmula');
      throw e;
    }
  }

  private crearEnTx(d: DatosFormula) {
    return this.tenant.transaccion(async (tx) => {
      await this.validar(tx, d);
      const f = await tx.formula.create({
        data: {
          empresaId: this.tenant.empresaId, articuloId: d.articuloId, cantidadBase: d.cantidadBase, costoConversion: d.costoConversion,
          cuentaConversionId: d.costoConversion > 0 ? d.cuentaConversionId! : (d.cuentaConversionId ?? null), observaciones: d.observaciones ?? null,
          renglones: { create: this.renglones(d) },
        },
      });
      await this.auditoria.registrar(tx, { entidad: 'Formula', entidadId: f.id, accion: 'CREAR', datos: d });
      return this.obtener(f.id, tx);
    });
  }

  modificar(id: string, d: DatosFormula) {
    return this.tenant.transaccion(async (tx) => {
      await this.obtener(id, tx);
      await this.validar(tx, d, id);
      await tx.formulaRenglon.deleteMany({ where: { formulaId: id } });
      await tx.formula.update({
        where: { id },
        data: {
          articuloId: d.articuloId, cantidadBase: d.cantidadBase, costoConversion: d.costoConversion, cuentaConversionId: d.cuentaConversionId ?? null,
          observaciones: d.observaciones ?? null, renglones: { create: this.renglones(d) },
        },
      });
      await this.auditoria.registrar(tx, { entidad: 'Formula', entidadId: id, accion: 'MODIFICAR', datos: d });
      return this.obtener(id, tx);
    });
  }

  activar(id: string, activa: boolean) {
    return this.tenant.transaccion(async (tx) => {
      await this.obtener(id, tx);
      await tx.formula.update({ where: { id }, data: { activa } });
      await this.auditoria.registrar(tx, { entidad: 'Formula', entidadId: id, accion: 'MODIFICAR', datos: { activa } });
      return this.obtener(id, tx);
    });
  }
}
