import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { TramoEscala, tramoEscala } from './premios';
import { Adicional, repartir } from './reparto';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
const r2 = (x: Dec) => x.toDecimalPlaces(2, D.ROUND_HALF_UP);

export type TipoRenglon = 'COBRO' | 'ANULACION' | 'RECHAZO' | 'FACTURA' | 'NOTA_CREDITO' | 'ESCALA' | 'OBJETIVO';
export interface RenglonComision {
  vendedorId: string; tipo: TipoRenglon; aplicacionId: string | null; comprobanteId: string | null; chequeId: string | null; periodo?: number;
  fecha: string; cliente: string; comprobante: string; cobro: string; cobrado: Dec; neto: Dec; porcentaje: Dec; comision: Dec;
}

/** Fin del mes (fecha UTC). */
export function finDeMes(anio: number, mes: number) {
  if (!Number.isInteger(anio) || !Number.isInteger(mes) || mes < 1 || mes > 12 || anio < 2000) throw new BadRequestException('Indique el mes (año y mes)');
  return new Date(Date.UTC(anio, mes, 0));
}

/**
 * Comisiones pendientes hasta el fin de un mes (spec E24 §5). Se calculan desde las aplicaciones de cobro, sin tocar
 * recibos ni aplicaciones: cobros sobre comprobantes con vendedor, ajustes por aplicaciones liquidadas que se anularon
 * y ajustes por cheques rechazados.
 */
@Injectable()
export class ComisionesCalculoService {
  constructor(private readonly tenant: TenantPrisma) {}

