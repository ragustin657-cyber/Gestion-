import { BadRequestException } from '@nestjs/common';
import type { CuentaContable, Ejercicio, Prisma } from '@prisma/client';
import { fechaAR } from '../../compras/comun';
import { TxEmpresa } from '../../prisma/tenant-prisma.service';
import { D, Dec, esDescendiente, nivelDe } from '../consultas/saldos';

const esResultado = (c: CuentaContable) => c.tipo === 'RESULTADO_POSITIVO' || c.tipo === 'RESULTADO_NEGATIVO';

export interface ColumnaPn { clave: string; codigo: string | null; nombre: string }
export interface FilaPn { concepto: string; importes: Record<string, string>; total: string }
export interface FilaFlujo { codigo: string; nombre: string; importe: string }
export interface Actividad { total: string; filas: FilaFlujo[] }

/** Renglones del ejercicio hasta `hasta` (sin cierre ni refundición), con datos del asiento, acotados por `filtro`. */
async function renglones(tx: TxEmpresa, ej: Ejercicio, hasta: Date, filtro: Prisma.AsientoRenglonWhereInput, asiento: Prisma.AsientoWhereInput = {}) {
  return tx.asientoRenglon.findMany({
    where: { ...filtro, asiento: { ...asiento, ejercicioId: ej.id, fecha: { lte: hasta }, tipo: { notIn: ['CIERRE', 'REFUNDICION'] } } },
    select: { cuentaContableId: true, debe: true, haber: true, asiento: { select: { id: true, numero: true, fecha: true, descripcion: true, tipo: true } } },
    orderBy: [{ asiento: { fecha: 'asc' } }, { asiento: { numero: 'asc' } }],
  });
}
type Renglon = Awaited<ReturnType<typeof renglones>>[number];
/** Inicio: antes de `desde` o asiento de apertura. */
const alInicio = (r: Renglon, desde: Date) => r.asiento.tipo === 'APERTURA' || r.asiento.fecha < desde;

/** Estado de evolución del patrimonio neto: saldos al inicio, un renglón por asiento que mueve el PN, resultado y cierre. */
export async function evolucionPn(tx: TxEmpresa, ej: Ejercicio, desde: Date, hasta: Date) {
  const cuentas = new Map((await tx.cuentaContable.findMany()).map((c) => [c.id, c]));
  // Solo interesan las cuentas de patrimonio neto y de resultados.
  const ids = [...cuentas.values()].filter((c) => c.tipo === 'PATRIMONIO_NETO' || esResultado(c)).map((c) => c.id);
  const rs = await renglones(tx, ej, hasta, { cuentaContableId: { in: ids } });
  const clave = (c: CuentaContable) => (esResultado(c) ? 'RESULTADO' : c.tipo === 'PATRIMONIO_NETO' ? c.id : null);
  const inicio = new Map<string, Dec>();
  const porAsiento = new Map<string, { concepto: string; importes: Map<string, Dec> }>();
  const resultado = new Map<string, Dec>();
  const sumar = (m: Map<string, Dec>, k: string, v: Dec) => m.set(k, (m.get(k) ?? new D(0)).plus(v));
  for (const r of rs) {
    const c = cuentas.get(r.cuentaContableId)!;
    const k = clave(c);
    if (!k) continue;
    const v = new D(r.haber).minus(r.debe);
    if (alInicio(r, desde)) sumar(inicio, k, v);
    else if (k === 'RESULTADO') sumar(resultado, k, v);
    else {
      const a = porAsiento.get(r.asiento.id) ?? { concepto: `${fechaAR(r.asiento.fecha)} - ${r.asiento.descripcion} (asiento ${r.asiento.numero})`, importes: new Map() };
      sumar(a.importes, k, v);
      porAsiento.set(r.asiento.id, a);
    }
  }
  const usadas = new Set<string>([...inicio.keys(), ...[...porAsiento.values()].flatMap((a) => [...a.importes.keys()]), ...resultado.keys()]);
  const columnas: ColumnaPn[] = [...cuentas.values()]
    .filter((c) => c.tipo === 'PATRIMONIO_NETO' && usadas.has(c.id))
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }))
    .map((c) => ({ clave: c.id, codigo: c.codigo, nombre: c.nombre }));
  columnas.push({ clave: 'RESULTADO', codigo: null, nombre: 'Resultado del ejercicio' });
  const cierre = new Map<string, Dec>();
  const fila = (concepto: string, m: Map<string, Dec>): FilaPn => {
    const importes: Record<string, string> = {};
    let total = new D(0);
    for (const col of columnas) {
      const v = m.get(col.clave) ?? new D(0);
      importes[col.clave] = v.toString();
      total = total.plus(v);
      sumar(cierre, col.clave, v);
    }
    return { concepto, importes, total: total.toString() };
  };
  const filas = [
    fila('Saldos al inicio', inicio),
    ...[...porAsiento.values()].filter((a) => [...a.importes.values()].some((v) => !v.isZero())).map((a) => fila(a.concepto, a.importes)),
    fila('Resultado del período', resultado),
  ];
  const final = new Map(cierre);
  const filaCierre = { concepto: 'Saldos al cierre', importes: Object.fromEntries(columnas.map((c) => [c.clave, (final.get(c.clave) ?? new D(0)).toString()])), total: columnas.reduce((t, c) => t.plus(final.get(c.clave) ?? 0), new D(0)).toString() };
  return { columnas, filas: [...filas, filaCierre], totalCierre: filaCierre.total };
}

