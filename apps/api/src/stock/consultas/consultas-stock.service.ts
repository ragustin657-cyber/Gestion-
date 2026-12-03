import { reservado, totalReservado } from '../reservas';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import type { MovimientoStock } from '@prisma/client';
import { fechaQuery } from '../../compras/consultas/consultas.service';
import { ConfigComprasService } from '../../compras/config/config-compras.service';
import { D, Dec, ejercicioDe, saldosPorCuenta } from '../../contabilidad/consultas/saldos';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { ConfigStockService } from '../config-stock.service';

const cero = new D(0);
const ETIQUETA_VENTA: Record<string, string> = { FACTURA: 'Factura', NOTA_CREDITO: 'Nota de crédito', NOTA_DEBITO: 'Nota de débito' };
const ETIQUETA_COMPRA: Record<string, string> = { FACTURA: 'Factura de compra', NOTA_CREDITO: 'NC de compra', NOTA_DEBITO: 'ND de compra', TICKET: 'Ticket de compra' };
const ETIQUETA_DOC: Record<string, string> = { TRANSFERENCIA: 'Transferencia', INVENTARIO: 'Inventario físico', INICIAL: 'Inventario inicial', SALIDA: 'Salida manual' };
const ETIQUETA_REMITO: Record<string, string> = { ENTREGA: 'Remito', DEVOLUCION: 'Remito de devolución', DEVOLUCION_PROVEEDOR: 'Devolución al proveedor' };
const numeroRemito = (pv: number, n: number) => `R ${String(pv).padStart(4, '0')}-${String(n).padStart(8, '0')}`;
const nro = (pv: number, n: number | null) => `${String(pv).padStart(5, '0')}-${String(n ?? 0).padStart(8, '0')}`;