  async pendientes(tx: TxEmpresa, anio: number, mes: number): Promise<RenglonComision[]> {
    const fin = finDeMes(anio, mes);
    const empresaId = this.tenant.empresaId;
    // Candidatas, acotadas en SQL (no se recorre toda la historia): (a) cobros no anulados sin renglón COBRO vigente,
    // (b) aplicaciones anuladas con COBRO vigente y sin ANULACION, (c) cobros de ingresos con un cheque rechazado
    // hasta el fin de mes. Siempre sobre comprobantes con vendedor y créditos que son cobros (recibos o ingresos).
    const candidatas = await tx.$queryRawUnsafe<{ id: string }[]>(`
      SELECT a.id FROM "AplicacionCobro" a
      JOIN "MovimientoCuentaCorriente" d ON d.id = a."debitoMovId" AND d."origenTipo" = 'VENTA'
      JOIN "ComprobanteVenta" c ON c.id = d."origenId" AND c."vendedorId" IS NOT NULL AND c.estado = 'AUTORIZADO' AND c.tipo <> 'NOTA_CREDITO'
        AND COALESCE(c."comisionMomento"::text, 'COBRADO') = 'COBRADO'
      JOIN "MovimientoCuentaCorriente" cr ON cr.id = a."creditoMovId" AND cr."origenTipo" IN ('RECIBO', 'COBRO')
      LEFT JOIN "Recibo" r ON cr."origenTipo" = 'RECIBO' AND r.id = cr."origenId"
      WHERE a."empresaId" = $1::uuid AND (
        (NOT a.anulada AND a.fecha <= $2::date
          AND (SELECT count(*) FROM "LiquidacionComisionesRenglon" x WHERE x."aplicacionId" = a.id AND x.tipo = 'COBRO' AND NOT x.anulado) < 1 + jsonb_array_length(c."vendedoresAdicionales"))
        OR (a.anulada AND EXISTS (SELECT 1 FROM "LiquidacionComisionesRenglon" x WHERE x."aplicacionId" = a.id AND x.tipo = 'COBRO' AND NOT x.anulado)
          AND (SELECT count(*) FROM "LiquidacionComisionesRenglon" x WHERE x."aplicacionId" = a.id AND x.tipo = 'ANULACION' AND NOT x.anulado)
            < (SELECT count(*) FROM "LiquidacionComisionesRenglon" x WHERE x."aplicacionId" = a.id AND x.tipo = 'COBRO' AND NOT x.anulado))
        OR (NOT a.anulada AND EXISTS (SELECT 1 FROM "ChequeTercero" ch WHERE ch."empresaId" = $1::uuid AND ch."fechaRechazo" IS NOT NULL AND ch."fechaRechazo" <= $2::date
          AND ch."ingresoId" = CASE WHEN cr."origenTipo" = 'COBRO' THEN cr."origenId" ELSE r."ingresoId" END))
      )`, empresaId, fin);
    const facturados = [...(await this.facturados(tx, fin, empresaId)), ...(await this.premios(tx, anio, mes))];
    if (!candidatas.length) return facturados;
    const aplicaciones = await tx.aplicacionCobro.findMany({ where: { id: { in: candidatas.map((x) => x.id) } }, orderBy: [{ fecha: 'asc' }, { numero: 'asc' }, { id: 'asc' }] });
    const movs = new Map((await tx.movimientoCuentaCorriente.findMany({ where: { id: { in: [...new Set(aplicaciones.flatMap((a) => [a.debitoMovId, a.creditoMovId]))] } }, select: { id: true, origenTipo: true, origenId: true } })).map((m) => [m.id, m]));
    const comprobantes = new Map((await tx.comprobanteVenta.findMany({ where: { id: { in: [...new Set(aplicaciones.map((a) => movs.get(a.debitoMovId)!.origenId))] } } })).map((c) => [c.id, c]));
    const compDe = (a: { debitoMovId: string }) => comprobantes.get(movs.get(a.debitoMovId)!.origenId)!;
    // Renglones vigentes de estas aplicaciones, por tipo, aplicación, cheque y vendedor (E110: uno por vendedor)
    const vigentes = await tx.liquidacionComisionesRenglon.findMany({ where: { anulado: false, aplicacionId: { in: aplicaciones.map((a) => a.id) } } });
    const clave = (tipo: string, aplicacionId: string, chequeId: string | null, vendedorId: string) => `${tipo}|${aplicacionId}|${tipo === 'RECHAZO' ? chequeId ?? '' : ''}|${vendedorId}`;
    const indice = new Map(vigentes.map((r) => [clave(r.tipo, r.aplicacionId!, r.chequeId, r.vendedorId), r]));
    const ya = (tipo: TipoRenglon, aplicacionId: string, chequeId: string | null, vendedorId: string) => indice.has(clave(tipo, aplicacionId, chequeId, vendedorId));
    /** Reparte el renglón entre los vendedores del comprobante y deja solo los que no tienen renglón vigente. */
    const emitir = (r: RenglonComision) => repartir(r, compDe({ debitoMovId: aplicaciones.find((a) => a.id === r.aplicacionId)!.debitoMovId }).vendedoresAdicionales as unknown as Adicional[])
      .filter((x) => !ya(x.tipo, x.aplicacionId!, x.chequeId, x.vendedorId));

    const clientes = new Map((await tx.tercero.findMany({ where: { id: { in: [...new Set([...comprobantes.values()].map((c) => c.terceroId))] } }, select: { id: true, razonSocial: true } })).map((t) => [t.id, t.razonSocial]));
    const reciboIds = aplicaciones.flatMap((a) => { const m = movs.get(a.creditoMovId)!; return m.origenTipo === 'RECIBO' ? [m.origenId] : []; });
    const recibos = new Map((reciboIds.length ? await tx.recibo.findMany({ where: { id: { in: [...new Set(reciboIds)] } } }) : []).map((r) => [r.id, r]));
    const nombreComp = (c: { tipo: string; letra: string; puntoVenta: number; numero: number | null }) => `${c.tipo === 'FACTURA' ? 'FC' : 'ND'} ${c.letra} ${String(c.puntoVenta).padStart(4, '0')}-${String(c.numero ?? 0).padStart(8, '0')}`;
    const nombreCobro = (creditoMovId: string) => {
      const m = movs.get(creditoMovId)!;
      const r = m.origenTipo === 'RECIBO' ? recibos.get(m.origenId) : null;
      return r ? `Recibo ${String(r.puntoVenta).padStart(4, '0')}-${String(r.numero).padStart(8, '0')}` : 'Cobro de Tesorería';
    };
    /** Comisión de una aplicación: neto proporcional a lo cobrado (en pesos) por el porcentaje copiado. */
    const calcular = (a: (typeof aplicaciones)[number]) => {
      const c = compDe(a);
      const netoComp = c.netoGravado.plus(c.noGravado).plus(c.exento);
      const neto = c.total.isZero() ? new D(0) : r2(a.importePesosDebito.times(netoComp).div(c.total));
      // E107: con comisión guardada al autorizar, proporcional a lo cobrado; el porcentaje es el efectivo sobre el neto
      if (c.comisionImporte !== null && !c.total.isZero()) {
        const comision = r2(a.importePesosDebito.times(c.comisionImporte).div(c.total));
        const pctEf = netoComp.isZero() ? new D(0) : c.comisionImporte.times(100).div(netoComp).toDecimalPlaces(2, D.ROUND_HALF_UP);
        return { c, cobrado: a.importePesosDebito, neto, pct: pctEf, comision };
      }
      const pct = c.comisionPct ?? new D(0);
      return { c, cobrado: a.importePesosDebito, neto, pct, comision: r2(neto.times(pct).div(100)) };
    };
    const renglon = (a: (typeof aplicaciones)[number], tipo: TipoRenglon, comision: Dec, chequeId: string | null = null, fecha = a.fecha): RenglonComision => {
      const k = calcular(a);
      return {
        vendedorId: k.c.vendedorId!, tipo, aplicacionId: a.id, comprobanteId: k.c.id, chequeId, fecha: fecha.toISOString().slice(0, 10), cliente: clientes.get(k.c.terceroId) ?? '',
        comprobante: nombreComp(k.c), cobro: nombreCobro(a.creditoMovId), cobrado: tipo === 'COBRO' ? k.cobrado : k.cobrado.neg(), neto: tipo === 'COBRO' ? k.neto : k.neto.neg(), porcentaje: k.pct, comision,
      };
    };

    const salida: RenglonComision[] = [];
    for (const a of aplicaciones) if (!a.anulada && a.fecha <= fin) salida.push(...emitir(renglon(a, 'COBRO', calcular(a).comision)));
    // Aplicaciones liquidadas que después se anularon: a cada vendedor se le descuenta lo que quedó pagado neto (su cobro
    // menos sus rechazos ya descontados), para no descontar dos veces
    for (const a of aplicaciones) {
      if (!a.anulada) continue;
      for (const pagado of vigentes.filter((r) => r.tipo === 'COBRO' && r.aplicacionId === a.id)) {
        if (ya('ANULACION', a.id, null, pagado.vendedorId)) continue;
        const rechazos = vigentes.filter((r) => r.tipo === 'RECHAZO' && r.aplicacionId === a.id && r.vendedorId === pagado.vendedorId).reduce((s2, r) => s2.plus(r.comision), new D(0));
        salida.push({ ...renglon(a, 'ANULACION', pagado.comision.plus(rechazos).neg()), vendedorId: pagado.vendedorId, cobrado: pagado.cobrado.neg(), neto: pagado.neto.neg(), porcentaje: pagado.porcentaje });
      }
    }
    // Cheques rechazados: la parte proporcional de la comisión del cobro que los recibió
    const ingresoDe = (creditoMovId: string) => {
      const m = movs.get(creditoMovId)!;
      return m.origenTipo === 'COBRO' ? m.origenId : recibos.get(m.origenId)?.ingresoId ?? null;
    };
    const porIngreso = new Map<string, (typeof aplicaciones)[number][]>();
    for (const a of aplicaciones) {
      const ing = a.anulada ? null : ingresoDe(a.creditoMovId);
      if (ing) porIngreso.set(ing, [...(porIngreso.get(ing) ?? []), a]);
    }
    const ingresoIds = [...porIngreso.keys()];
    const rechazados = ingresoIds.length ? await tx.chequeTercero.findMany({ where: { ingresoId: { in: ingresoIds }, fechaRechazo: { not: null, lte: fin } } }) : [];
    if (rechazados.length) {
      const ids = [...new Set(rechazados.map((c) => c.ingresoId))];
      const [efectivo, cheques, transf, cupones] = await Promise.all([
        tx.ingresoValoresEfectivo.findMany({ where: { ingresoId: { in: ids } } }), tx.chequeTercero.findMany({ where: { ingresoId: { in: ids } } }),
        tx.transferenciaRecibida.findMany({ where: { ingresoId: { in: ids } } }), tx.cuponTarjeta.findMany({ where: { ingresoId: { in: ids } } }),
      ]);
      const totales = new Map<string, Dec>();
      for (const x of [...efectivo, ...cheques, ...transf, ...cupones]) totales.set(x.ingresoId, (totales.get(x.ingresoId) ?? new D(0)).plus(x.importe));
      for (const ch of rechazados) {
        const tot = totales.get(ch.ingresoId) ?? new D(0);
        if (tot.isZero()) continue;
        for (const a of porIngreso.get(ch.ingresoId) ?? []) {
          const k = calcular(a);
          salida.push(...emitir({ ...renglon(a, 'RECHAZO', r2(k.comision.times(ch.importe).div(tot)).neg(), ch.id, ch.fechaRechazo!), cobrado: ch.importe.neg(), neto: r2(k.neto.times(ch.importe).div(tot)).neg() }));
        }
      }
    }
    return [...facturados, ...salida];
  }

