import { periodoAnioAntes, unAnioAntes } from './fechas';
import { BadRequestException, Injectable } from '@nestjs/common';
import type { CuentaContable, Ejercicio } from '@prisma/client';
import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { fechaQuery } from '../../compras/consultas/consultas.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { arbolSaldos, D, Dec, ejercicioDe, ejercicioDelRango, saldosPorCuenta } from '../consultas/saldos';
import { claveMes, indicesPara, mesDe } from '../../indices-inflacion/indices';
import { evolucionPn, flujoEfectivo } from './evolucion-flujo';

const hoy = () => new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
export interface FilaEstado { codigo: string; nombre: string; nivel: number; importe: string; importeAnterior?: string }
export interface Bloque { total: string; filas: FilaEstado[] }

/** Signo de presentación: activo y gastos con saldo deudor positivo; pasivo, PN e ingresos con saldo acreedor positivo. */
const deudora = (tipo: string) => tipo === 'ACTIVO' || tipo === 'RESULTADO_NEGATIVO';

const por = (k: Dec) => (v: string) => new D(v).times(k).toFixed(2);
/** Multiplica los importes de un bloque por el coeficiente (2 decimales). */
const reexpresarBloque = (b: Bloque, k: Dec): Bloque => ({ total: por(k)(b.total), filas: b.filas.map((f) => ({ ...f, importe: por(k)(f.importe) })) });

@Injectable()
export class EstadosService {
  constructor(private readonly tenant: TenantPrisma) {}

  /** Saldo presentado por cuenta (todas las imputables con saldo) y filas por tipo hasta `nivel`. */
  private async saldos(tx: TxEmpresa, ej: Ejercicio, desde: Date | undefined, hasta: Date, excluir: ('CIERRE' | 'REFUNDICION')[]) {
    const s = await saldosPorCuenta(tx, { ejercicioId: ej.id, desde, hasta, excluirTipos: excluir });
    const cuentas = await tx.cuentaContable.findMany();
    return { s, cuentas };
  }

  private bloque(cuentas: CuentaContable[], s: Awaited<ReturnType<typeof saldosPorCuenta>>, tipo: string, nivel: number): Bloque {
    const del = cuentas.filter((c) => c.tipo === tipo);
    const signo = (debe: string, haber: string) => (deudora(tipo) ? new D(debe).minus(haber) : new D(haber).minus(debe));
    const filas = arbolSaldos(del, s, nivel).map((f) => ({ codigo: f.codigo, nombre: f.nombre, nivel: f.nivel, importe: signo(f.debe, f.haber).toString() }));
    const total = arbolSaldos(del, s).filter((f) => f.imputable).reduce((t, f) => t.plus(signo(f.debe, f.haber)), new D(0));
    return { total: total.toString(), filas };
  }

  /** Neto de resultados (positivo = ganancia) en los saldos. */
  private resultadoNeto(cuentas: CuentaContable[], s: Awaited<ReturnType<typeof saldosPorCuenta>>): Dec {
    let r = new D(0);
    for (const c of cuentas) if (c.tipo === 'RESULTADO_POSITIVO' || c.tipo === 'RESULTADO_NEGATIVO') {
      const x = s.get(c.id);
      if (x) r = r.plus(x.haber).minus(x.debe);
    }
    return r;
  }

  private async situacionA(tx: TxEmpresa, fecha: Date, nivel: number) {
    const ej = await ejercicioDe(tx, fecha);
    const { s, cuentas } = await this.saldos(tx, ej, undefined, fecha, ['CIERRE']);
    const activo = this.bloque(cuentas, s, 'ACTIVO', nivel);
    const pasivo = this.bloque(cuentas, s, 'PASIVO', nivel);
    const pn = this.bloque(cuentas, s, 'PATRIMONIO_NETO', nivel);
    const enCurso = this.resultadoNeto(cuentas, s);
    const totalPn = new D(pn.total).plus(enCurso);
    return {
      ej, fecha, activo, pasivo, patrimonioNeto: { ...pn, total: totalPn.toString() },
      resultadoEnCurso: enCurso.isZero() ? null : enCurso.toString(),
      control: new D(activo.total).minus(new D(pasivo.total).plus(totalPn)).toString(),
    };
  }

