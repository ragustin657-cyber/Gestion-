import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { BadRequestException, Injectable } from '@nestjs/common';
import { CuentaContable, Prisma } from '@prisma/client';
import { esDescendiente } from '../contabilidad/consultas/saldos';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { mesesDelEjercicio, mesTexto, mmaaaa, PresupuestosService } from './presupuestos.service';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
const PATRIMONIALES = ['ACTIVO', 'PASIVO', 'PATRIMONIO_NETO'];
type Bloque = 'activo' | 'pasivo' | 'patrimonioNeto';
const BLOQUE: Record<string, Bloque> = { ACTIVO: 'activo', PASIVO: 'pasivo', PATRIMONIO_NETO: 'patrimonioNeto' };
/** Saldo en signo natural: activo deudor, pasivo y PN acreedor. */
const natural = (tipo: string, debe: Dec, haber: Dec) => (tipo === 'ACTIVO' ? debe.minus(haber) : haber.minus(debe));
const finDeMes = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0));

@Injectable()
export class PresupuestoPatrimonialService {
  constructor(private readonly tenant: TenantPrisma, private readonly presupuestos: PresupuestosService) {}

  /** Saldos reales por cuenta en signo natural: solo la apertura, o todo hasta la fecha (sin cierre ni refundición). */
  private async saldosReales(tx: TxEmpresa, ejercicioId: string, cuentas: Map<string, CuentaContable>, f: { apertura?: boolean; hasta?: Date }) {
    const g = await tx.asientoRenglon.groupBy({
      by: ['cuentaContableId'],
      where: {
        cuentaContableId: { in: [...cuentas.keys()] },
        asiento: { ejercicioId, ...(f.apertura ? { tipo: 'APERTURA' } : { tipo: { notIn: ['CIERRE', 'REFUNDICION'] }, fecha: { lte: f.hasta } }) },
      },
      _sum: { debe: true, haber: true },
    });
    return new Map(g.map((x) => [x.cuentaContableId, natural(cuentas.get(x.cuentaContableId)!.tipo, x._sum.debe ?? new D(0), x._sum.haber ?? new D(0))]));
  }

  async balance(id: string, mesQ?: string) {
    const db = this.tenant.db;
    const { p, ejercicio } = await this.presupuestos.presupuesto(db, id);
    const meses = mesesDelEjercicio(ejercicio);
    const mes = mesQ || meses[meses.length - 1];
    if (!meses.includes(mes)) throw new BadRequestException(`El mes ${/^\d{4}-\d{2}$/.test(mes) ? mmaaaa(mes) : mes} no pertenece al ejercicio`);
    const todas = await db.cuentaContable.findMany();
    const patrimoniales = new Map(todas.filter((c) => PATRIMONIALES.includes(c.tipo)).map((c) => [c.id, c]));
    const tipos = new Map(todas.map((c) => [c.id, c.tipo]));
    const inicial = await this.saldosReales(db, ejercicio.id, patrimoniales, { apertura: true });
    const real = await this.saldosReales(db, ejercicio.id, patrimoniales, { hasta: finDeMes(mes) });
    const variacion = new Map<string, Dec>();
    let resultado = new D(0);
    for (const i of await db.presupuestoImporte.findMany({ where: { presupuestoId: id } })) {
      if (mesTexto(i.anio, i.mes) > mes) continue;
      const tipo = tipos.get(i.cuentaContableId);
      if (tipo === 'RESULTADO_POSITIVO') resultado = resultado.plus(i.importe);
      else if (tipo === 'RESULTADO_NEGATIVO') resultado = resultado.minus(i.importe);
      else variacion.set(i.cuentaContableId, (variacion.get(i.cuentaContableId) ?? new D(0)).plus(i.importe));
    }
    const bloques = Object.fromEntries((['activo', 'pasivo', 'patrimonioNeto'] as Bloque[]).map((b) => [b, { filas: [] as Record<string, string>[], presupuestado: new D(0), real: new D(0) }]));
    const ids = [...new Set([...inicial.keys(), ...real.keys(), ...variacion.keys()])].map((x) => patrimoniales.get(x)!)
      .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
    for (const c of ids) {
      const ini = inicial.get(c.id) ?? new D(0);
      const v = variacion.get(c.id) ?? new D(0);
      const pr = ini.plus(v);
      const re = real.get(c.id) ?? new D(0);
      if (ini.isZero() && v.isZero() && re.isZero()) continue;
      const b = bloques[BLOQUE[c.tipo]];
      b.presupuestado = b.presupuestado.plus(pr);
      b.real = b.real.plus(re);
      b.filas.push({ cuentaId: c.id, codigo: c.codigo, nombre: c.nombre, inicial: ini.toFixed(2), variacion: v.toFixed(2), presupuestado: pr.toFixed(2), real: re.toFixed(2), desvio: re.minus(pr).toFixed(2) });
    }
    const vista = (b: Bloque) => ({ filas: bloques[b].filas, total: { presupuestado: bloques[b].presupuestado.toFixed(2), real: bloques[b].real.toFixed(2), desvio: bloques[b].real.minus(bloques[b].presupuestado).toFixed(2) } });
    const control = bloques.activo.presupuestado.minus(bloques.pasivo.presupuestado).minus(bloques.patrimonioNeto.presupuestado).minus(resultado);
    return {
      presupuesto: { id: p.id, nombre: p.nombre }, mes, activo: vista('activo'), pasivo: vista('pasivo'), patrimonioNeto: vista('patrimonioNeto'),
      resultado: resultado.toFixed(2), control: control.toFixed(2),
      avisos: control.isZero() ? [] : [`El presupuesto patrimonial no cierra con el de resultados: diferencia ${control.toFixed(2)}`],
    };
  }

