import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { conUnicidad } from '../comun/errores';
import { paginacion } from '../comun/paginado';
import { PlanCuentasService } from '../contabilidad/plan-cuentas/plan-cuentas.service';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { bloquear } from '../compras/comun';
import { formatoEscalas, guardarEscalas, type DatosEscalas } from '../ventas/precios/escalas';
import { verificarRubro } from './rubros.service';

export interface DatosArticulo {
  codigo: string;
  descripcion: string;
  unidad?: string;
  alicuotaIva: number;
  cuentaCompraId?: string | null;
  cuentaVentaId?: string | null;
  esServicio?: boolean;
  activo?: boolean;
  controlaStock?: boolean;
  controlLote?: 'NINGUNO' | 'LOTE' | 'SERIE';
  exigeVencimiento?: boolean;
  rubroId?: string | null;
  codigoNomencladorArba?: string | null;
  unidadMedidaArba?: string | null;
  /** E107/E138: comisión propia del artículo (vacío = la del rubro o la del vendedor). */
  comisionPct?: number | null;
}

const DUPLICADO = 'Ya existe un artículo con ese código';

const CONTROL_SIN_STOCK = 'El control de lote o serie requiere que el artículo controle stock';

@Injectable()
export class ArticulosService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly auditoria: AuditoriaService,
    private readonly plan: PlanCuentasService,
  ) {}

  async listar(f: { q?: string; activo?: string; pagina?: string; porPagina?: string; rubroId?: string; ids?: string[]; controlaStock?: string }) {
    const q = f.q?.trim();
    const where: Prisma.ArticuloWhereInput = f.ids
      ? { id: { in: f.ids } }
      : {
          activo: f.activo ? f.activo === 'true' : undefined,
          rubroId: f.rubroId || undefined,
          controlaStock: f.controlaStock === 'true' ? true : undefined,
          OR: q
            ? [{ codigo: { contains: q, mode: 'insensitive' } }, { descripcion: { contains: q, mode: 'insensitive' } }]
            : undefined,
        };
    const pag = paginacion(f);
    let [items, total] = await Promise.all([
      this.tenant.db.articulo.findMany({ where, orderBy: { codigo: 'asc' }, ...(f.ids ? {} : pag) }),
      this.tenant.db.articulo.count({ where }),
    ]);
    // E66: en la primera página, la coincidencia exacta de código va primero
    if (q && !f.ids && !pag.skip) {
      const exacto = await this.tenant.db.articulo.findFirst({ where: { AND: [where, { codigo: { equals: q, mode: 'insensitive' } }] } });
      if (exacto) items = [exacto, ...items.filter((i) => i.id !== exacto.id)].slice(0, pag.take);
    }
    const rubros = new Map((await this.tenant.db.rubroArticulo.findMany({ where: { id: { in: items.map((i) => i.rubroId).filter((x): x is string => !!x) } } })).map((r) => [r.id, r]));
    return { items: items.map((i) => ({ ...i, rubro: i.rubroId ? (rubros.get(i.rubroId)?.nombre ?? null) : null, rubroActivo: i.rubroId ? (rubros.get(i.rubroId)?.activo ?? false) : null })), total };
  }

  obtener(id: string) {
    return this.tenant.db.articulo.findUniqueOrThrow({ where: { id } });
  }

  private async verificarCuentas(tx: TxEmpresa, d: Partial<DatosArticulo>) {
    if (d.cuentaCompraId) await this.plan.verificarImputable(tx, d.cuentaCompraId, 'cuentaCompraId');
    if (d.cuentaVentaId) await this.plan.verificarImputable(tx, d.cuentaVentaId, 'cuentaVentaId');
  }

  crear(d: DatosArticulo) {
    return conUnicidad(DUPLICADO, () =>
      this.tenant.transaccion(async (tx) => {
        await this.verificarCuentas(tx, d);
        await verificarRubro(tx, d.rubroId);
        if (d.esServicio && d.controlaStock) throw new BadRequestException('Un servicio no controla stock');
        if (d.controlLote && d.controlLote !== 'NINGUNO' && !d.controlaStock) throw new BadRequestException(CONTROL_SIN_STOCK);
        const a = await tx.articulo.create({ data: { ...d, empresaId: this.tenant.empresaId } });
        await this.auditoria.registrar(tx, { entidad: 'Articulo', entidadId: a.id, accion: 'CREAR', datos: d });
        return a;
      }),
    );
  }

  modificar(id: string, d: Partial<DatosArticulo>) {
    return conUnicidad(DUPLICADO, () =>
      this.tenant.transaccion(async (tx) => {
        await this.verificarCuentas(tx, d);
        await bloquear(tx, 'Articulo', this.tenant.empresaId, [id]);
        const actual = await tx.articulo.findUniqueOrThrow({ where: { id } });
        await verificarRubro(tx, d.rubroId, actual.rubroId);
        const controla = d.controlaStock ?? actual.controlaStock;
        if ((d.esServicio ?? actual.esServicio) && controla) throw new BadRequestException('Un servicio no controla stock');
        if (actual.controlaStock && !controla && (await tx.movimientoStock.count({ where: { articuloId: id } })))
          throw new BadRequestException('El artículo tiene movimientos de stock');
        // E61: el control de lote o serie requiere stock y solo cambia sin existencias
        const control = d.controlLote ?? actual.controlLote;
        if (control !== 'NINGUNO' && !controla) throw new BadRequestException(CONTROL_SIN_STOCK);
        if (control !== actual.controlLote && (await tx.saldoStock.count({ where: { articuloId: id, cantidad: { not: 0 } } })))
          throw new BadRequestException('No se puede cambiar el control de lote o serie con stock');
        const a = await tx.articulo.update({ where: { id }, data: d });
        await this.auditoria.registrar(tx, { entidad: 'Articulo', entidadId: id, accion: 'MODIFICAR', datos: d });
        return a;
      }),
    );
  }

  /** E56: escalas de descuento propias del artículo. */
  async escalas(id: string) {
    await this.tenant.db.articulo.findUniqueOrThrow({ where: { id } });
    return formatoEscalas(await this.tenant.db.escalaDescuento.findMany({ where: { articuloId: id } }));
  }

  guardarEscalas(id: string, d: DatosEscalas) {
    return this.tenant.transaccion(async (tx) => {
      await tx.articulo.findUniqueOrThrow({ where: { id } });
      const r = await guardarEscalas(tx, this.tenant.empresaId, { articuloId: id }, d);
      await this.auditoria.registrar(tx, { entidad: 'Articulo', entidadId: id, accion: 'MODIFICAR', datos: { escalas: d.escalas } });
      return r;
    });
  }
}
