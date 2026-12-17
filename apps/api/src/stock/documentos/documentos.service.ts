import { esFechaIso } from '../../comun/esquemas';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TipoDocumentoStock } from '@prisma/client';
import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { ClsService } from 'nestjs-cls';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { bloquear } from '../../compras/comun';
import { ConfigComprasService } from '../../compras/config/config-compras.service';
import { AsientosService, RenglonAsiento } from '../../contabilidad/asientos/asientos.service';
import { D, Dec } from '../../contabilidad/consultas/saldos';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { NumeracionService } from '../../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { Movimiento, MotorStock, Resultado } from '../motor';
import { ConfigStockService } from '../config-stock.service';
import { movimientosEntrada, movimientosSalida, resolverEntrada, verificarSeriesUnicas, type RenglonConLotes } from '../lotes/lotes';
import type { Articulo } from '@prisma/client';

interface LoteContado { loteId?: string | null; codigo?: string | null; vencimiento?: Date | null; cantidadContada: number }
import type { DatosDocumento } from './dto';

export const ORIGEN_DOC = 'DOC_STOCK';
const NOMBRE: Record<TipoDocumentoStock, string> = { TRANSFERENCIA: 'Transferencia', INVENTARIO: 'Inventario físico', INICIAL: 'Inventario inicial', SALIDA: 'Salida manual' };
const cero = new D(0);

/** Acumula renglones de asiento sin fusionar debe y haber de una misma cuenta. */
export class Partida {
  private readonly lineas = new Map<string, { cuentaContableId: string; lado: 'debe' | 'haber'; importe: Dec }>();
  agregar(cuentaContableId: string, importe: Dec) {
    if (importe.isZero()) return;
    const lado = importe.gt(0) ? 'debe' : 'haber';
    const clave = `${cuentaContableId}:${lado}`;
    const l = this.lineas.get(clave) ?? { cuentaContableId, lado, importe: cero };
    l.importe = l.importe.plus(importe.abs());
    this.lineas.set(clave, l);
  }
  renglones(): RenglonAsiento[] {
    return [...this.lineas.values()].map((l) => ({ cuentaContableId: l.cuentaContableId, [l.lado]: l.importe.toFixed(2) }));
  }
}

