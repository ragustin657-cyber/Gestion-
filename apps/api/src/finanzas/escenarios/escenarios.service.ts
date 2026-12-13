import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EscenarioFlujo, Prisma } from '@prisma/client';
import { z } from 'zod';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { PartidaManual, Proyectada, proyeccionImpuestos, proyeccionSueldos, recurrentes } from './escenarios';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
const DIA = 86400000;
const pct = (campo: string) => z.coerce.number({ message: `${campo} inválido` }).min(-100, `${campo}: entre −100 % y +100 %`).max(100, `${campo}: entre −100 % y +100 %`).default(0);
const mesAnio = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mes inválido: use AAAA-MM').nullish();

export const esquemaEscenario = z.object({
  nombre: z.string().trim().min(1, 'Indique un nombre').max(60),
  demoraClientes: z.boolean().default(false),
  ajusteCobranzas: pct('Ajuste de cobranzas'),
  ajustePagos: pct('Ajuste de pagos'),
  sueldos: z.boolean().default(false),
  impuestos: z.boolean().default(false),
  partidas: z.array(z.object({
    descripcion: z.string().trim().min(1, 'Indique la descripción de la partida').max(80),
    tipo: z.enum(['INGRESO', 'EGRESO'], { message: 'Tipo de partida inválido' }),
    importe: z.coerce.number({ message: 'Importe inválido' }).positive('El importe de la partida debe ser mayor a cero').max(1e13),
    dia: z.coerce.number().int().min(1, 'Día entre 1 y 28').max(28, 'Día entre 1 y 28'),
    desde: mesAnio, hasta: mesAnio,
  }).refine((p) => !p.desde || !p.hasta || p.desde <= p.hasta, { message: 'El mes desde no puede ser posterior al hasta', path: ['hasta'] }))
    .max(30, 'Hasta 30 partidas').default([]),
});
export type DatosEscenario = z.infer<typeof esquemaEscenario>;

export interface Aplicacion {
  escenario: EscenarioFlujo;
  /** Demora en días por cliente (solo con demoraClientes). */
  demoras: Map<string, number>;
  proyectadas: Proyectada[];
}

/** E82: escenarios guardados del flujo de fondos. */
@Injectable()
export class EscenariosFlujoService {
  constructor(private readonly tenant: TenantPrisma, private readonly auditoria: AuditoriaService) {}

  listar() {
    return this.tenant.db.escenarioFlujo.findMany({ orderBy: { nombre: 'asc' } });
  }

  private async existente(tx: TxEmpresa, id: string) {
    const e = await tx.escenarioFlujo.findFirst({ where: { id } });
    if (!e) throw new NotFoundException('Escenario inexistente');
    return e;
  }

  private datos(d: DatosEscenario) {
    return { nombre: d.nombre, demoraClientes: d.demoraClientes, ajusteCobranzas: d.ajusteCobranzas, ajustePagos: d.ajustePagos, sueldos: d.sueldos, impuestos: d.impuestos, partidas: d.partidas as Prisma.InputJsonValue };
  }

