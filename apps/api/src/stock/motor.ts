import { BadRequestException, Injectable } from '@nestjs/common';
import type { Articulo, Lote, TipoMovimientoStock } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { bloquear } from '../compras/comun';
import { D, Dec } from '../contabilidad/consultas/saldos';
import { CLAVE_CONTEXTO, ContextoRequest } from '../contexto/contexto';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { ConfigStockService } from './config-stock.service';
import { fechaAR, resolverEntrada, nombreLote } from './lotes/lotes';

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

    // E62: costo promedio propio de cada depósito
    const porDep = await this.config.porDeposito(tx);
    let saldoDep: { id: string; s0: Dec; v0: Dec } | null = null;
    if (cant.isZero()) {
      importe = r2(m.importe ?? cero);
      if (porDep && !importe.isZero()) {
        if (!m.depositoId) {
          const partes = await this.partesAjuste(tx, m.articuloId, importe);
          if (partes) {
            const res: Resultado[] = [];
            for (const p of partes) res.push(await this.mover(tx, { ...m, depositoId: p.depositoId, importe: p.importe }));
            return { id: res[0].id, importe, costoUnitario: cero, regularizacion: res.reduce((s, x) => s.plus(x.regularizacion), cero), advertencia: res.find((x) => x.advertencia)?.advertencia };
          }
        } else {
          const s = await this.saldoBloqueado(tx, m.articuloId, m.depositoId);
          saldoDep = { id: s.id, s0: new D(s.cantidad), v0: new D(s.valor) };
        }
      }
    } else {
      if (!m.depositoId) throw new BadRequestException('Indique el depósito');
      const saldo = await tx.saldoStock.upsert({
        where: { empresaId_articuloId_depositoId: { empresaId, articuloId: m.articuloId, depositoId: m.depositoId } },
        create: { empresaId, articuloId: m.articuloId, depositoId: m.depositoId }, update: {},
      });
      await bloquear(tx, 'SaldoStock', empresaId, [saldo.id]);
      const fila = await tx.saldoStock.findUniqueOrThrow({ where: { id: saldo.id } });
      const s0 = new D(fila.cantidad);
      if (porDep) saldoDep = { id: saldo.id, s0, v0: new D(fila.valor) };
      // Con costo por depósito, la salida se valúa con el saldo del depósito (si no tiene, al promedio general)
      const qBase = saldoDep ? saldoDep.s0 : q0;
      const vBase = saldoDep ? saldoDep.v0 : v0;
      const pBase = saldoDep && saldoDep.s0.gt(0) ? saldoDep.v0.div(saldoDep.s0) : prom;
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
        else if (qBase.gt(0)) importe = c.gte(qBase) ? vBase.plus(c.minus(qBase).times(pBase)).neg() : r2(vBase.times(c).div(qBase)).neg();
        else importe = r2(c.times(pBase)).neg();
        importe = r2(importe);
      } else {
        importe = r2(m.importe ?? cant.times(m.costoUnitario ?? pBase));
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
    // Entrada que cubre un saldo negativo: el valor queda al costo de la entrada y la diferencia va al costo de lo vendido.
    // E62: con costo por depósito la regla se aplica al saldo del depósito (no al del artículo)
    const qa = saldoDep ? saldoDep.s0 : q0;
    const qb = qa.plus(cant);
    const vb = (saldoDep ? saldoDep.v0 : v0).plus(importe);
    // Revisión E62: un movimiento de solo importe que deja un depósito sin cantidad con valor también regulariza
    const objetivo = m.regularizar === false ? null
      : cant.gt(0) && qa.lt(0) && qb.gte(0) ? r2(qb.times(costoUnitario))
      : qb.isZero() && !vb.isZero() ? cero // sin cantidad no queda valor: el resto va al costo de lo vendido
      : null;
    if (objetivo) {
      regularizacion = objetivo.minus(vb);
      if (!regularizacion.isZero()) {
        await tx.movimientoStock.create({
          data: {
            empresaId, fecha: m.fecha, articuloId: m.articuloId, depositoId: saldoDep ? m.depositoId : null, tipo: 'REGULARIZACION', cantidad: 0, costoUnitario: 0, importe: regularizacion,
            origenTipo: m.origenTipo, origenId: m.origenId, origenRenglonId: m.origenRenglonId ?? null, creadoPor,
          },
        });
        v1 = v1.plus(regularizacion);
      }
    }
    if (saldoDep) await tx.saldoStock.update({ where: { id: saldoDep.id }, data: { valor: vb.plus(regularizacion) } });
    const promedio = q1.gt(0) ? v1.div(q1).toDecimalPlaces(6) : prom;
    await tx.articulo.update({ where: { id: m.articuloId }, data: { stockCantidad: q1, stockValor: v1, costoPromedio: promedio } });
    return { id: mov.id, importe, costoUnitario, regularizacion, advertencia };
  }

  private async saldoBloqueado(tx: TxEmpresa, articuloId: string, depositoId: string) {
    const empresaId = this.tenant.empresaId;
    const s = await tx.saldoStock.upsert({ where: { empresaId_articuloId_depositoId: { empresaId, articuloId, depositoId } }, create: { empresaId, articuloId, depositoId }, update: {} });
    await bloquear(tx, 'SaldoStock', empresaId, [s.id]);
    return tx.saldoStock.findUniqueOrThrow({ where: { id: s.id } });
  }

  /**
   * E62: reparto de un movimiento de solo importe sin depósito: entre los depósitos con cantidad positiva, por cantidad
   * (el último toma el resto); sin positivos, al de mayor cantidad; sin saldos, null (queda sin depósito como hoy).
   */
  private async partesAjuste(tx: TxEmpresa, articuloId: string, importe: Dec): Promise<{ depositoId: string; importe: Dec }[] | null> {
    const saldos = await tx.saldoStock.findMany({ where: { articuloId }, orderBy: { id: 'asc' } });
    if (!saldos.length) return null;
    const positivos = saldos.filter((s) => new D(s.cantidad).gt(0));
    if (!positivos.length) {
      const mayor = [...saldos].sort((a, b) => new D(b.cantidad).cmp(a.cantidad) || a.id.localeCompare(b.id))[0];
      return [{ depositoId: mayor.depositoId, importe }];
    }
    const total = positivos.reduce((s, x) => s.plus(x.cantidad), cero);
    let acumulado = cero;
    const partes = positivos.map((s, i) => {
      const parte = i === positivos.length - 1 ? importe.minus(acumulado) : r2(importe.times(s.cantidad).div(total));
      acumulado = acumulado.plus(parte);
      return { depositoId: s.depositoId, importe: parte };
    });
    if (importe.lt(0)) {
      // E169: una baja no deja ningún depósito con valor negativo: lo que exceda su valor pasa, en orden, a los que todavía tienen
      // (si no alcanza entre todos, el resto queda en el último; quien llama ya acotó la baja al valor total del artículo)
      const tope = positivos.map((s) => D.max(new D(s.valor), cero));
      let resto = cero;
      partes.forEach((p, i) => { if (p.importe.neg().gt(tope[i])) { resto = resto.plus(p.importe.plus(tope[i])); p.importe = tope[i].neg(); } });
      partes.forEach((p, i) => { if (resto.lt(0)) { const toma = D.min(tope[i].plus(p.importe), resto.neg()); p.importe = p.importe.minus(toma); resto = resto.plus(toma); } });
      if (resto.lt(0)) partes[partes.length - 1].importe = partes[partes.length - 1].importe.plus(resto);
    }
    return partes.filter((p) => !p.importe.isZero());
  }

  /** E62: costo promedio de un artículo en un depósito (con la casilla apagada o sin stock, el general). */
  async costoEn(tx: TxEmpresa, articuloId: string, depositoId: string): Promise<Dec> {
    const a = await tx.articulo.findUniqueOrThrow({ where: { id: articuloId } });
    if (!(await this.config.porDeposito(tx))) return new D(a.costoPromedio);
    const s = await tx.saldoStock.findFirst({ where: { articuloId, depositoId } });
    return s && new D(s.cantidad).gt(0) ? new D(s.valor).div(s.cantidad).toDecimalPlaces(6) : new D(a.costoPromedio);
  }

  /** E61: valida y mueve el saldo del lote (spec §2). Devuelve el lote y el aviso (vencido o negativo con `forzar`). */
  private async moverLote(tx: TxEmpresa, art: Articulo, m: Movimiento, cant: Dec): Promise<{ loteId: string; aviso?: string }> {
    const empresaId = this.tenant.empresaId;
    let lote: Lote;
    if (m.loteId) lote = await tx.lote.findUniqueOrThrow({ where: { id: m.loteId } });
    // E64: la anulación de un movimiento anterior al control de lote no tiene lote del que salir o al que entrar
    else if (m.anulaAId) throw new BadRequestException(`El documento es anterior al control de lote de ${art.codigo}: no se puede anular. Regularice con un inventario.`);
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
      if (m.anulaAId) throw new BadRequestException(`${nombreLote(art, true)} ${lote.codigo} de ${art.codigo} ya tiene salidas: anúlelas primero`);
      if (!m.forzar) {
        const dep = await tx.deposito.findUniqueOrThrow({ where: { id: m.depositoId! } });
        throw new BadRequestException(`${nombreLote(art, true)} ${lote.codigo} de ${art.codigo} tiene ${s0.toString()} en ${dep.nombre}`);
      }
      aviso = `${nombreLote(art, true)} ${lote.codigo} de ${art.codigo} quedó negativo: regularícelo con un inventario`;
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