  /** Coeficiente de reexpresión I(actual) / I(comparativo), con 400 si falta algún índice. */
  private async coeficiente(tx: TxEmpresa, actual: Date, comparativa: Date): Promise<Dec> {
    const [a, c] = [mesDe(actual), mesDe(comparativa)];
    const i = await indicesPara(tx, [a, c]);
    return i.get(claveMes(a))!.div(i.get(claveMes(c))!);
  }

  async situacion(q: { fecha?: string; nivel?: string; comparativoReexpresado?: string }) {
    const db = this.tenant.db;
    const nivel = q.nivel ? Number(q.nivel) : 3;
    if (!Number.isInteger(nivel) || nivel < 1) throw new BadRequestException('Nivel inválido');
    let fecha = fechaQuery(q.fecha);
    if (!fecha) fecha = (await db.ejercicio.findFirst({ where: { estado: 'CERRADO' }, orderBy: { numero: 'desc' } }))?.hasta ?? hoy();
    const actual = await this.situacionA(db, fecha, nivel);
    const anterior = await db.ejercicio.findFirst({ where: { numero: actual.ej.numero - 1 } });
    let comparativo = null;
    if (anterior) {
      let a = await this.situacionA(db, anterior.hasta, nivel);
      const k = q.comparativoReexpresado === 'true' ? await this.coeficiente(db, fecha, anterior.hasta) : null;
      if (k) a = { ...a, activo: reexpresarBloque(a.activo, k), pasivo: reexpresarBloque(a.pasivo, k), patrimonioNeto: reexpresarBloque(a.patrimonioNeto, k) };
      const previo = (b: Bloque, x: Bloque) => b.filas.forEach((f) => (f.importeAnterior = x.filas.find((y) => y.codigo === f.codigo)?.importe ?? '0'));
      previo(actual.activo, a.activo);
      previo(actual.pasivo, a.pasivo);
      previo(actual.patrimonioNeto, a.patrimonioNeto);
      comparativo = { fecha: anterior.hasta, activo: a.activo.total, pasivo: a.pasivo.total, patrimonioNeto: a.patrimonioNeto.total, ...(k ? { coeficiente: k.toFixed(6) } : {}) };
    }
    const { ej, ...resto } = actual;
    return { ...resto, ejercicio: { id: ej.id, numero: ej.numero }, comparativo };
  }

  private async resultadosEn(tx: TxEmpresa, ej: Ejercicio, desde: Date, hasta: Date, nivel: number) {
    const { s, cuentas } = await this.saldos(tx, ej, desde, hasta, ['CIERRE', 'REFUNDICION']);
    const positivos = this.bloque(cuentas, s, 'RESULTADO_POSITIVO', nivel);
    const negativos = this.bloque(cuentas, s, 'RESULTADO_NEGATIVO', nivel);
    return { positivos, negativos, resultado: new D(positivos.total).minus(negativos.total).toString() };
  }

  async resultados(q: { desde?: string; hasta?: string; nivel?: string; comparativoReexpresado?: string }) {
    const db = this.tenant.db;
    const nivel = q.nivel ? Number(q.nivel) : 3;
    if (!Number.isInteger(nivel) || nivel < 1) throw new BadRequestException('Nivel inválido');
    const ej = await ejercicioDelRango(db, fechaQuery(q.desde), fechaQuery(q.hasta), hoy());
    const desde = fechaQuery(q.desde) ?? ej.desde;
    const hasta = fechaQuery(q.hasta) ?? ej.hasta;
    const actual = await this.resultadosEn(db, ej, desde, hasta, nivel);
    const anterior = await db.ejercicio.findFirst({ where: { numero: ej.numero - 1 } });
    let comparativo: (Awaited<ReturnType<EstadosService['resultadosEn']>> & { coeficiente?: string }) | null =
      anterior ? await (async () => { const p = periodoAnioAntes(desde, hasta); return this.resultadosEn(db, anterior, p.desde, p.hasta, nivel); })() : null;
    if (comparativo && q.comparativoReexpresado === 'true') {
      const k = await this.coeficiente(db, hasta, unAnioAntes(hasta));
      comparativo = {
        positivos: reexpresarBloque(comparativo.positivos, k), negativos: reexpresarBloque(comparativo.negativos, k),
        resultado: por(k)(comparativo.resultado), coeficiente: k.toFixed(6),
      };
    }
    return { ejercicio: { id: ej.id, numero: ej.numero }, desde, hasta, ...actual, comparativo };
  }

