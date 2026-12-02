import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { formatearCuit } from '@gestion/shared';
import type { EstadoOrdenProduccion } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { bloquear } from '../compras/comun';
import { CLAVE_CONTEXTO, ContextoRequest } from '../contexto/contexto';
import { D } from '../contabilidad/consultas/saldos';
import { NumeracionService } from '../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { pdfDocumento } from '../ventas/pedidos/pdf-pedido';
import type { DatosOrden } from './dto';
import { FormulasService } from './formulas.service';

export const ETIQUETA_ESTADO_ORDEN: Record<EstadoOrdenProduccion, string> = { PENDIENTE: 'pendiente', EN_CURSO: 'en curso', TERMINADA: 'terminada', CERRADA: 'cerrada', ANULADA: 'anulada' };
const fAR = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/');

/** E63: órdenes de producción (spec §3). */
@Injectable()
export class OrdenesProduccionService {
  constructor(
    protected readonly tenant: TenantPrisma,
    protected readonly auditoria: AuditoriaService,
    protected readonly numeracion: NumeracionService,
    protected readonly formulas: FormulasService,
    protected readonly cls: ClsService,
  ) {}

  async obtener(id: string, tx: TxEmpresa = this.tenant.db) {
    const o = await tx.ordenProduccion.findUnique({ where: { id }, include: { renglones: { orderBy: { orden: 'asc' } }, partes: { orderBy: { numero: 'asc' } } } });
    if (!o) throw new NotFoundException('Orden de producción no encontrada');
    const arts = new Map((await tx.articulo.findMany({ where: { id: { in: [o.articuloId, ...o.renglones.map((r) => r.articuloId)] } } })).map((a) => [a.id, a]));
    return {
      ...o, codigo: arts.get(o.articuloId)?.codigo ?? '', descripcion: arts.get(o.articuloId)?.descripcion ?? '',
      renglones: o.renglones.map((r) => ({ ...r, codigo: arts.get(r.articuloId)?.codigo ?? '', descripcion: arts.get(r.articuloId)?.descripcion ?? '' })),
    };
  }

  async listar(q: { estado?: string; articuloId?: string }) {
    const db = this.tenant.db;
    const estado = q.estado && q.estado in ETIQUETA_ESTADO_ORDEN ? (q.estado as EstadoOrdenProduccion) : undefined;
    const os = await db.ordenProduccion.findMany({ where: { estado, articuloId: q.articuloId || undefined }, orderBy: { numero: 'desc' }, take: 300 });
    const arts = new Map((await db.articulo.findMany({ where: { id: { in: os.map((o) => o.articuloId) } } })).map((a) => [a.id, a]));
    return os.map((o) => ({ ...o, codigo: arts.get(o.articuloId)?.codigo ?? '', descripcion: arts.get(o.articuloId)?.descripcion ?? '' }));
  }

