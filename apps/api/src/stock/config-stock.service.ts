import { Injectable } from '@nestjs/common';
import type { ModoStockNegativo } from '@prisma/client';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { bloquear } from '../compras/comun';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { ClsService } from 'nestjs-cls';
import { CLAVE_CONTEXTO, ContextoRequest } from '../contexto/contexto';
import { D } from '../contabilidad/consultas/saldos';

export const ORIGEN_COSTO_POR_DEPOSITO = 'COSTO_POR_DEPOSITO';

@Injectable()
export class ConfigStockService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly auditoria: AuditoriaService,
    private readonly cls: ClsService,
  ) {}

  /** Modo de stock negativo de la empresa (sin configuración: BLOQUEAR). */
  async modo(tx: TxEmpresa): Promise<ModoStockNegativo> {
    return (await tx.configStock.findFirst())?.stockNegativo ?? 'BLOQUEAR';
  }

  /** E61: salida de lotes vencidos (sin configuración: AVISAR). */
  async modoVencidos(tx: TxEmpresa): Promise<ModoStockNegativo> {
    return (await tx.configStock.findFirst())?.lotesVencidos ?? 'AVISAR';
  }

  /** E62: ¿costo promedio propio de cada depósito? */
  async porDeposito(tx: TxEmpresa): Promise<boolean> {
    return !!(await tx.configStock.findFirst())?.costoPorDeposito;
  }

  async obtener() {
    const db = this.tenant.db;
    return { stockNegativo: await this.modo(db), lotesVencidos: await this.modoVencidos(db), costoPorDeposito: await this.porDeposito(db) };
  }

  guardar(d: { stockNegativo?: ModoStockNegativo; lotesVencidos?: ModoStockNegativo; costoPorDeposito?: boolean }) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const antes = await this.porDeposito(tx);
      const datos = {
        ...(d.stockNegativo ? { stockNegativo: d.stockNegativo } : {}), ...(d.lotesVencidos ? { lotesVencidos: d.lotesVencidos } : {}),
        ...(d.costoPorDeposito !== undefined ? { costoPorDeposito: d.costoPorDeposito } : {}),
      };
      const c = await tx.configStock.upsert({ where: { empresaId }, create: { empresaId, ...datos }, update: datos });
      if (d.costoPorDeposito && !antes) await this.inicializarCostoPorDeposito(tx);
      await this.auditoria.registrar(tx, { entidad: 'ConfigStock', entidadId: empresaId, accion: 'MODIFICAR', datos });
      return { stockNegativo: c.stockNegativo, lotesVencidos: c.lotesVencidos, costoPorDeposito: c.costoPorDeposito };
    });
  }

  /**
   * E62 (spec §2): valúa cada depósito al promedio actual (el resto del redondeo al de mayor cantidad) y registra una
   * reclasificación de suma cero para que los movimientos por depósito sumen su valor.
   */
  private async inicializarCostoPorDeposito(tx: TxEmpresa) {
    const empresaId = this.tenant.empresaId;
    const creadoPor = this.cls.get<ContextoRequest>(CLAVE_CONTEXTO)?.usuarioId ?? 'sistema';
    const fecha = new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
    // Revisión E62: bloquea los artículos y sus saldos (mismo orden que el motor) antes de leerlos: no pierde movimientos en curso
    const ids = [...new Set((await tx.saldoStock.findMany({ select: { articuloId: true } })).map((s) => s.articuloId))].sort();
    await bloquear(tx, 'Articulo', empresaId, ids);
    await bloquear(tx, 'SaldoStock', empresaId, (await tx.saldoStock.findMany({ where: { articuloId: { in: ids } }, select: { id: true } })).map((s) => s.id));
    const saldos = await tx.saldoStock.findMany({ orderBy: { id: 'asc' } });
    const articulos = new Map((await tx.articulo.findMany({ where: { id: { in: [...new Set(saldos.map((s) => s.articuloId))] } } })).map((a) => [a.id, a]));
    const porArticulo = new Map<string, typeof saldos>();
    for (const s of saldos) porArticulo.set(s.articuloId, [...(porArticulo.get(s.articuloId) ?? []), s]);
    const previos = await tx.movimientoStock.groupBy({ by: ['articuloId', 'depositoId'], where: { articuloId: { in: [...porArticulo.keys()] } }, _sum: { importe: true } });
    for (const [articuloId, ss] of porArticulo) {
      const a = articulos.get(articuloId)!;
      const prom = new D(a.costoPromedio);
      const valores = new Map(ss.map((s) => [s.id, new D(s.cantidad).times(prom).toDecimalPlaces(2)]));
      const resto = new D(a.stockValor).minus([...valores.values()].reduce((t, v) => t.plus(v), new D(0)));
      if (!resto.isZero()) {
        const mayor = [...ss].sort((x, y) => new D(y.cantidad).cmp(x.cantidad) || x.id.localeCompare(y.id))[0];
        valores.set(mayor.id, valores.get(mayor.id)!.plus(resto));
      }
      let reclasificado = new D(0);
      for (const s of ss) {
        const v = valores.get(s.id)!;
        await tx.saldoStock.update({ where: { id: s.id }, data: { valor: v } });
        const previo = new D(previos.find((p) => p.articuloId === articuloId && p.depositoId === s.depositoId)?._sum.importe ?? 0);
        const dif = v.minus(previo);
        if (dif.isZero()) continue;
        reclasificado = reclasificado.plus(dif);
        await tx.movimientoStock.create({ data: { empresaId, fecha, articuloId, depositoId: s.depositoId, tipo: 'AJUSTE_COSTO', cantidad: 0, costoUnitario: 0, importe: dif, origenTipo: ORIGEN_COSTO_POR_DEPOSITO, origenId: empresaId, creadoPor } });
      }
      if (!reclasificado.isZero())
        await tx.movimientoStock.create({ data: { empresaId, fecha, articuloId, depositoId: null, tipo: 'AJUSTE_COSTO', cantidad: 0, costoUnitario: 0, importe: reclasificado.neg(), origenTipo: ORIGEN_COSTO_POR_DEPOSITO, origenId: empresaId, creadoPor } });
    }
  }
}