  async financiero(id: string, rubroQ?: string) {
    const db = this.tenant.db;
    const { p, ejercicio } = await this.presupuestos.presupuesto(db, id);
    const rubro = rubroQ?.trim() || '1.1.01';
    const todas = await db.cuentaContable.findMany({ where: { tipo: 'ACTIVO' } });
    if (!todas.some((c) => c.codigo === rubro)) throw new BadRequestException('Rubro de efectivo inexistente');
    const efectivo = new Map(todas.filter((c) => esDescendiente(c.codigo, rubro)).map((c) => [c.id, c]));
    const meses = mesesDelEjercicio(ejercicio);
    const hoy = hoyEn(ZONA_ARGENTINA).slice(0, 7);
    const suma = (m: Map<string, Dec>) => [...m.values()].reduce((s, v) => s.plus(v), new D(0));
    const inicio = suma(await this.saldosReales(db, ejercicio.id, efectivo, { apertura: true }));
    const variaciones = new Map<string, Dec>();
    for (const i of await db.presupuestoImporte.findMany({ where: { presupuestoId: id, cuentaContableId: { in: [...efectivo.keys()] } } })) {
      const m = mesTexto(i.anio, i.mes);
      variaciones.set(m, (variaciones.get(m) ?? new D(0)).plus(i.importe));
    }
    let saldo = inicio;
    const filas = [];
    const avisos: string[] = [];
    for (const m of meses) {
      const v = variaciones.get(m) ?? new D(0);
      const final = saldo.plus(v);
      const real = m <= hoy ? suma(await this.saldosReales(db, ejercicio.id, efectivo, { hasta: finDeMes(m) })) : null;
      filas.push({ mes: m, inicial: saldo.toFixed(2), variacion: v.toFixed(2), final: final.toFixed(2), real: real?.toFixed(2) ?? null, desvio: real ? real.minus(final).toFixed(2) : null });
      if (final.lt(0)) avisos.push(`Saldo presupuestado negativo en ${mmaaaa(m)}`);
      saldo = final;
    }
    return { presupuesto: { id: p.id, nombre: p.nombre }, rubroEfectivo: rubro, meses: filas, avisos };
  }
}