@Injectable()
export class DocumentosStockService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly motor: MotorStock,
    private readonly asientos: AsientosService,
    private readonly conceptos: ConfigComprasService,
    private readonly numeracion: NumeracionService,
    private readonly auditoria: AuditoriaService,
    private readonly cls: ClsService,
    private readonly config: ConfigStockService,
  ) {}

  async obtener(id: string, tx: TxEmpresa = this.tenant.db) {
    const d = await tx.documentoStock.findUnique({ where: { id }, include: { renglones: true } });
    if (!d) throw new NotFoundException('Documento no encontrado');
    return d;
  }

  async listar(q: { tipo?: string; desde?: string; hasta?: string }) {
    if ((q.desde && !esFechaIso(q.desde)) || (q.hasta && !esFechaIso(q.hasta))) throw new BadRequestException('Fecha inválida');
    const tipo = q.tipo && q.tipo in NOMBRE ? (q.tipo as TipoDocumentoStock) : undefined;
    return this.tenant.db.documentoStock.findMany({
      where: { tipo, fecha: { gte: q.desde ? new Date(`${q.desde}T00:00:00Z`) : undefined, lte: q.hasta ? new Date(`${q.hasta}T00:00:00Z`) : undefined } },
      orderBy: [{ fecha: 'desc' }, { numero: 'desc' }], include: { renglones: true }, take: 200,
    });
  }

  private async cuenta(tx: TxEmpresa, id: string | null | undefined) {
    if (!id) throw new BadRequestException('Indique la cuenta contable');
    const c = await tx.cuentaContable.findUnique({ where: { id } });
    if (!c || !c.imputable) throw new BadRequestException('La cuenta contable debe ser imputable');
    return c.id;
  }

  crear(d: DatosDocumento) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      if (!(await tx.deposito.findUnique({ where: { id: d.depositoId } }))) throw new BadRequestException('Depósito inexistente');
      const conAsiento = d.tipo === 'SALIDA' || (d.tipo === 'INICIAL' && d.conAsiento) || d.tipo === 'INVENTARIO';
      const cuentaContableId = d.tipo === 'SALIDA' || (d.tipo === 'INICIAL' && d.conAsiento) ? await this.cuenta(tx, d.cuentaContableId) : null;
      const numero = await this.numeracion.siguiente(tx, 'DOC_STOCK', 0);
      const cab = await tx.documentoStock.create({
        data: {
          empresaId, numero, tipo: d.tipo, fecha: d.fecha, depositoId: d.depositoId, depositoDestinoId: d.tipo === 'TRANSFERENCIA' ? d.depositoDestinoId : null,
          cuentaContableId, conAsiento, observaciones: d.observaciones ?? null, creadoPor: this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId,
        },
      });
      // Renglones en el orden de los datos (E61: cada uno con sus lotes)
      const renglonesDoc = [];
      for (const r of d.renglones)
        renglonesDoc.push(await tx.documentoStockRenglon.create({
          data: {
            empresaId, documentoId: cab.id, articuloId: r.articuloId, cantidad: 'cantidad' in r ? r.cantidad : 0,
            costoUnitario: 'costoUnitario' in r ? r.costoUnitario : null, cantidadContada: 'cantidadContada' in r ? r.cantidadContada : null,
          },
        }));
      const doc = { ...cab, renglones: renglonesDoc };
      const base = { fecha: d.fecha, origenTipo: ORIGEN_DOC, origenId: doc.id };
      const movs: Movimiento[] = [];
      // E61: lotes y series (los renglones del documento se crean en el mismo orden que los datos)
      const arts = new Map((await tx.articulo.findMany({ where: { id: { in: doc.renglones.map((r) => r.articuloId) } } })).map((a) => [a.id, a]));
      const vencidos = (await this.config.modoVencidos(tx)) === 'AVISAR';
      const tomados = new Map<string, Dec>();
      if (d.tipo === 'INICIAL')
        for (const [i, r] of renglonesDoc.entries()) {
          const art = arts.get(r.articuloId);
          const m: Movimiento = { ...base, articuloId: r.articuloId, depositoId: d.depositoId, cantidad: new D(r.cantidad), costoUnitario: new D(r.costoUnitario!), tipo: 'INICIAL', origenRenglonId: r.id };
          movs.push(...(art ? movimientosEntrada(art, m, d.renglones[i]) : [m]));
        }
      else if (d.tipo === 'SALIDA')
        for (const [i, r] of renglonesDoc.entries()) {
          const art = arts.get(r.articuloId);
          const m: Movimiento = { ...base, articuloId: r.articuloId, depositoId: d.depositoId, cantidad: new D(r.cantidad).neg(), tipo: 'SALIDA_MANUAL', origenRenglonId: r.id };
          movs.push(...(art ? await movimientosSalida(tx, empresaId, art, m, d.renglones[i], vencidos, tomados) : [m]));
        }
      const p = new Partida();
      const merc = await this.conceptos.cuenta(tx, 'MERCADERIAS');
      let res: Resultado[];
      if (d.tipo === 'TRANSFERENCIA') res = await this.transferir(tx, doc.renglones.map((r, i) => ({ ...r, lotes: d.renglones[i].lotes, series: d.renglones[i].series })), base, d.depositoId, d.depositoDestinoId);
      else if (d.tipo === 'INVENTARIO') res = await this.inventariar(tx, doc.renglones.map((r, i) => ({ ...r, lotes: d.renglones[i].lotes, series: d.renglones[i].series })), base, d.depositoId, p, merc);
      else {
        res = await this.motor.moverVarios(tx, movs);
        if (cuentaContableId) await this.contabilizar(tx, p, res, merc, cuentaContableId);
      }
      let asientoId: string | null = null;
      if (conAsiento) {
        const rs = p.renglones();
        if (rs.length) asientoId = (await this.asientos.generar(tx, { fecha: d.fecha, descripcion: `${NOMBRE[d.tipo]} N° ${numero}`, origenTipo: ORIGEN_DOC, origenId: doc.id, renglones: rs })).id;
      }
      const final = await tx.documentoStock.update({ where: { id: doc.id }, data: { asientoId }, include: { renglones: true } });
      await this.auditoria.registrar(tx, { entidad: 'DocumentoStock', entidadId: doc.id, accion: 'CREAR', datos: { tipo: d.tipo, numero } });
      return { ...final, advertencias: res.map((r) => r.advertencia).filter((x): x is string => !!x) };
    });
  }

  private async transferir(tx: TxEmpresa, renglones: ({ id: string; articuloId: string; cantidad: Prisma.Decimal } & RenglonConLotes)[], base: Pick<Movimiento, 'fecha' | 'origenTipo' | 'origenId'>, origen: string, destino: string) {
    if (origen === destino) throw new BadRequestException('El depósito de destino debe ser distinto del de origen');
    if (!(await tx.deposito.findUnique({ where: { id: destino } }))) throw new BadRequestException('Depósito inexistente');
    const res: Resultado[] = [];
    const arts = new Map((await tx.articulo.findMany({ where: { id: { in: renglones.map((r) => r.articuloId) } } })).map((a) => [a.id, a]));
    const tomados = new Map<string, Dec>();
    for (const r of [...renglones].sort((a, b) => a.articuloId.localeCompare(b.articuloId))) {
      // E61b: un par salida/entrada por lote; la entrada lleva el mismo lote (vencidos incluidos en la propuesta)
      const salida: Movimiento = { ...base, articuloId: r.articuloId, depositoId: origen, cantidad: new D(r.cantidad).neg(), tipo: 'TRANSFERENCIA', origenRenglonId: r.id, regularizar: false };
      const art = arts.get(r.articuloId);
      const partes = art ? await movimientosSalida(tx, this.tenant.empresaId, art, salida, r, 'en-orden', tomados) : [salida];
      for (const m of partes) {
        const sale = await this.motor.mover(tx, m);
        const entra = await this.motor.mover(tx, { ...base, articuloId: r.articuloId, depositoId: destino, cantidad: new D(m.cantidad).neg(), costoUnitario: sale.costoUnitario, importe: sale.importe.neg(), tipo: 'TRANSFERENCIA', origenRenglonId: r.id, regularizar: false, loteId: m.loteId ?? null });
        res.push(sale, entra);
      }
    }
    return res;
  }

  /** Inventario físico: diferencia contra el saldo al confirmar; sobrantes al promedio. */
  private async inventariar(tx: TxEmpresa, renglones: { id: string; articuloId: string; cantidadContada: Prisma.Decimal | null; lotes?: LoteContado[] | null; series?: string[] | null }[], base: Pick<Movimiento, 'fecha' | 'origenTipo' | 'origenId'>, depositoId: string, p: Partida, merc: string) {
    const ids = renglones.map((r) => r.articuloId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Hay artículos repetidos en el inventario');
    await bloquear(tx, 'Articulo', this.tenant.empresaId, ids);
    const [sobrantes, faltantes] = await Promise.all([this.conceptos.cuenta(tx, 'SOBRANTES_INVENTARIO'), this.conceptos.cuenta(tx, 'FALTANTES_INVENTARIO')]);
    const res: Resultado[] = [];
    for (const r of [...renglones].sort((a, b) => a.articuloId.localeCompare(b.articuloId))) {
      const art = await tx.articulo.findUniqueOrThrow({ where: { id: r.articuloId } });
      if (!art.controlaStock) throw new BadRequestException(`El artículo ${art.codigo} no controla stock`);
      if (art.controlLote !== 'NINGUNO') {
        res.push(...(await this.inventariarLotes(tx, art, r, base, depositoId, p, merc, sobrantes, faltantes)));
        continue;
      }
      const saldo = new D((await tx.saldoStock.findFirst({ where: { articuloId: r.articuloId, depositoId } }))?.cantidad ?? 0);
      const diferencia = new D(r.cantidadContada!).minus(saldo);
      await tx.documentoStockRenglon.update({ where: { id: r.id }, data: { cantidad: diferencia } });
      if (diferencia.isZero()) continue;
      // E62: el sobrante entra al promedio del depósito (con el costo por depósito)
      const costo = await this.motor.costoEn(tx, art.id, depositoId);
      if (diferencia.gt(0) && costo.isZero()) throw new BadRequestException(`El artículo ${art.codigo} no tiene costo: cárguelo con inventario inicial`);
      const m = await this.motor.mover(tx, { ...base, articuloId: r.articuloId, depositoId, cantidad: diferencia, costoUnitario: diferencia.gt(0) ? costo : undefined, tipo: 'INVENTARIO', origenRenglonId: r.id });
      await this.contabilizar(tx, p, [m], merc, diferencia.gt(0) ? sobrantes : faltantes);
      res.push(m);
    }
    return res;
  }

  /** E61b: inventario por lote o serie: diferencia de cada lote (los que tienen saldo y no se contaron valen cero). */
  private async inventariarLotes(
    tx: TxEmpresa, art: Articulo, r: { id: string; cantidadContada?: Dec | number | null; lotes?: LoteContado[] | null; series?: string[] | null }, base: Pick<Movimiento, 'fecha' | 'origenTipo' | 'origenId'>,
    depositoId: string, p: Partida, merc: string, sobrantes: string, faltantes: string,
  ) {
    const empresaId = this.tenant.empresaId;
    let contados: LoteContado[];
    if (art.controlLote === 'SERIE') {
      if (r.series == null && !r.lotes?.length) throw new BadRequestException(`Indique los lotes contados de ${art.codigo}`);
      // E64: las series también pueden llegar como lotes contados (0 o 1 cada una)
      if (r.series == null) contados = r.lotes!;
      else {
        verificarSeriesUnicas([{ series: r.series }]);
        contados = r.series.map((codigo) => ({ codigo, cantidadContada: 1 }));
      }
    } else {
      if (!r.lotes?.length) throw new BadRequestException(`Indique los lotes contados de ${art.codigo}`);
      contados = r.lotes;
    }
    // E64: la cantidad contada del renglón tiene que coincidir con la suma de los lotes contados
    const suma = contados.reduce((s, c) => s.plus(c.cantidadContada), new D(0));
    if (r.cantidadContada != null && !suma.eq(r.cantidadContada)) throw new BadRequestException(`Los lotes de ${art.codigo} suman ${suma.toString()} y el renglón ${new D(r.cantidadContada).toString()}`);
    const saldos = await tx.saldoLote.findMany({ where: { articuloId: art.id, depositoId } });
    const existentes = await tx.lote.findMany({ where: { articuloId: art.id, OR: [{ id: { in: contados.map((c) => c.loteId).filter((x): x is string => !!x) } }, { codigo: { in: contados.map((c) => c.codigo?.trim()).filter((x): x is string => !!x) } }] } });
    // Contado por lote existente; los códigos nuevos entran como lote nuevo
    const porLote = new Map<string, Dec>();
    const nuevos: { codigo: string; vencimiento?: Date | null; cantidad: Dec }[] = [];
    for (const c of contados) {
      if (art.controlLote === 'SERIE' && c.cantidadContada !== 0 && c.cantidadContada !== 1) throw new BadRequestException('Cada número de serie es una unidad');
      const l = c.loteId ? existentes.find((x) => x.id === c.loteId) : existentes.find((x) => x.codigo === c.codigo?.trim());
      if (c.loteId && !l) throw new BadRequestException(`Lote inexistente para ${art.codigo}`);
      if (l) porLote.set(l.id, (porLote.get(l.id) ?? new D(0)).plus(c.cantidadContada));
      else if (c.codigo) nuevos.push({ codigo: c.codigo, vencimiento: c.vencimiento ?? null, cantidad: new D(c.cantidadContada) });
      else throw new BadRequestException(`Indique el lote de ${art.codigo}`);
    }
    const ids = new Set([...saldos.filter((s) => !new D(s.cantidad).isZero()).map((s) => s.loteId), ...porLote.keys()]);
    const res: Resultado[] = [];
    const prom = await this.motor.costoEn(tx, art.id, depositoId);
    let total = new D(0);
    const mover = async (m: Movimiento, dif: Dec) => {
      if (dif.gt(0) && prom.isZero()) throw new BadRequestException(`El artículo ${art.codigo} no tiene costo: cárguelo con inventario inicial`);
      const x = await this.motor.mover(tx, m);
      await this.contabilizar(tx, p, [x], merc, dif.gt(0) ? sobrantes : faltantes);
      res.push(x);
      total = total.plus(dif);
    };
    // Primero las salidas (faltantes), después las entradas (sobrantes y lotes nuevos)
    const difs = [...ids].map((loteId) => ({ loteId, dif: (porLote.get(loteId) ?? new D(0)).minus(saldos.find((s) => s.loteId === loteId)?.cantidad ?? 0) })).filter((x) => !x.dif.isZero());
    for (const { loteId, dif } of difs.filter((x) => x.dif.lt(0)))
      await mover({ ...base, articuloId: art.id, depositoId, cantidad: dif, tipo: 'INVENTARIO', origenRenglonId: r.id, loteId }, dif);
    for (const { loteId, dif } of difs.filter((x) => x.dif.gt(0)))
      await mover({ ...base, articuloId: art.id, depositoId, cantidad: dif, costoUnitario: prom, tipo: 'INVENTARIO', origenRenglonId: r.id, loteId }, dif);
    for (const n of nuevos.filter((x) => x.cantidad.gt(0))) {
      const lote = await resolverEntrada(tx, empresaId, art, n);
      await mover({ ...base, articuloId: art.id, depositoId, cantidad: n.cantidad, costoUnitario: prom, tipo: 'INVENTARIO', origenRenglonId: r.id, loteId: lote.id }, n.cantidad);
    }
    await tx.documentoStockRenglon.update({ where: { id: r.id }, data: { cantidad: total } });
    return res;
  }

  /** Mercaderías contra la cuenta del documento por cada movimiento, y las regularizaciones contra el costo de lo vendido. */
  private async contabilizar(tx: TxEmpresa, p: Partida, res: Resultado[], merc: string, contra: string) {
    for (const r of res) {
      p.agregar(merc, r.importe);
      p.agregar(contra, r.importe.neg());
      if (!r.regularizacion.isZero()) {
        const cmv = await this.conceptos.cuenta(tx, 'COSTO_MERCADERIAS_VENDIDAS');
        p.agregar(merc, r.regularizacion);
        p.agregar(cmv, r.regularizacion.neg());
      }
    }
  }

  anular(id: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      await this.obtener(id, tx);
      await bloquear(tx, 'DocumentoStock', this.tenant.empresaId, [id]);
      const doc = await this.obtener(id, tx);
      if (doc.estado === 'ANULADO') throw new ConflictException('El documento ya está anulado');
      const hoy = new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
      const res = await this.revertir(tx, ORIGEN_DOC, id, hoy);
      const contra = doc.asientoId ? await this.asientos.contraasiento(tx, doc.asientoId, hoy, `Anulación: ${motivo}`) : null;
      await contabilizarRegularizacion(tx, this.asientos, this.conceptos, res, { fecha: hoy, descripcion: `Regularización de stock - anulación de ${NOMBRE[doc.tipo]} N° ${doc.numero}`, origenTipo: ORIGEN_DOC, origenId: id });
      const final = await tx.documentoStock.update({ where: { id }, data: { estado: 'ANULADO', motivoAnulacion: motivo, asientoAnulacionId: contra?.id ?? null }, include: { renglones: true } });
      await this.auditoria.registrar(tx, { entidad: 'DocumentoStock', entidadId: id, accion: 'ANULAR', datos: { motivo } });
      return { ...final, advertencias: res.map((r) => r.advertencia).filter((x): x is string => !!x) };
    });
  }

  /** Movimientos inversos (mismo costo e importe) de todo lo que generó un origen. */
  revertir(tx: TxEmpresa, origenTipo: string, origenId: string, fecha: Date) {
    return revertirOrigen(tx, this.motor, origenTipo, origenId, fecha);
  }
}