  /**
   * Comisiones al facturar (E108): facturas y ND autorizadas hasta el fin de mes con momento FACTURADO y sin renglón vigente,
   * y NC de esos comprobantes, que descuentan el neto por el porcentaje efectivo del asociado. En pesos, a la cotización del comprobante.
   */
  private async facturados(tx: TxEmpresa, fin: Date, empresaId: string): Promise<RenglonComision[]> {
    // Solo los pendientes, filtrados en SQL: los ya liquidados se acumulan mes a mes y no hace falta traerlos
    const ids = await tx.$queryRawUnsafe<{ id: string }[]>(`
      SELECT c.id FROM "ComprobanteVenta" c
      WHERE c."empresaId" = $1::uuid AND c."estado" = 'AUTORIZADO' AND c."comisionMomento" = 'FACTURADO' AND c."vendedorId" IS NOT NULL AND c."fecha" <= $2::date
        AND (SELECT count(*) FROM "LiquidacionComisionesRenglon" x WHERE x."comprobanteId" = c.id AND x."tipo" IN ('FACTURA', 'NOTA_CREDITO') AND NOT x."anulado") < 1 + jsonb_array_length(c."vendedoresAdicionales")`, empresaId, fin);
    if (!ids.length) return [];
    const pendientes = await tx.comprobanteVenta.findMany({ where: { id: { in: ids.map((x) => x.id) } }, orderBy: [{ fecha: 'asc' }, { numero: 'asc' }] });
    const yaLiquidados = new Set((await tx.liquidacionComisionesRenglon.findMany({ where: { anulado: false, tipo: { in: ['FACTURA', 'NOTA_CREDITO'] }, comprobanteId: { in: pendientes.map((c) => c.id) } }, select: { comprobanteId: true, vendedorId: true } })).map((r) => `${r.comprobanteId}|${r.vendedorId}`));
    const asociados = new Map((await tx.comprobanteVenta.findMany({ where: { id: { in: pendientes.flatMap((c) => (c.tipo === 'NOTA_CREDITO' && c.comprobanteAsociadoId ? [c.comprobanteAsociadoId] : [])) } } })).map((c) => [c.id, c]));
    const clientes = new Map((await tx.tercero.findMany({ where: { id: { in: [...new Set(pendientes.map((c) => c.terceroId))] } }, select: { id: true, razonSocial: true } })).map((t) => [t.id, t.razonSocial]));
    const nombre = (c: { tipo: string; letra: string; puntoVenta: number; numero: number | null }) => `${c.tipo === 'FACTURA' ? 'FC' : c.tipo === 'NOTA_DEBITO' ? 'ND' : 'NC'} ${c.letra} ${String(c.puntoVenta).padStart(4, '0')}-${String(c.numero ?? 0).padStart(8, '0')}`;
    const netoDe = (c: { netoGravado: Dec; noGravado: Dec; exento: Dec }) => c.netoGravado.plus(c.noGravado).plus(c.exento);
    /** Porcentaje efectivo de un comprobante: su comisión sobre su neto (o el porcentaje copiado, si es anterior a E107). */
    const pctDe = (c: { comisionImporte: Dec | null; comisionPct: Dec | null; netoGravado: Dec; noGravado: Dec; exento: Dec }) =>
      c.comisionImporte !== null ? (netoDe(c).isZero() ? new D(0) : c.comisionImporte.times(100).div(netoDe(c))) : (c.comisionPct ?? new D(0));
    return pendientes.flatMap((c) => {
      const esNc = c.tipo === 'NOTA_CREDITO';
      const neto = r2(netoDe(c).times(c.cotizacion));
      const base = esNc ? asociados.get(c.comprobanteAsociadoId ?? '') ?? c : c;
      const pct = pctDe(base);
      const comision = esNc ? r2(neto.times(pct).div(100)).neg() : r2((c.comisionImporte ?? r2(netoDe(c).times(pct).div(100))).times(c.cotizacion));
      const total = r2(c.total.times(c.cotizacion));
      const r: RenglonComision = {
        vendedorId: c.vendedorId!, tipo: esNc ? 'NOTA_CREDITO' : 'FACTURA', aplicacionId: null, comprobanteId: c.id, chequeId: null, fecha: c.fecha.toISOString().slice(0, 10),
        cliente: clientes.get(c.terceroId) ?? '', comprobante: nombre(c), cobro: '', cobrado: esNc ? total.neg() : total, neto: esNc ? neto.neg() : neto,
        porcentaje: pct.toDecimalPlaces(2, D.ROUND_HALF_UP), comision,
      };
      return repartir(r, c.vendedoresAdicionales as unknown as Adicional[]).filter((x) => !yaLiquidados.has(`${c.id}|${x.vendedorId}`));
    });
  }

