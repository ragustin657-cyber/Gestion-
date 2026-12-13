import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { renglonesVendidos } from '../informes/fuentes/ventas';
import { TenantPrisma } from '../prisma/tenant-prisma.service';
import { repartir } from './calculo';
import { coeficientesHoy, reexpresar } from './comparacion.service';
import { mesesDelEjercicio, mesTexto, mmaaaa, PresupuestosService } from './presupuestos.service';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
export interface DatosVenta { articuloId?: string | null; terceroId?: string | null; importes?: Record<string, number>; total?: number }
const pct = (desvio: Dec, base: Dec) => (base.isZero() ? null : desvio.div(base.abs()).times(100).toFixed(2));

/** E78: presupuesto de ventas por artículo o por cliente y su comparación con lo facturado. */
@Injectable()
export class PresupuestoVentasService {
  constructor(private readonly tenant: TenantPrisma, private readonly presupuestos: PresupuestosService) {}

  private clave(d: { articuloId?: string | null; terceroId?: string | null }) {
    if (!!d.articuloId === !!d.terceroId) throw new BadRequestException('Indique un artículo o un cliente');
    return d.articuloId ? { articuloId: d.articuloId, terceroId: null } : { articuloId: null, terceroId: d.terceroId! };
  }

  guardar(id: string, d: DatosVenta) {
    const clave = this.clave(d);
    return this.tenant.transaccion(async (tx) => {
      const { ejercicio } = await this.presupuestos.presupuesto(tx, id, true);
      if (clave.articuloId && !(await tx.articulo.findUnique({ where: { id: clave.articuloId } }))) throw new BadRequestException('Artículo inexistente');
      if (clave.terceroId) {
        const t = await tx.tercero.findUnique({ where: { id: clave.terceroId } });
        if (!t || !t.esCliente) throw new BadRequestException('Cliente inexistente');
      }
      const meses = mesesDelEjercicio(ejercicio);
      let importes: Record<string, Dec>;
      if (d.total !== undefined && d.total !== null) importes = repartir(new D(d.total), meses);
      else {
        importes = {};
        for (const [m, v] of Object.entries(d.importes ?? {})) {
          if (!meses.includes(m)) throw new BadRequestException(`El mes ${mmaaaa(m)} no pertenece al ejercicio`);
          importes[m] = new D(v).toDecimalPlaces(2);
        }
      }
      await tx.presupuestoVenta.deleteMany({ where: { presupuestoId: id, ...clave } });
      const data = Object.entries(importes).filter(([, v]) => !v.isZero())
        .map(([m, importe]) => ({ empresaId: this.tenant.empresaId, presupuestoId: id, ...clave, anio: Number(m.slice(0, 4)), mes: Number(m.slice(5, 7)), importe }));
      if (data.length) await tx.presupuestoVenta.createMany({ data });
      return { ok: true };
    });
  }

  eliminar(id: string, d: { articuloId?: string; terceroId?: string }) {
    const clave = this.clave(d);
    return this.tenant.transaccion(async (tx) => {
      await this.presupuestos.presupuesto(tx, id, true);
      await tx.presupuestoVenta.deleteMany({ where: { presupuestoId: id, ...clave } });
      return { ok: true };
    });
  }

  async comparar(id: string, q: { por?: string; desde?: string; hasta?: string; moneda?: string }) {
    const db = this.tenant.db;
    const { p, ejercicio } = await this.presupuestos.presupuesto(db, id);
    const meses = mesesDelEjercicio(ejercicio);
    const desde = q.desde || meses[0];
    const hasta = q.hasta || meses[meses.length - 1];
    for (const m of [desde, hasta]) if (!meses.includes(m)) throw new BadRequestException(`El mes ${/^\d{4}-\d{2}$/.test(m) ? mmaaaa(m) : m} no pertenece al ejercicio`);
    if (desde > hasta) throw new BadRequestException('El mes desde no puede ser posterior al mes hasta');
    const porCliente = q.por === 'cliente';
    type Fila = { id: string | null; nombre: string; presupuesto: Map<string, Dec>; real: Map<string, Dec>; presupuestada: boolean };
    const filas = new Map<string, Fila>();
    const fila = (fid: string | null, nombre: string) => {
      const k = fid ?? '';
      let f = filas.get(k);
      if (!f) { f = { id: fid, nombre, presupuesto: new Map(), real: new Map(), presupuestada: false }; filas.set(k, f); }
      return f;
    };
    const suma = (m: Map<string, Dec>, k: string, v: Dec) => m.set(k, (m.get(k) ?? new D(0)).plus(v));
    const lineas = await db.presupuestoVenta.findMany({ where: { presupuestoId: id, ...(porCliente ? { terceroId: { not: null } } : { articuloId: { not: null } }) } });
    const ids = [...new Set(lineas.map((l) => (porCliente ? l.terceroId : l.articuloId)!))];
    const nombres = new Map(porCliente
      ? (await db.tercero.findMany({ where: { id: { in: ids } } })).map((t) => [t.id, t.razonSocial])
      : (await db.articulo.findMany({ where: { id: { in: ids } } })).map((a) => [a.id, `${a.codigo} ${a.descripcion}`]));
    for (const l of lineas) {
      const m = mesTexto(l.anio, l.mes);
      const fid = (porCliente ? l.terceroId : l.articuloId)!;
      const f = fila(fid, nombres.get(fid) ?? '');
      f.presupuestada = true;
      if (m >= desde && m <= hasta) suma(f.presupuesto, m, new D(l.importe));
    }
    const fin = new Date(Date.UTC(Number(hasta.slice(0, 4)), Number(hasta.slice(5, 7)), 0));
    for (const r of await renglonesVendidos(db, new Date(`${desde}-01T00:00:00Z`), fin)) {
      const f = porCliente ? fila(r.terceroId, r.cliente) : fila(r.articuloId, r.articuloId ? `${r.codigo} ${r.descripcion}` : 'Sin artículo');
      suma(f.real, r.mes, r.ventas);
    }
    let indiceBase: string | null = null;
    if (q.moneda === 'hoy') {
      const c = await coeficientesHoy(db, meses.filter((m) => m >= desde && m <= hasta), hasta);
      indiceBase = c.base;
      for (const f of filas.values()) { reexpresar(f.presupuesto, c.coef); reexpresar(f.real, c.coef); }
    }
    const total = (m: Map<string, Dec>) => [...m.values()].reduce((s, v) => s.plus(v), new D(0));
    let tp = new D(0), tr = new D(0);
    const vista = [...filas.values()].map((f) => {
      const pr = total(f.presupuesto), re = total(f.real);
      tp = tp.plus(pr); tr = tr.plus(re);
      return { id: f.id, nombre: f.nombre, presupuesto: pr.toFixed(2), real: re.toFixed(2), desvio: re.minus(pr).toFixed(2), desvioPct: pct(re.minus(pr), pr), sinPresupuesto: !f.presupuestada };
    }).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
    return {
      presupuesto: { id: p.id, nombre: p.nombre, estado: p.estado }, por: porCliente ? 'cliente' : 'articulo', desde, hasta, moneda: indiceBase ? 'HOY' : 'NOMINAL', indiceBase,
      filas: vista, totales: { presupuesto: tp.toFixed(2), real: tr.toFixed(2), desvio: tr.minus(tp).toFixed(2), desvioPct: pct(tr.minus(tp), tp) },
    };
  }
}
