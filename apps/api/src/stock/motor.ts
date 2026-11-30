import { BadRequestException, Injectable } from '@nestjs/common';
import type { Articulo, Lote, TipoMovimientoStock } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { bloquear } from '../compras/comun';
import { D, Dec } from '../contabilidad/consultas/saldos';
import { CLAVE_CONTEXTO, ContextoRequest } from '../contexto/contexto';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { ConfigStockService } from './config-stock.service';
import { fechaAR, resolverEntrada } from './lotes/lotes';

export interface Movimiento {
  fecha: Date;
  articuloId: string;
  /** Nulo solo en los movimientos de importe (AJUSTE_COSTO). */
  depositoId: string | null;
  /** Con signo: positivo = entrada. 0 = movimiento de solo importe. */
  cantidad: Dec;
  /** Costo dado (entradas, devoluciones, anulaciones). En salidas sin costo se usa el promedio. */
  costoUnitario?: Dec;
  /** Importe forzado (anulaciones exactas y movimientos de solo importe). */
  importe?: Dec;
  tipo: TipoMovimientoStock;
  origenTipo: string;
  origenId: string;
  origenRenglonId?: string | null;
  anulaAId?: string | null;
  /** No bloquear por stock negativo (la operación ya ocurrió, p. ej. un comprobante autorizado por ARCA): solo avisa. */
  forzar?: boolean;
  /** false: no regularizar el valor (transferencias, que no cambian la cantidad total). */
  regularizar?: boolean;
  /** E61: lote o serie de una entrada (se crea o se reusa). */
  lote?: { codigo: string; vencimiento?: Date | null };
  /** E61: lote o serie de una salida o de una anulación. */
  loteId?: string | null;
}

export interface Resultado {
  id: string;
  importe: Dec;
  costoUnitario: Dec;
  /** Importe del movimiento REGULARIZACION generado al entrar con saldo negativo (va al costo de lo vendido). */
  regularizacion: Dec;
  advertencia?: string;
}

const cero = new D(0);
const r2 = (x: Dec) => x.toDecimalPlaces(2);