  /** Ventas del mes por vendedor (E109): neto en pesos de facturas y ND autorizadas con fecha en el mes, menos las NC. */
  async ventasDelMes(tx: TxEmpresa, anio: number, mes: number): Promise<Map<string, Dec>> {
    const fin = finDeMes(anio, mes);
    const ini = new Date(Date.UTC(anio, mes - 1, 1));
    const filas = await tx.$queryRawUnsafe<{ vendedorId: string; ventas: Dec }[]>(`
      SELECT v."vendedorId", SUM(CASE WHEN c.tipo = 'NOTA_CREDITO' THEN -1 ELSE 1 END * (c."netoGravado" + c."noGravado" + c.exento) * c.cotizacion * v.parte / 100) AS ventas
      FROM "ComprobanteVenta" c
      -- E110: el principal con 100 − la participación de los adicionales, y cada adicional con la suya
      CROSS JOIN LATERAL (
        SELECT c."vendedorId"::text AS "vendedorId", 100 - COALESCE((SELECT SUM((e->>'participacion')::numeric) FROM jsonb_array_elements(c."vendedoresAdicionales") e), 0) AS parte
        UNION ALL SELECT e->>'vendedorId', (e->>'participacion')::numeric FROM jsonb_array_elements(c."vendedoresAdicionales") e
      ) v
      WHERE c."empresaId" = $1::uuid AND c.estado = 'AUTORIZADO' AND c."vendedorId" IS NOT NULL AND c.fecha >= $2::date AND c.fecha <= $3::date
      GROUP BY v."vendedorId"`, this.tenant.empresaId, ini, fin);
    return new Map(filas.map((f) => [f.vendedorId, r2(new D(f.ventas))]));
  }