  crear(d: DatosOrden) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const deps = [d.depositoInsumosId, d.depositoProductoId ?? d.depositoInsumosId];
      if ((await tx.deposito.count({ where: { id: { in: deps } } })) !== new Set(deps).size) throw new BadRequestException('Depósito inexistente');
      const formula = await this.formulas.porProducto(d.articuloId, tx);
      let renglones: { articuloId: string; cantidadPorUnidad: InstanceType<typeof D> }[];
      if (d.renglones?.length) renglones = d.renglones.map((r) => ({ articuloId: r.articuloId, cantidadPorUnidad: new D(r.cantidadPorUnidad).toDecimalPlaces(6) }));
      else {
        if (!formula) throw new BadRequestException('El producto no tiene fórmula: indique los insumos');
        if (!formula.activa) throw new BadRequestException('La fórmula está inactiva');
        renglones = formula.renglones.map((r) => ({ articuloId: r.articuloId, cantidadPorUnidad: new D(r.cantidad).times(new D(1).plus(new D(r.mermaPct).div(100))).div(formula.cantidadBase).toDecimalPlaces(6) }));
      }
      const arts = new Map((await tx.articulo.findMany({ where: { id: { in: [d.articuloId, ...renglones.map((r) => r.articuloId)] } } })).map((a) => [a.id, a]));
      for (const id of [d.articuloId, ...renglones.map((r) => r.articuloId)]) {
        const a = arts.get(id);
        if (!a) throw new BadRequestException('Artículo inexistente');
        if (!a.controlaStock) throw new BadRequestException(`El artículo ${a.codigo} no controla stock`);
      }
      if (renglones.some((r) => r.articuloId === d.articuloId)) throw new BadRequestException('El producto no puede ser insumo de su propia fórmula');
      // El costo de conversión se copia de la fórmula (spec §3)
      const conFormula = formula && formula.activa;
      const numero = await this.numeracion.siguiente(tx, 'ORDEN_PRODUCCION', 0);
      const o = await tx.ordenProduccion.create({
        data: {
          empresaId, numero, fecha: d.fecha, articuloId: d.articuloId, cantidad: d.cantidad, depositoInsumosId: d.depositoInsumosId, depositoProductoId: d.depositoProductoId ?? d.depositoInsumosId,
          costoConversionUnitario: conFormula ? formula.costoConversion : 0, cuentaConversionId: conFormula ? formula.cuentaConversionId : null, observaciones: d.observaciones ?? null,
          creadoPor: this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId,
          renglones: { create: renglones.map((r, i) => ({ empresaId, orden: i, articuloId: r.articuloId, cantidadPorUnidad: r.cantidadPorUnidad, cantidadPlanificada: r.cantidadPorUnidad.times(d.cantidad).toDecimalPlaces(4) })) },
        },
      });
      await this.auditoria.registrar(tx, { entidad: 'OrdenProduccion', entidadId: o.id, accion: 'CREAR', datos: { numero } });
      return this.obtener(o.id, tx);
    });
  }

  /** Bloquea la orden y la devuelve. */
  protected async bloqueada(tx: TxEmpresa, id: string) {
    await this.obtener(id, tx);
    await bloquear(tx, 'OrdenProduccion', this.tenant.empresaId, [id]);
    return this.obtener(id, tx);
  }

  cerrar(id: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      const o = await this.bloqueada(tx, id);
      if (o.estado !== 'PENDIENTE' && o.estado !== 'EN_CURSO') throw new BadRequestException(`La orden está ${ETIQUETA_ESTADO_ORDEN[o.estado]}`);
      await tx.ordenProduccion.update({ where: { id }, data: { estado: 'CERRADA', motivoAnulacion: motivo } });
      await this.auditoria.registrar(tx, { entidad: 'OrdenProduccion', entidadId: id, accion: 'MODIFICAR', datos: { cierre: motivo } });
      return this.obtener(id, tx);
    });
  }

  anular(id: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      const o = await this.bloqueada(tx, id);
      if (o.estado === 'ANULADA') throw new BadRequestException('La orden está anulada');
      if (o.partes.some((p) => p.estado === 'VIGENTE')) throw new BadRequestException('La orden tiene partes terminadas: anúlelas primero');
      await tx.ordenProduccion.update({ where: { id }, data: { estado: 'ANULADA', motivoAnulacion: motivo } });
      await this.auditoria.registrar(tx, { entidad: 'OrdenProduccion', entidadId: id, accion: 'ANULAR', datos: { motivo } });
      return this.obtener(id, tx);
    });
  }

  /** Hoja de producción (spec §3). */
  async pdf(id: string) {
    const db = this.tenant.db;
    const o = await this.obtener(id);
    const empresa = await db.empresa.findUniqueOrThrow({ where: { id: this.tenant.empresaId } });
    const deps = new Map((await db.deposito.findMany({ where: { id: { in: [o.depositoInsumosId, o.depositoProductoId] } } })).map((x) => [x.id, x.nombre]));
    const partes = o.partes.filter((p) => p.estado === 'VIGENTE').map((p) => `Parte ${p.numero} (${fAR(p.fecha)}): ${new D(p.cantidad).toString()}`).join(' · ');
    const contenido = await pdfDocumento({
      titulo: 'Orden de producción', numero: String(o.numero), empresa: { razonSocial: empresa.razonSocial, cuit: formatearCuit(empresa.cuit), domicilio: empresa.domicilio },
      cliente: { razonSocial: `${o.codigo} ${o.descripcion} × ${new D(o.cantidad).toString()}`, cuit: '' }, etiquetaTercero: 'Producto', fecha: fAR(o.fecha), moneda: '',
      renglones: o.renglones.map((r) => ({ descripcion: `${r.codigo} ${r.descripcion}`, cantidad: new D(r.cantidadPlanificada).toString() })),
      observaciones: [`Insumos: ${deps.get(o.depositoInsumosId)} · Producto: ${deps.get(o.depositoProductoId)}`, partes ? `Terminado: ${partes}` : '', o.observaciones ?? ''].filter(Boolean).join(' · '),
      copias: ['Original'],
    });
    return { nombre: `orden-produccion-${o.numero}.pdf`, contenido };
  }
}