/** Estado de flujo de efectivo, método directo por contrapartida. */
export async function flujoEfectivo(tx: TxEmpresa, ej: Ejercicio, desde: Date, hasta: Date, rubroEfectivo: string) {
  const todas = await tx.cuentaContable.findMany();
  if (!todas.some((c) => c.codigo === rubroEfectivo && c.tipo === 'ACTIVO')) throw new BadRequestException('Rubro de efectivo inexistente');
  const cuentas = new Map(todas.map((c) => [c.id, c]));
  const porCodigo = new Map(todas.map((c) => [c.codigo, c]));
  const efectivo = new Set(todas.filter((c) => c.tipo === 'ACTIVO' && esDescendiente(c.codigo, rubroEfectivo)).map((c) => c.id));
  // Solo los asientos que mueven efectivo: el resto no genera flujo ni cambia los saldos de efectivo.
  const rs = await renglones(tx, ej, hasta, {}, { renglones: { some: { cuentaContableId: { in: [...efectivo] } } } });
  let inicio = new D(0);
  let cierre = new D(0);
  const asientos = new Map<string, Renglon[]>();
  for (const r of rs) {
    const neto = new D(r.debe).minus(r.haber);
    if (efectivo.has(r.cuentaContableId)) {
      cierre = cierre.plus(neto);
      if (alInicio(r, desde)) inicio = inicio.plus(neto);
    }
    if (!alInicio(r, desde)) {
      const lista = asientos.get(r.asiento.id);
      if (lista) lista.push(r);
      else asientos.set(r.asiento.id, [r]);
    }
  }
  const actividad = (c: CuentaContable) =>
    c.tipo === 'ACTIVO' && esDescendiente(c.codigo, '1.2') ? 'inversion'
      : c.tipo === 'PATRIMONIO_NETO' || (c.tipo === 'PASIVO' && esDescendiente(c.codigo, '2.2')) ? 'financiacion' : 'operativas';
  const grupo = (c: CuentaContable) => {
    if (nivelDe(c.codigo) <= 3) return c;
    const codigo = c.codigo.split('.').slice(0, 3).join('.');
    return porCodigo.get(codigo) ?? c;
  };
  const acum = { operativas: new Map<string, Dec>(), inversion: new Map<string, Dec>(), financiacion: new Map<string, Dec>() };
  for (const rr of asientos.values()) {
    const netos = new Map<string, Dec>();
    let e = new D(0);
    for (const r of rr) {
      const n = new D(r.debe).minus(r.haber);
      if (efectivo.has(r.cuentaContableId)) e = e.plus(n);
      else netos.set(r.cuentaContableId, (netos.get(r.cuentaContableId) ?? new D(0)).plus(n));
    }
    if (e.isZero()) continue;
    const contra = [...netos].filter(([, n]) => n.isNeg() !== e.isNeg() && !n.isZero()).sort((a, b) => b[1].abs().cmp(a[1].abs()));
    const base = contra.reduce((t, [, n]) => t.plus(n.abs()), new D(0));
    if (base.isZero()) continue;
    let asignado = new D(0);
    contra.forEach(([id, n], i) => {
      const parte = i === 0 ? null : e.times(n.abs()).div(base).toDecimalPlaces(2);
      if (parte) asignado = asignado.plus(parte);
      const c = grupo(cuentas.get(id)!);
      const m = acum[actividad(cuentas.get(id)!)];
      m.set(c.id, (m.get(c.id) ?? new D(0)).plus(parte ?? 0));
    });
    // El resto del redondeo va a la contrapartida de mayor importe (la primera).
    const [primera] = contra[0];
    const c0 = grupo(cuentas.get(primera)!);
    const m0 = acum[actividad(cuentas.get(primera)!)];
    m0.set(c0.id, (m0.get(c0.id) ?? new D(0)).plus(e.minus(asignado)));
  }
  const bloque = (m: Map<string, Dec>): Actividad => {
    const filas = [...m].filter(([, v]) => !v.isZero()).map(([id, v]) => ({ codigo: cuentas.get(id)!.codigo, nombre: cuentas.get(id)!.nombre, importe: v.toString() }))
      .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
    return { total: filas.reduce((t, f) => t.plus(f.importe), new D(0)).toString(), filas };
  };
  const operativas = bloque(acum.operativas);
  const inversion = bloque(acum.inversion);
  const financiacion = bloque(acum.financiacion);
  const variacion = new D(operativas.total).plus(inversion.total).plus(financiacion.total);
  return {
    rubroEfectivo, efectivoInicio: inicio.toString(), operativas, inversion, financiacion, variacion: variacion.toString(),
    efectivoCierre: cierre.toString(), control: inicio.plus(variacion).minus(cierre).toString(),
  };
}