  /**
   * Premios del mes (E109): escala (porcentaje adicional del tramo alcanzado sobre las ventas del mes) y objetivo
   * (premio fijo si las ventas lo alcanzan). Solo vendedores activos y sin premio vigente del mismo tipo y período.
   */
  private async premios(tx: TxEmpresa, anio: number, mes: number): Promise<RenglonComision[]> {
    const periodo = anio * 100 + mes;
    const renglon = (vendedorId: string, tipo: 'ESCALA' | 'OBJETIVO', neto: Dec, porcentaje: Dec, comision: Dec, p = periodo): RenglonComision => {
      const a = Math.floor(p / 100);
      const m = p % 100;
      return {
        vendedorId, tipo, aplicacionId: null, comprobanteId: null, chequeId: null, periodo: p, fecha: finDeMes(a, m).toISOString().slice(0, 10), cliente: '',
        comprobante: `Período ${String(m).padStart(2, '0')}/${a}`, cobro: tipo === 'ESCALA' ? 'Escala' : 'Objetivo', cobrado: new D(0), neto, porcentaje, comision,
      };
    };
    // Premios de meses anteriores que quedaron pendientes (vendedor con total ≤ 0 en su mes) y todavía no se pagaron
    const vigentes = await tx.liquidacionComisionesRenglon.findMany({ where: { anulado: false, tipo: { in: ['ESCALA', 'OBJETIVO'] } } });
    const pagado = new Set(vigentes.filter((r) => !r.pendiente).map((r) => `${r.vendedorId}|${r.tipo}|${r.periodo}`));
    const salida: RenglonComision[] = vigentes
      .filter((r) => r.pendiente && r.periodo !== null && r.periodo < periodo && !pagado.has(`${r.vendedorId}|${r.tipo}|${r.periodo}`))
      .map((r) => renglon(r.vendedorId, r.tipo as 'ESCALA' | 'OBJETIVO', r.neto, r.porcentaje, r.comision, r.periodo!));
    const objetivos = await tx.objetivoVendedor.findMany({ where: { anio, mes } });
    const vendedores = (await tx.vendedor.findMany({ where: { activo: true } })).filter((v) => (v.escalas as unknown as TramoEscala[]).length || objetivos.some((o) => o.vendedorId === v.id));
    if (!vendedores.length) return salida;
    const ya = new Set(vigentes.filter((r) => r.periodo === periodo).map((r) => `${r.vendedorId}|${r.tipo}`));
    const ventas = await this.ventasDelMes(tx, anio, mes);
    for (const v of vendedores) {
      const total = ventas.get(v.id) ?? new D(0);
      const tramo = total.gt(0) ? tramoEscala(v.escalas as unknown as TramoEscala[], total) : null;
      if (tramo && !ya.has(`${v.id}|ESCALA`)) {
        const comision = r2(total.times(tramo.porcentaje).div(100));
        if (comision.gt(0)) salida.push(renglon(v.id, 'ESCALA', total, new D(tramo.porcentaje), comision));
      }
      const o = objetivos.find((x) => x.vendedorId === v.id);
      if (o && total.gte(o.monto) && !ya.has(`${v.id}|OBJETIVO`)) salida.push(renglon(v.id, 'OBJETIVO', total, new D(0), o.premio));
    }
    return salida;
  }