  private async rango(q: { desde?: string; hasta?: string }) {
    const db = this.tenant.db;
    const ej = await ejercicioDelRango(db, fechaQuery(q.desde), fechaQuery(q.hasta), hoy());
    return { db, ej, desde: fechaQuery(q.desde) ?? ej.desde, hasta: fechaQuery(q.hasta) ?? ej.hasta };
  }

  /** Estado de evolución del patrimonio neto del período, con control contra la situación patrimonial. */
  async evolucionPn(q: { desde?: string; hasta?: string }) {
    const { db, ej, desde, hasta } = await this.rango(q);
    const e = await evolucionPn(db, ej, desde, hasta);
    const sit = await this.situacionA(db, hasta, 99);
    const { totalCierre, ...resto } = e;
    return { ejercicio: { id: ej.id, numero: ej.numero }, desde, hasta, ...resto, control: new D(totalCierre).minus(sit.patrimonioNeto.total).toString() };
  }

  /** Estado de flujo de efectivo del período (método directo por contrapartida). */
  async flujoEfectivo(q: { desde?: string; hasta?: string; rubroEfectivo?: string }) {
    const { db, ej, desde, hasta } = await this.rango(q);
    const f = await flujoEfectivo(db, ej, desde, hasta, q.rubroEfectivo?.trim() || '1.1.01');
    return { ejercicio: { id: ej.id, numero: ej.numero }, desde, hasta, ...f };
  }

  /** Anexo de gastos: cada cuenta de resultado negativo en la columna de su función, con control contra el estado de resultados. */
  async anexoGastos(q: { desde?: string; hasta?: string }) {
    const { db, ej, desde, hasta } = await this.rango(q);
    const { s, cuentas } = await this.saldos(db, ej, desde, hasta, ['CIERRE', 'REFUNDICION']);
    const totales: Record<ColumnaGasto, Dec> = Object.fromEntries(COLUMNAS_GASTO.map((c) => [c, new D(0)])) as Record<ColumnaGasto, Dec>;
    const sinFuncion = new Set<string>();
    const filas = cuentas
      .filter((c) => c.tipo === 'RESULTADO_NEGATIVO' && c.imputable && s.has(c.id))
      .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }))
      .map((c) => {
        const x = s.get(c.id)!;
        const importe = new D(x.debe).minus(x.haber);
        const col: ColumnaGasto = c.funcionGasto ?? 'SIN_CLASIFICAR';
        if (!c.funcionGasto && !importe.isZero()) sinFuncion.add(c.id);
        totales[col] = totales[col].plus(importe);
        return { codigo: c.codigo, nombre: c.nombre, importes: { [col]: importe.toString() } as Partial<Record<ColumnaGasto, string>>, total: importe.toString() };
      })
      .filter((f) => f.total !== '0');
    const total = COLUMNAS_GASTO.reduce((t, c) => t.plus(totales[c]), new D(0));
    const negativos = this.bloque(cuentas, s, 'RESULTADO_NEGATIVO', 1).total;
    return {
      ejercicio: { id: ej.id, numero: ej.numero }, desde, hasta, columnas: COLUMNAS_GASTO, filas,
      totales: Object.fromEntries(COLUMNAS_GASTO.map((c) => [c, totales[c].toString()])) as Record<ColumnaGasto, string>,
      total: total.toString(), control: total.minus(negativos).toString(),
      aviso: sinFuncion.size ? `Hay ${sinFuncion.size} cuentas de gastos sin función asignada` : null,
    };
  }
}

export const COLUMNAS_GASTO = ['COSTO', 'ADMINISTRACION', 'COMERCIALIZACION', 'FINANCIACION', 'SIN_CLASIFICAR'] as const;
export type ColumnaGasto = (typeof COLUMNAS_GASTO)[number];
export const TITULOS_GASTO: Record<ColumnaGasto, string> = { COSTO: 'Costo', ADMINISTRACION: 'Administración', COMERCIALIZACION: 'Comercialización', FINANCIACION: 'Financiación', SIN_CLASIFICAR: 'Sin clasificar' };