  private async nombreLibre(tx: TxEmpresa, nombre: string, id?: string) {
    // Serializa altas y cambios de nombre de la empresa
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`escenarios-flujo:${this.tenant.empresaId}`}))`;
    if (await tx.escenarioFlujo.findFirst({ where: { nombre: { equals: nombre, mode: 'insensitive' }, ...(id ? { id: { not: id } } : {}) } })) throw new BadRequestException('Ya existe un escenario con ese nombre');
  }

  crear(d: DatosEscenario) {
    return this.tenant.transaccion(async (tx) => {
      await this.nombreLibre(tx, d.nombre);
      const e = await tx.escenarioFlujo.create({ data: { empresaId: this.tenant.empresaId, ...this.datos(d) } });
      await this.auditoria.registrar(tx, { entidad: 'EscenarioFlujo', entidadId: e.id, accion: 'CREAR', datos: d });
      return e;
    });
  }

  modificar(id: string, d: DatosEscenario) {
    return this.tenant.transaccion(async (tx) => {
      await this.existente(tx, id);
      await this.nombreLibre(tx, d.nombre, id);
      const e = await tx.escenarioFlujo.update({ where: { id }, data: this.datos(d) });
      await this.auditoria.registrar(tx, { entidad: 'EscenarioFlujo', entidadId: id, accion: 'MODIFICAR', datos: d });
      return e;
    });
  }

  eliminar(id: string) {
    return this.tenant.transaccion(async (tx) => {
      const e = await this.existente(tx, id);
      await tx.escenarioFlujo.delete({ where: { id } });
      await this.auditoria.registrar(tx, { entidad: 'EscenarioFlujo', entidadId: id, accion: 'ELIMINAR', datos: { nombre: e.nombre } });
      return { ok: true };
    });
  }

  /** Lo que el escenario agrega al flujo entre inicio y hasta. */
  async aplicacion(id: string, inicio: Date, hasta: Date): Promise<Aplicacion> {
    if (!z.string().uuid().safeParse(id).success) throw new NotFoundException('Escenario inexistente');
    const db = this.tenant.db;
    const escenario = await this.existente(db, id);
    const demoras = escenario.demoraClientes ? await this.demoras(db, inicio) : new Map<string, number>();
    const proyectadas: Proyectada[] = [...recurrentes(escenario.partidas as unknown as PartidaManual[], inicio, hasta)];
    if (escenario.sueldos) proyectadas.push(...proyeccionSueldos(await this.ultimaLiquidacion(db), inicio, hasta));
    if (escenario.impuestos) proyectadas.push(...proyeccionImpuestos(await this.ivaPromedio(db), await this.ultimoIibb(db), inicio, hasta));
    return { escenario, demoras, proyectadas };
  }

  /** Demora promedio de cobro por cliente en los últimos 12 meses, ponderada por importe (días entre vencimiento y cobro). */
  private async demoras(db: TxEmpresa, inicio: Date) {
    const desde = new Date(Date.UTC(inicio.getUTCFullYear() - 1, inicio.getUTCMonth(), inicio.getUTCDate()));
    const todas = await db.aplicacionCobro.findMany({ where: { anulada: false, fecha: { gte: desde, lte: inicio } }, select: { terceroId: true, fecha: true, creditoMovId: true, debitoMovId: true, importePesosDebito: true } });
    // Solo cobros (recibos y cobranzas): una nota de crédito aplicada no dice cuándo paga el cliente
    const cobros = new Set((await db.movimientoCuentaCorriente.findMany({ where: { id: { in: [...new Set(todas.map((a) => a.creditoMovId))] }, origenTipo: { in: ['RECIBO', 'COBRO'] } }, select: { id: true } })).map((m) => m.id));
    const aps = todas.filter((a) => cobros.has(a.creditoMovId));
    const vtos = new Map((await db.movimientoCuentaCorriente.findMany({ where: { id: { in: [...new Set(aps.map((a) => a.debitoMovId))] } }, select: { id: true, fechaVencimiento: true } })).map((m) => [m.id, m.fechaVencimiento]));
    const acum = new Map<string, { dias: Dec; peso: Dec }>();
    for (const a of aps) {
      const v = vtos.get(a.debitoMovId);
      const peso = new D(a.importePesosDebito).abs();
      if (!v || peso.isZero()) continue;
      const x = acum.get(a.terceroId) ?? { dias: new D(0), peso: new D(0) };
      x.dias = x.dias.plus(peso.times((a.fecha.getTime() - v.getTime()) / DIA));
      x.peso = x.peso.plus(peso);
      acum.set(a.terceroId, x);
    }
    return new Map([...acum].map(([t, x]) => [t, Math.round(x.dias.div(x.peso).toNumber())]));
  }

  private async ultimaLiquidacion(db: TxEmpresa) {
    const l = await db.liquidacion.findFirst({ where: { tipo: 'MENSUAL', estado: 'CERRADA' }, orderBy: [{ anio: 'desc' }, { mes: 'desc' }, { fechaPago: 'desc' }], include: { recibos: { include: { contribuciones: { select: { importe: true } } } }, pagos: { where: { anulado: false }, select: { importe: true } } } });
    if (!l) return null;
    let neto = new D(0), cargas = new D(0);
    for (const r of l.recibos) {
      neto = neto.plus(r.neto);
      cargas = cargas.plus(r.totalDescuentos);
      for (const c of r.contribuciones) cargas = cargas.plus(c.importe);
    }
    const pagado = l.pagos.reduce((s, p) => s.plus(p.importe), new D(0));
    return { anio: l.anio, mes: l.mes, fechaPago: l.fechaPago, neto, cargas, pendiente: D.max(neto.minus(pagado), 0) };
  }

  private async ivaPromedio(db: TxEmpresa) {
    const ps = await db.posicionIva.findMany({ where: { estado: 'CERRADA' }, orderBy: [{ anio: 'desc' }, { mes: 'desc' }], take: 3 });
    if (!ps.length) return null;
    const total = ps.reduce((s, p) => s.plus(p.impuestoAPagar), new D(0));
    return { anio: ps[0].anio, mes: ps[0].mes, importe: total.div(ps.length).toDecimalPlaces(2), ultimo: new D(ps[0].impuestoAPagar) };
  }

  private async ultimoIibb(db: TxEmpresa) {
    const p = await db.posicionIibb.findFirst({ orderBy: [{ anio: 'desc' }, { mes: 'desc' }] });
    if (!p) return null;
    const total = (p.detalle as { aPagar?: string }[]).reduce((s, d) => s.plus(d.aPagar ?? 0), new D(0));
    return { anio: p.anio, mes: p.mes, importe: total, ultimo: total };
  }
}