  /** Consulta del mes (GET): pendientes agrupados por vendedor. */
  async consulta(anio: number, mes: number) {
    const rs = await this.pendientes(this.tenant.db, anio, mes);
    const ventas = await this.ventasDelMes(this.tenant.db, anio, mes);
    const vendedores = await this.tenant.db.vendedor.findMany({ where: { id: { in: [...new Set(rs.map((r) => r.vendedorId))] } } });
    const f = (x: Dec) => x.toFixed(2);
    return {
      anio, mes,
      vendedores: vendedores.map((v) => {
        const propios = rs.filter((r) => r.vendedorId === v.id);
        const comision = propios.reduce((s, r) => s.plus(r.comision), new D(0));
        return {
          vendedorId: v.id, nombre: v.nombre, tipo: v.tipo, renglones: propios.length, ventas: f(ventas.get(v.id) ?? new D(0)),
          // los premios informan las ventas del mes en el neto: no suman al neto comisionado
          neto: f(propios.filter((r) => r.tipo !== 'ESCALA' && r.tipo !== 'OBJETIVO').reduce((s, r) => s.plus(r.neto), new D(0))), comision: f(comision), liquidable: comision.gt(0),
          detalle: propios.map((r) => ({ ...r, cobrado: f(r.cobrado), neto: f(r.neto), porcentaje: f(r.porcentaje), comision: f(r.comision) })),
        };
      }).sort((a, b) => a.nombre.localeCompare(b.nombre)),
    };
  }
}