/** Motor de stock: kardex, saldos por depósito y costo promedio ponderado móvil por artículo (spec §3). */
@Injectable()
export class MotorStock {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly config: ConfigStockService,
    private readonly cls: ClsService,
  ) {}

  /** Mueve varios renglones en orden de artículo y depósito (evita bloqueos cruzados). */
  async moverVarios(tx: TxEmpresa, ms: Movimiento[]): Promise<Resultado[]> {
    const orden = ms.map((m, i) => ({ m, i })).sort((a, b) => a.m.articuloId.localeCompare(b.m.articuloId) || (a.m.depositoId ?? '').localeCompare(b.m.depositoId ?? ''));
    const r: Resultado[] = new Array(ms.length);
    for (const { m, i } of orden) r[i] = await this.mover(tx, m);
    return r;
  }

  async mover(tx: TxEmpresa, m: Movimiento): Promise<Resultado> {
    const empresaId = this.tenant.empresaId;
    await bloquear(tx, 'Articulo', empresaId, [m.articuloId]);
    const art = await tx.articulo.findUniqueOrThrow({ where: { id: m.articuloId } });
    if (!art.controlaStock) throw new BadRequestException(`El artículo ${art.codigo} no controla stock`);
    const creadoPor = this.cls.get<ContextoRequest>(CLAVE_CONTEXTO)?.usuarioId ?? 'sistema';
    const q0 = new D(art.stockCantidad);
    const v0 = new D(art.stockValor);
    const prom = new D(art.costoPromedio);
    const cant = new D(m.cantidad);
    let importe: Dec;
    let advertencia: string | undefined;
    let regularizacion = cero;

    if (cant.isZero()) {
      importe = r2(m.importe ?? cero);
    } else {
      if (!m.depositoId) throw new BadRequestException('Indique el depósito');
      const saldo = await tx.saldoStock.upsert({
        where: { empresaId_articuloId_depositoId: { empresaId, articuloId: m.articuloId, depositoId: m.depositoId } },
        create: { empresaId, articuloId: m.articuloId, depositoId: m.depositoId }, update: {},
      });
      await bloquear(tx, 'SaldoStock', empresaId, [saldo.id]);
      const s0 = new D((await tx.saldoStock.findUniqueOrThrow({ where: { id: saldo.id } })).cantidad);
      if (cant.lt(0)) {
        const c = cant.neg();
        if (s0.minus(c).lt(0)) {
          const dep = await tx.deposito.findUniqueOrThrow({ where: { id: m.depositoId } });
          const msj = `Stock insuficiente de ${art.codigo} en ${dep.nombre}: hay ${s0.toString()}, se piden ${c.toString()}`;
          if (art.controlLote === 'NINGUNO') {
            if (!m.forzar && (await this.config.modo(tx)) === 'BLOQUEAR') throw new BadRequestException(msj);
            advertencia = msj;
          } else if (m.forzar) advertencia = msj; // E61: con lote o serie manda el saldo del lote (lo valida moverLote)
        }
        if (m.importe) importe = r2(m.importe);
        else if (m.costoUnitario) importe = r2(c.times(m.costoUnitario)).neg();
        else if (q0.gt(0)) importe = c.gte(q0) ? v0.plus(c.minus(q0).times(prom)).neg() : r2(v0.times(c).div(q0)).neg();
        else importe = r2(c.times(prom)).neg();
        importe = r2(importe);
      } else {
        importe = r2(m.importe ?? cant.times(m.costoUnitario ?? prom));
      }
      await tx.saldoStock.update({ where: { id: saldo.id }, data: { cantidad: s0.plus(cant) } });
    }
    // E61: saldo por lote o serie
    let loteId: string | null = null;
    if (art.controlLote !== 'NINGUNO' && !cant.isZero()) {
      const r = await this.moverLote(tx, art, m, cant);
      loteId = r.loteId;
      if (r.aviso) advertencia = advertencia ? `${advertencia}. ${r.aviso}` : r.aviso;
    }
    const costoUnitario = m.costoUnitario ?? (cant.isZero() ? cero : importe.abs().div(cant.abs()).toDecimalPlaces(6));
    const mov = await tx.movimientoStock.create({
      data: {
        empresaId, fecha: m.fecha, articuloId: m.articuloId, depositoId: m.depositoId, tipo: m.tipo, cantidad: cant, costoUnitario, importe,
        origenTipo: m.origenTipo, origenId: m.origenId, origenRenglonId: m.origenRenglonId ?? null, anulaAId: m.anulaAId ?? null, loteId, creadoPor,
      },
    });
    const q1 = q0.plus(cant);
    let v1 = v0.plus(importe);
    // Entrada que cubre un saldo negativo: el valor queda al costo de la entrada y la diferencia va al costo de lo vendido
    const objetivo = m.regularizar === false ? null
      : cant.gt(0) && q0.lt(0) && q1.gte(0) ? r2(q1.times(costoUnitario))
      : q1.isZero() && !v1.isZero() ? cero // sin cantidad no queda valor: el resto va al costo de lo vendido
      : null;
    if (objetivo) {
      regularizacion = objetivo.minus(v1);
      if (!regularizacion.isZero()) {
        await tx.movimientoStock.create({
          data: {
            empresaId, fecha: m.fecha, articuloId: m.articuloId, depositoId: null, tipo: 'REGULARIZACION', cantidad: 0, costoUnitario: 0, importe: regularizacion,
            origenTipo: m.origenTipo, origenId: m.origenId, origenRenglonId: m.origenRenglonId ?? null, creadoPor,
          },
        });
        v1 = objetivo;
      }
    }
    const promedio = q1.gt(0) ? v1.div(q1).toDecimalPlaces(6) : prom;
    await tx.articulo.update({ where: { id: m.articuloId }, data: { stockCantidad: q1, stockValor: v1, costoPromedio: promedio } });
    return { id: mov.id, importe, costoUnitario, regularizacion, advertencia };
  }

  /** E61: valida y mueve el saldo del lote (spec §2). Devuelve el lote y el aviso (vencido o negativo con `forzar`). */
  private async moverLote(tx: TxEmpresa, art: Articulo, m: Movimiento, cant: Dec): Promise<{ loteId: string; aviso?: string }> {
    const empresaId = this.tenant.empresaId;
    let lote: Lote;
    if (m.loteId) lote = await tx.lote.findUniqueOrThrow({ where: { id: m.loteId } });
    else if (cant.gt(0) && m.lote) lote = await resolverEntrada(tx, empresaId, art, m.lote);
    else throw new BadRequestException(art.controlLote === 'SERIE' ? `Indique los números de serie de ${art.codigo}` : `Indique el lote de ${art.codigo}`);
    if (art.controlLote === 'SERIE') {
      if (!cant.abs().eq(1)) throw new BadRequestException('Cada número de serie es una unidad');
      // Revisión 61b: la anulación de una transferencia puede reponer el origen antes de sacar del destino
      if (cant.gt(0) && !m.anulaAId) {
        const enStock = await tx.saldoLote.findFirst({ where: { loteId: lote.id, cantidad: { gt: 0 } } });
        if (enStock) throw new BadRequestException(`El número de serie ${lote.codigo} de ${art.codigo} ya está en stock`);
      }
    }
    const saldo = await tx.saldoLote.upsert({
      where: { empresaId_loteId_depositoId: { empresaId, loteId: lote.id, depositoId: m.depositoId! } },
      create: { empresaId, loteId: lote.id, depositoId: m.depositoId!, articuloId: art.id }, update: {},
    });
    await bloquear(tx, 'SaldoLote', empresaId, [saldo.id]);
    const s0 = new D((await tx.saldoLote.findUniqueOrThrow({ where: { id: saldo.id } })).cantidad);
    let aviso: string | undefined;
    if (cant.lt(0) && s0.plus(cant).lt(0)) {
      if (m.anulaAId) throw new BadRequestException(`El lote ${lote.codigo} de ${art.codigo} ya tiene salidas: anúlelas primero`);
      if (!m.forzar) {
        const dep = await tx.deposito.findUniqueOrThrow({ where: { id: m.depositoId! } });
        throw new BadRequestException(`El lote ${lote.codigo} de ${art.codigo} tiene ${s0.toString()} en ${dep.nombre}`);
      }
      aviso = `El lote ${lote.codigo} de ${art.codigo} quedó negativo: regularícelo con un inventario`;
    }
    // E61b: la transferencia y el inventario no controlan el vencimiento
    if (cant.lt(0) && !m.anulaAId && m.tipo !== 'TRANSFERENCIA' && m.tipo !== 'INVENTARIO' && lote.vencimiento && lote.vencimiento < m.fecha) {
      const msj = `El lote ${lote.codigo} de ${art.codigo} está vencido (${fechaAR(lote.vencimiento)})`;
      if (!m.forzar && (await this.config.modoVencidos(tx)) === 'BLOQUEAR') throw new BadRequestException(msj);
      aviso = aviso ? `${aviso}. ${msj}` : msj;
    }
    await tx.saldoLote.update({ where: { id: saldo.id }, data: { cantidad: s0.plus(cant) } });
    return { loteId: lote.id, aviso };
  }
}