@Injectable()
export class ConsultasStockService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly conceptos: ConfigComprasService,
    private readonly config: ConfigStockService,
  ) {}

  async existencias(q: { depositoId?: string; articuloId?: string; soloConStock?: string }) {
    const db = this.tenant.db;
    const articulos = await db.articulo.findMany({ where: { controlaStock: true, id: q.articuloId || undefined }, orderBy: { codigo: 'asc' } });
    const saldos = await db.saldoStock.findMany({ where: { articuloId: { in: articulos.map((a) => a.id) }, depositoId: q.depositoId || undefined } });
    const depositos = new Map((await db.deposito.findMany()).map((d) => [d.id, d]));
    // E53: reservado por los pedidos pendientes y disponible (con el filtro de depósito, solo ese depósito)
    const reservas = await reservado(db, { articuloIds: articulos.map((a) => a.id), depositoId: q.depositoId || undefined });
    // E62: con el costo por depósito, valor y costo de cada depósito
    const costoDep = await this.config.porDeposito(db);
    const deDep = (s: { cantidad: unknown; valor: unknown } | undefined, a: { costoPromedio: unknown }) => ({
      valor: new D((s?.valor as string) ?? 0), costo: s && new D(s.cantidad as string).gt(0) ? new D(s.valor as string).div(s.cantidad as string).toDecimalPlaces(6) : new D(a.costoPromedio as string),
    });
    const filas = articulos.map((a) => {
      const deps = new Set([...saldos.filter((s) => s.articuloId === a.id && !new D(s.cantidad).isZero()).map((s) => s.depositoId), ...reservas.filter((r) => r.articuloId === a.id).map((r) => r.depositoId)]);
      const porDep = [...deps].map((depositoId) => {
        const s = saldos.find((x) => x.articuloId === a.id && x.depositoId === depositoId);
        const cantidad = new D(s?.cantidad ?? 0);
        const res = totalReservado(reservas, a.id, depositoId);
        const dep = costoDep ? deDep(s, a) : null;
        return {
          depositoId, nombre: depositos.get(depositoId)?.nombre ?? '', cantidad: cantidad.toString(), reservado: res.toString(), disponible: cantidad.minus(res).toString(),
          valor: dep ? dep.valor.toFixed(2) : null, costoPromedio: dep ? dep.costo.toString() : null,
        };
      }).sort((x, y) => x.nombre.localeCompare(y.nombre));
      const stock = q.depositoId ? new D(saldos.find((s) => s.articuloId === a.id && s.depositoId === q.depositoId)?.cantidad ?? 0) : new D(a.stockCantidad);
      const res = reservas.filter((r) => r.articuloId === a.id).reduce((s, r) => s.plus(r.cantidad), new D(0));
      return {
        articuloId: a.id, codigo: a.codigo, descripcion: a.descripcion, unidad: a.unidad, depositos: porDep, control: a.controlLote,
        // Revisión E53: con el filtro de depósito, la cantidad y el valor son de ese depósito (al costo promedio)
        ...(() => {
          if (q.depositoId && costoDep) {
            const d = deDep(saldos.find((s) => s.articuloId === a.id && s.depositoId === q.depositoId), a);
            return { cantidad: stock.toString(), costoPromedio: d.costo.toString(), valor: d.valor.toFixed(2) };
          }
          return { cantidad: stock.toString(), costoPromedio: new D(a.costoPromedio).toString(), valor: (q.depositoId ? stock.times(a.costoPromedio) : new D(a.stockValor)).toFixed(2) };
        })(),
        reservado: res.toString(), disponible: stock.minus(res).toString(),
      };
    }).filter((f) => q.soloConStock !== 'true' || f.depositos.some((d) => !new D(d.cantidad).isZero()));
    return { filas, total: filas.reduce((s, f) => s.plus(f.valor), cero).toFixed(2) };
  }

  /** E53: qué pedidos reservan cada artículo. */
  async reservas(q: { articuloId?: string; depositoId?: string }) {
    const db = this.tenant.db;
    const filas = await reservado(db, { articuloIds: q.articuloId ? [q.articuloId] : undefined, depositoId: q.depositoId || undefined });
    const [arts, deps, terceros] = await Promise.all([
      db.articulo.findMany({ where: { id: { in: [...new Set(filas.map((f) => f.articuloId))] } } }),
      db.deposito.findMany({ where: { id: { in: [...new Set(filas.map((f) => f.depositoId))] } } }),
      db.tercero.findMany({ where: { id: { in: [...new Set(filas.map((f) => f.terceroId))] } } }),
    ]);
    return filas.map((f) => ({
      pedidoId: f.pedidoId, pedido: f.numero, fecha: f.fecha, cliente: terceros.find((t) => t.id === f.terceroId)?.razonSocial ?? '', depositoId: f.depositoId,
      deposito: deps.find((d) => d.id === f.depositoId)?.nombre ?? '', articuloId: f.articuloId, codigo: arts.find((a) => a.id === f.articuloId)?.codigo ?? '', cantidad: f.cantidad.toString(),
    })).sort((x, y) => x.codigo.localeCompare(y.codigo) || x.pedido - y.pedido);
  }

  /** Texto legible del documento que originó cada movimiento. */
  private async documentos(tx: TxEmpresa, movs: MovimientoStock[]) {
    return new Map([...(await this.origenes(tx, movs))].map(([k, v]) => [k, v.documento]));
  }

  /** Documento y tercero (proveedor o cliente) del origen de cada movimiento. */
  private async origenes(tx: TxEmpresa, movs: MovimientoStock[]) {
    const ids = (...tipos: string[]) => [...new Set(movs.filter((m) => tipos.includes(m.origenTipo)).map((m) => m.origenId))];
    const partes = await tx.parteProduccion.findMany({ where: { id: { in: ids('PRODUCCION') } }, include: { ordenProduccion: true } });
    const [irs, compras, ventas, docs, remitos] = await Promise.all([
      tx.informeRecepcion.findMany({ where: { id: { in: ids('RECEPCION') } } }),
      tx.comprobanteCompra.findMany({ where: { id: { in: ids('COMPRA') } } }),
      tx.comprobanteVenta.findMany({ where: { id: { in: ids('VENTA') } } }),
      tx.documentoStock.findMany({ where: { id: { in: ids('DOC_STOCK') } } }),
      tx.remito.findMany({ where: { id: { in: ids('REMITO', 'DEVOLUCION_PROVEEDOR') } } }),
    ]);
    const r = new Map<string, { documento: string; terceroId: string | null }>();
    irs.forEach((x) => r.set(x.id, { documento: `Recepción N° ${x.numero}`, terceroId: x.terceroId }));
    compras.forEach((x) => r.set(x.id, { documento: `${ETIQUETA_COMPRA[x.tipo]} ${x.letra} ${nro(x.puntoVenta, x.numero)}`.replace(/\s+/g, ' '), terceroId: x.terceroId }));
    ventas.forEach((x) => r.set(x.id, { documento: `${ETIQUETA_VENTA[x.tipo]} ${x.letra} ${nro(x.puntoVenta, x.numero)}`, terceroId: x.terceroId }));
    docs.forEach((x) => r.set(x.id, { documento: `${ETIQUETA_DOC[x.tipo]} N° ${x.numero}`, terceroId: null }));
    // E61: remitos (entrega, devolución y devolución al proveedor)
    remitos.forEach((x) => r.set(x.id, { documento: `${ETIQUETA_REMITO[x.tipo]} ${numeroRemito(x.puntoVenta, x.numero)}`, terceroId: x.terceroId }));
    // E63: producción
    partes.forEach((x) => r.set(x.id, { documento: `Producción N° ${x.ordenProduccion.numero}-${x.numero}`, terceroId: null }));
    return r;
  }

  /** E61: existencias por lote o serie (spec §7). */
  async lotes(q: { articuloId?: string; depositoId?: string; conStock?: string }) {
    const db = this.tenant.db;
    const saldos = await db.saldoLote.findMany({ where: { articuloId: q.articuloId || undefined, depositoId: q.depositoId || undefined, ...(q.conStock === 'false' ? {} : { cantidad: { gt: 0 } }) } });
    const [lotes, arts, deps] = await Promise.all([
      db.lote.findMany({ where: { id: { in: [...new Set(saldos.map((s) => s.loteId))] } } }),
      db.articulo.findMany({ where: { id: { in: [...new Set(saldos.map((s) => s.articuloId))] } } }),
      db.deposito.findMany(),
    ]);
    const hoy = new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`).getTime();
    return saldos.map((s) => {
      const l = lotes.find((x) => x.id === s.loteId)!;
      const a = arts.find((x) => x.id === s.articuloId)!;
      return {
        articuloId: a.id, codigo: a.codigo, descripcion: a.descripcion, control: a.controlLote, loteId: l.id, lote: l.codigo, vencimiento: l.vencimiento?.toISOString().slice(0, 10) ?? null,
        depositoId: s.depositoId, deposito: deps.find((d) => d.id === s.depositoId)?.nombre ?? '', cantidad: new D(s.cantidad).toString(),
        diasParaVencer: l.vencimiento ? Math.round((l.vencimiento.getTime() - hoy) / 86400000) : null,
      };
    }).sort((x, y) => x.codigo.localeCompare(y.codigo) || (x.vencimiento ?? '9999').localeCompare(y.vencimiento ?? '9999') || x.lote.localeCompare(y.lote) || x.deposito.localeCompare(y.deposito));
  }

  /** E61: lotes con saldo que vencen dentro de N días o ya vencidos. */
  async vencimientos(q: { dias?: string; depositoId?: string }) {
    const dias = Number(q.dias ?? 30);
    if (!Number.isFinite(dias) || dias < 0) throw new BadRequestException('Indique los días');
    return (await this.lotes({ depositoId: q.depositoId })).filter((f) => f.diasParaVencer !== null && f.diasParaVencer <= dias)
      .sort((x, y) => x.vencimiento!.localeCompare(y.vencimiento!) || x.codigo.localeCompare(y.codigo));
  }

  /** E61: movimientos de un lote o serie con su documento y tercero. */
  async trazabilidad(loteId: string) {
    const db = this.tenant.db;
    const l = await db.lote.findUnique({ where: { id: loteId } });
    if (!l) throw new NotFoundException('Lote no encontrado');
    const a = await db.articulo.findUniqueOrThrow({ where: { id: l.articuloId } });
    const movs = await db.movimientoStock.findMany({ where: { loteId }, orderBy: [{ fecha: 'asc' }, { creadoEn: 'asc' }, { id: 'asc' }] });
    const org = await this.origenes(db, movs);
    const [terceros, deps] = await Promise.all([
      db.tercero.findMany({ where: { id: { in: [...new Set([...org.values()].map((o) => o.terceroId).filter((x): x is string => !!x))] } } }),
      db.deposito.findMany(),
    ]);
    // E63: lotes de insumos consumidos en las partes de producción que produjeron este lote
    const altas = [...new Set(movs.filter((m) => m.origenTipo === 'PRODUCCION' && m.tipo === 'PRODUCCION_ALTA' && !m.anulaAId).map((m) => m.origenId))];
    // Las partes anuladas no cuentan (sus movimientos originales no llevan anulaAId)
    const partesProd = altas.length ? (await db.parteProduccion.findMany({ where: { id: { in: altas }, estado: 'VIGENTE' }, select: { id: true } })).map((p) => p.id) : [];
    const consumos = partesProd.length ? await db.movimientoStock.findMany({ where: { origenTipo: 'PRODUCCION', origenId: { in: partesProd }, tipo: 'PRODUCCION_CONSUMO', anulaAId: null } }) : [];
    const [artsIns, lotesIns] = await Promise.all([
      db.articulo.findMany({ where: { id: { in: [...new Set(consumos.map((m) => m.articuloId))] } } }),
      db.lote.findMany({ where: { id: { in: consumos.map((m) => m.loteId).filter((x): x is string => !!x) } } }),
    ]);
    const agrupado = new Map<string, { parte: string; articulo: string; lote: string | null; cantidad: Dec }>();
    for (const m of consumos) {
      const k = `${m.origenId}|${m.articuloId}|${m.loteId ?? ''}`;
      const g = agrupado.get(k) ?? { parte: org.get(m.origenId)?.documento ?? '', articulo: artsIns.find((x) => x.id === m.articuloId)?.codigo ?? '', lote: lotesIns.find((x) => x.id === m.loteId)?.codigo ?? null, cantidad: new D(0) };
      g.cantidad = g.cantidad.plus(new D(m.cantidad).neg());
      agrupado.set(k, g);
    }
    return {
      insumos: [...agrupado.values()].sort((x, y) => x.parte.localeCompare(y.parte) || x.articulo.localeCompare(y.articulo) || (x.lote ?? '').localeCompare(y.lote ?? '')).map((g) => ({ ...g, cantidad: g.cantidad.toString() })),
      lote: { id: l.id, codigo: l.codigo, vencimiento: l.vencimiento?.toISOString().slice(0, 10) ?? null, articuloId: a.id, articulo: a.codigo, descripcion: a.descripcion, control: a.controlLote },
      movimientos: movs.map((m) => {
        const o = org.get(m.origenId);
        return {
          id: m.id, fecha: m.fecha.toISOString().slice(0, 10), tipo: m.tipo, documento: o?.documento ?? m.origenTipo, anulacion: !!m.anulaAId,
          tercero: terceros.find((t) => t.id === o?.terceroId)?.razonSocial ?? '', deposito: deps.find((d) => d.id === m.depositoId)?.nombre ?? '', cantidad: new D(m.cantidad).toString(),
        };
      }),
    };
  }

  /** E61: busca un número de serie en todos los artículos. */
  async series(numero?: string) {
    const n = (numero ?? '').trim();
    if (!n) throw new BadRequestException('Indique el número de serie');
    const lotes = await this.tenant.db.lote.findMany({ where: { codigo: n } });
    const arts = new Map((await this.tenant.db.articulo.findMany({ where: { id: { in: lotes.map((l) => l.articuloId) }, controlLote: 'SERIE' } })).map((a) => [a.id, a]));
    return Promise.all(lotes.filter((l) => arts.has(l.articuloId)).map((l) => this.trazabilidad(l.id)));
  }

  async kardex(q: { articuloId?: string; depositoId?: string; desde?: string; hasta?: string }) {
    if (!q.articuloId) throw new BadRequestException('Indique el artículo');
    const db = this.tenant.db;
    const articulo = await db.articulo.findUnique({ where: { id: q.articuloId } });
    if (!articulo) throw new BadRequestException('Artículo inexistente');
    const desde = fechaQuery(q.desde);
    const hasta = fechaQuery(q.hasta);
    const depositoId = q.depositoId || undefined;
    // E62: con el costo por depósito, el kardex del depósito tiene saldo de valor
    const porDep = await this.config.porDeposito(db);
    // Con filtro de depósito, los movimientos de solo importe no cuentan
    const where = { articuloId: q.articuloId, ...(depositoId ? { depositoId } : {}) };
    const previo = desde ? await db.movimientoStock.aggregate({ where: { ...where, fecha: { lt: desde } }, _sum: { cantidad: true, importe: true } }) : null;
    const movs = await db.movimientoStock.findMany({ where: { ...where, fecha: { gte: desde, lte: hasta } }, orderBy: [{ fecha: 'asc' }, { creadoEn: 'asc' }, { id: 'asc' }] });
    const docs = await this.documentos(db, movs);
    const codigosLote = new Map((await db.lote.findMany({ where: { id: { in: movs.map((m) => m.loteId).filter((x): x is string => !!x) } } })).map((l) => [l.id, l.codigo]));
    let cantidad: Dec = new D(previo?._sum.cantidad ?? 0);
    let valor: Dec = new D(previo?._sum.importe ?? 0);
    const saldoInicial = { cantidad: cantidad.toString(), valor: valor.toFixed(2) };
    return {
      articulo: { id: articulo.id, codigo: articulo.codigo, descripcion: articulo.descripcion, unidad: articulo.unidad },
      saldoInicial: depositoId && !porDep ? { cantidad: saldoInicial.cantidad, valor: null } : saldoInicial,
      movimientos: movs.map((m) => {
        const q0 = new D(m.cantidad);
        cantidad = cantidad.plus(q0);
        valor = valor.plus(m.importe);
        return {
          id: m.id, fecha: m.fecha.toISOString().slice(0, 10), tipo: m.tipo, documento: docs.get(m.origenId) ?? m.origenTipo, anulacion: !!m.anulaAId, lote: m.loteId ? (codigosLote.get(m.loteId) ?? null) : null,
          entrada: q0.gt(0) ? q0.toString() : null, salida: q0.lt(0) ? q0.neg().toString() : null, saldoCantidad: cantidad.toString(),
          costoUnitario: new D(m.costoUnitario).toString(), importe: new D(m.importe).toFixed(2), saldoValor: depositoId && !porDep ? null : valor.toFixed(2),
        };
      }),
    };
  }

  async valuacion(q: { fecha?: string }) {
    const db = this.tenant.db;
    const fecha = fechaQuery(q.fecha, true)!;
    const g = await db.movimientoStock.groupBy({ by: ['articuloId'], where: { fecha: { lte: fecha } }, _sum: { cantidad: true, importe: true } });
    const articulos = new Map((await db.articulo.findMany({ where: { id: { in: g.map((x) => x.articuloId) } } })).map((a) => [a.id, a]));
    const filas = g.map((x) => ({ articuloId: x.articuloId, codigo: articulos.get(x.articuloId)!.codigo, descripcion: articulos.get(x.articuloId)!.descripcion, cantidad: new D(x._sum.cantidad ?? 0).toString(), valor: new D(x._sum.importe ?? 0).toFixed(2) }))
      .filter((f) => !new D(f.cantidad).isZero() || !new D(f.valor).isZero())
      .sort((a, b) => a.codigo.localeCompare(b.codigo));
    const total = filas.reduce((s, f) => s.plus(f.valor), cero);
    let mayor = cero;
    let ajusteInflacion = cero;
    try {
      const ej = await ejercicioDe(db, fecha);
      const merc = await this.conceptos.cuenta(db, 'MERCADERIAS');
      // El ajuste por inflación reexpresa Mercaderías en el Mayor pero no en el kardex: se muestra aparte.
      // Se toma todo lo acumulado (también lo de ejercicios anteriores, que llega con la apertura) y sus anulaciones.
      const s = (await saldosPorCuenta(db, { ejercicioId: ej.id, hasta: fecha, excluirTipos: ['CIERRE'] })).get(merc);
      const aj = await db.asientoRenglon.aggregate({ where: { cuentaContableId: merc, asiento: { fecha: { lte: fecha }, origenTipo: 'AJUSTE_INFLACION' } }, _sum: { debe: true, haber: true } });
      ajusteInflacion = new D(aj._sum.debe ?? 0).minus(aj._sum.haber ?? 0);
      mayor = (s ? s.debe.minus(s.haber) : cero).minus(ajusteInflacion);
    } catch (e) {
      if (!(e instanceof BadRequestException)) throw e;
    }
    // E62: apertura por depósito (los movimientos sin depósito, en una fila aparte); E64: solo con el costo por depósito
    const porDeposito = !(await this.config.porDeposito(db)) ? [] : await db.movimientoStock.groupBy({ by: ['depositoId'], where: { fecha: { lte: fecha } }, _sum: { importe: true } });
    const nombres = new Map((await db.deposito.findMany()).map((d) => [d.id, d.nombre]));
    const depositos = porDeposito.filter((x) => !new D(x._sum.importe ?? 0).isZero())
      .map((x) => ({ depositoId: x.depositoId, deposito: x.depositoId ? (nombres.get(x.depositoId) ?? '') : 'Sin depósito', valor: new D(x._sum.importe ?? 0).toFixed(2) }))
      .sort((a, b) => (a.depositoId ? 0 : 1) - (b.depositoId ? 0 : 1) || a.deposito.localeCompare(b.deposito));
    return { fecha: fecha.toISOString().slice(0, 10), filas, total: total.toFixed(2), mayor: mayor.toFixed(2), control: total.minus(mayor).toFixed(2), ajusteInflacion: ajusteInflacion.toFixed(2), depositos };
  }
}