/** Asiento de las regularizaciones (Mercaderías contra costo de lo vendido) que dejó una operación sin asiento propio para ellas. */
export async function contabilizarRegularizacion(
  tx: TxEmpresa, asientos: AsientosService, conceptos: ConfigComprasService, res: Resultado[],
  d: { fecha: Date; descripcion: string; origenTipo: string; origenId: string },
) {
  const total = res.reduce((s, r) => s.plus(r.regularizacion), cero);
  if (total.isZero()) return null;
  const p = new Partida();
  p.agregar(await conceptos.cuenta(tx, 'MERCADERIAS'), total);
  p.agregar(await conceptos.cuenta(tx, 'COSTO_MERCADERIAS_VENDIDAS'), total.neg());
  return asientos.generar(tx, { ...d, renglones: p.renglones() });
}

/** Movimientos inversos de un origen, con el importe exacto de cada uno. */
export async function revertirOrigen(tx: TxEmpresa, motor: MotorStock, origenTipo: string, origenId: string, fecha: Date): Promise<Resultado[]> {
  const movs = await tx.movimientoStock.findMany({ where: { origenTipo, origenId, anulaAId: null }, orderBy: { creadoEn: 'asc' } });
  return motor.moverVarios(tx, movs.map((m) => ({
    fecha, articuloId: m.articuloId, depositoId: m.depositoId, cantidad: new D(m.cantidad).neg(), costoUnitario: new D(m.costoUnitario),
    importe: new D(m.importe).neg(), tipo: m.tipo, origenTipo, origenId, origenRenglonId: m.origenRenglonId, anulaAId: m.id, regularizar: m.tipo !== 'TRANSFERENCIA', loteId: m.loteId,
  })));
}
