import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { bloquear, fechaAR, MODIFICADO } from '../../compras/comun';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { ErrorFormato } from '../../impuestos/formato/escritor';
import { NumeracionService } from '../../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { periodoAbierto } from '../../contabilidad/periodos/control';
import { verificarFechaAbierta } from '../../conciliacion/bloqueo';
import { AlcanceSucursalService } from '../../tesoreria/sucursales/alcance.service';
import { OrdenesPagoService } from '../ordenes/ordenes-pago.service';
import { PagoService } from '../ordenes/pago.service';
import { DatosConfirmarLote, DatosGenerarLote } from './dto';
import { armarArchivo } from './formato-pago';
import { FormatosPagoService } from './formatos-pago.service';

const D = Prisma.Decimal;
const numeroOp = (n: number | null) => `0001-${String(n ?? 0).padStart(8, '0')}`;
const NO_ENCONTRADO = 'Lote de pago no encontrado';
/** Un error de negocio al operar una orden del lote lleva el número de la orden (revisión E65). */
async function conOrden<T>(numero: number | null, f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof BadRequestException || e instanceof ConflictException) {
      const m = (e.getResponse() as { message?: unknown }).message;
      const texto = `OP ${numeroOp(numero)}: ${Array.isArray(m) ? m.join(', ') : String(m ?? e.message)}`;
      throw new HttpException({ statusCode: e.getStatus(), message: texto }, e.getStatus());
    }
    throw e;
  }
}
const aaaammdd = (f: Date) => f.toISOString().slice(0, 10).replace(/-/g, '');

/** Lotes de pago por archivo bancario (E65): generar (órdenes enviadas al banco) y confirmar (pagadas o rechazadas). */
@Injectable()
export class LotesPagoService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly ordenes: OrdenesPagoService,
    private readonly pago: PagoService,
    private readonly formatos: FormatosPagoService,
    private readonly numeracion: NumeracionService,
    private readonly auditoria: AuditoriaService,
    private readonly alcance: AlcanceSucursalService,
    private readonly cls: ClsService,
  ) {}

  private get usuario() {
    return this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId;
  }

  /** Cuenta bancaria propia; los usuarios de sucursal no operan bancos (404). */
  private async cuenta(tx: TxEmpresa, id: string) {
    const c = this.alcance.sucursalUsuario() ? null : await tx.cuentaBancaria.findUnique({ where: { id }, include: { banco: true } });
    if (!c) throw new NotFoundException('Cuenta bancaria no encontrada');
    return c;
  }

  /** Órdenes aprobadas con las retenciones estimadas a la fecha de pago (cada una sola, sin acumular entre ellas). */
  async candidatas(cuentaBancariaId: string, fechaPago: Date) {
    await this.cuenta(this.tenant.db, cuentaBancariaId);
    const ops = await this.tenant.db.ordenPago.findMany({ where: { estado: 'APROBADA' }, include: { tercero: true }, orderBy: { numero: 'asc' } });
    const out = [];
    for (const op of ops) {
      const p = await this.ordenes.previsualizarRetenciones(op.id, fechaPago);
      out.push({
        id: op.id, numero: op.numero, version: op.version, proveedor: op.tercero.razonSocial, cbu: op.tercero.cbu,
        totalCancelarPesos: op.totalCancelarPesos, totalRetenciones: new D(p.totalRetenciones), netoPagar: new D(p.netoPagar),
        motivo: op.tercero.cbu ? null : 'El proveedor no tiene CBU',
      });
    }
    return out;
  }

  /** Bloquea las órdenes y sus proveedores, en orden de id (orden de bloqueo: lote → órdenes → terceros). */
  private async bloquearOrdenes(tx: TxEmpresa, ids: string[]) {
    const empresaId = this.tenant.empresaId;
    await bloquear(tx, 'OrdenPago', empresaId, [...ids].sort());
    const ops = await tx.ordenPago.findMany({ where: { id: { in: ids } }, include: { tercero: true } });
    await bloquear(tx, 'Tercero', empresaId, [...new Set(ops.map((o) => o.terceroId))].sort());
    return ops;
  }

  generar(d: DatosGenerarLote) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const cuenta = await this.cuenta(tx, d.cuentaBancariaId);
      if (!cuenta.activa) throw new BadRequestException('La cuenta bancaria no está activa');
      if (cuenta.monedaCodigo !== 'ARS') throw new BadRequestException('El lote solo admite cuentas en pesos');
      const formato = await this.formatos.obtener(tx, cuenta.id);
      if (!formato) throw new BadRequestException('La cuenta no tiene formato de archivo de pago');

      const ops = await this.bloquearOrdenes(tx, d.ordenes.map((o) => o.id));
      for (const pedida of d.ordenes) {
        const op = ops.find((o) => o.id === pedida.id);
        if (!op) throw new NotFoundException('Orden de pago no encontrada');
        if (op.estado !== 'APROBADA') throw new BadRequestException(`La orden ${numeroOp(op.numero)} no está aprobada`);
        if (op.version !== pedida.version) throw new ConflictException(MODIFICADO);
        if (!op.tercero.cbu) throw new BadRequestException(`El proveedor ${op.tercero.razonSocial} no tiene CBU`);
        // E150: lo que impediría confirmar se controla al generar (el banco ya habría pagado)
        if (d.fechaPago < op.fecha) throw new BadRequestException(`La fecha de pago no puede ser anterior a la de la orden ${numeroOp(op.numero)} (${fechaAR(op.fecha)})`);
      }

      // Fecha de pago abierta en la conciliación y en la contabilidad: si no, el lote no se podría confirmar (revisión E65)
      await verificarFechaAbierta(tx, cuenta.id, d.fechaPago);
      await periodoAbierto(tx, empresaId, d.fechaPago);

      // Una después de la otra, por número: cada una ve a las anteriores (enviadas) en el acumulado de Ganancias
      const ordenadas = [...ops].sort((a, b) => (a.numero ?? 0) - (b.numero ?? 0));
      const renglones = [];
      for (const op of ordenadas) {
        const rets = await this.ordenes.calcularRetenciones(tx, op.id, d.fechaPago);
        const { totalRetenciones, netoPagar } = await this.ordenes.guardarRetenciones(tx, op.id, rets, op.totalCancelarPesos);
        if (netoPagar.lte(0)) throw new BadRequestException(`La orden ${numeroOp(op.numero)} no tiene importe a transferir`);
        await tx.ordenPago.update({ where: { id: op.id }, data: { estado: 'ENVIADA_BANCO', fechaPago: d.fechaPago, totalRetenciones, netoPagar, version: { increment: 1 } } });
        renglones.push({ op, importe: netoPagar });
      }

      const numero = await this.numeracion.siguiente(tx, 'LOTE-PAGO', 0);
      const empresa = await tx.empresa.findUniqueOrThrow({ where: { id: empresaId } });
      let armado;
      try {
        armado = armarArchivo(formato, {
          empresa: { cuit: empresa.cuit, razonSocial: empresa.razonSocial }, cuenta: { cbu: cuenta.cbu ?? '', numero: cuenta.numero },
          fechaPago: d.fechaPago, numeroLote: numero, generado: new Date(),
          renglones: renglones.map(({ op, importe }) => ({
            cuit: op.tercero.cuit, razonSocial: op.tercero.razonSocial, cbu: op.tercero.cbu!, alias: op.tercero.alias, email: op.tercero.email,
            importe: importe.toFixed(2), numeroOp: op.numero ?? 0,
          })),
        });
      } catch (e) {
        if (e instanceof ErrorFormato) {
          const registro = /del registro (\d+)/.exec(e.message);
          const op = registro ? renglones[Number(registro[1]) - 1]?.op : undefined;
          throw new BadRequestException(op ? `${e.message} (OP ${numeroOp(op.numero)})` : e.message);
        }
        throw e;
      }
      const total = renglones.reduce((s, r) => s.plus(r.importe), new D(0));
      const lote = await tx.lotePago.create({
        data: {
          empresaId, numero, cuentaBancariaId: cuenta.id, fechaPago: d.fechaPago, cantidad: renglones.length, total,
          nombreArchivo: `pagos-${numero}-${aaaammdd(d.fechaPago)}.${formato.extension}`, archivo: new Uint8Array(armado.contenido), creadoPor: this.usuario,
          ordenes: {
            create: renglones.map(({ op, importe }) => ({ empresaId, ordenPagoId: op.id, importe, cbu: op.tercero.cbu!, cuit: op.tercero.cuit, razonSocial: op.tercero.razonSocial })),
          },
        },
      });
      await this.auditoria.registrar(tx, { entidad: 'LotePago', entidadId: lote.id, accion: 'CREAR', datos: { numero, ordenes: renglones.length, total: total.toFixed(2) } });
      return { lote: await this.obtener(lote.id, tx), advertencias: armado.advertencias };
    });
  }

  async listar() {
    if (this.alcance.sucursalUsuario()) return [];
    const lotes = await this.tenant.db.lotePago.findMany({ orderBy: { numero: 'desc' }, omit: { archivo: true } });
    const cuentas = await this.tenant.db.cuentaBancaria.findMany({ where: { id: { in: [...new Set(lotes.map((l) => l.cuentaBancariaId))] } }, include: { banco: true } });
    return lotes.map((l) => {
      const c = cuentas.find((x) => x.id === l.cuentaBancariaId);
      return { id: l.id, numero: l.numero, cuenta: c ? `${c.banco.nombre} - ${c.numero}` : '', fechaPago: l.fechaPago, cantidad: l.cantidad, total: l.total, estado: l.estado };
    });
  }

  async obtener(id: string, tx: TxEmpresa = this.tenant.db) {
    const l = this.alcance.sucursalUsuario() ? null : await tx.lotePago.findUnique({ where: { id }, omit: { archivo: true }, include: { ordenes: true } });
    if (!l) throw new NotFoundException(NO_ENCONTRADO);
    const c = await tx.cuentaBancaria.findUnique({ where: { id: l.cuentaBancariaId }, include: { banco: true } });
    const ops = await tx.ordenPago.findMany({ where: { id: { in: l.ordenes.map((o) => o.ordenPagoId) } }, select: { id: true, numero: true, estado: true } });
    const { ordenes, ...resto } = l;
    return {
      ...resto,
      cuenta: c ? `${c.banco.nombre} - ${c.numero}` : '',
      renglones: ordenes
        .map((o) => {
          const op = ops.find((x) => x.id === o.ordenPagoId);
          return { ordenPagoId: o.ordenPagoId, numeroOp: op?.numero ?? null, estadoOp: op?.estado ?? null, razonSocial: o.razonSocial, cuit: o.cuit, cbu: o.cbu, importe: o.importe, resultado: o.resultado, motivoRechazo: o.motivoRechazo };
        })
        .sort((a, b) => (a.numeroOp ?? 0) - (b.numeroOp ?? 0)),
    };
  }

  async archivo(id: string) {
    const l = this.alcance.sucursalUsuario() ? null : await this.tenant.db.lotePago.findUnique({ where: { id }, select: { nombreArchivo: true, archivo: true } });
    if (!l) throw new NotFoundException(NO_ENCONTRADO);
    return l;
  }

  /** Bloquea el lote y verifica versión y estado generado. */
  private async loteGenerado(tx: TxEmpresa, id: string, version: number) {
    // Los usuarios de sucursal no operan bancos (404, como las cuentas)
    if (this.alcance.sucursalUsuario()) throw new NotFoundException(NO_ENCONTRADO);
    await bloquear(tx, 'LotePago', this.tenant.empresaId, [id]);
    const l = await tx.lotePago.findUnique({ where: { id }, include: { ordenes: true }, omit: { archivo: true } });
    if (!l) throw new NotFoundException(NO_ENCONTRADO);
    if (l.version !== version) throw new ConflictException(MODIFICADO);
    if (l.estado !== 'GENERADO') throw new BadRequestException('El lote no está generado');
    return l;
  }

  confirmar(id: string, d: DatosConfirmarLote) {
    return this.tenant.transaccion(async (tx) => {
      const lote = await this.loteGenerado(tx, id, d.version);
      for (const r of d.rechazadas)
        if (!lote.ordenes.some((o) => o.ordenPagoId === r.ordenPagoId)) throw new BadRequestException('La orden rechazada no está en el lote');
      const ops = await this.bloquearOrdenes(tx, lote.ordenes.map((o) => o.ordenPagoId));
      const ordenados = [...lote.ordenes].sort((a, b) => (ops.find((o) => o.id === a.ordenPagoId)?.numero ?? 0) - (ops.find((o) => o.id === b.ordenPagoId)?.numero ?? 0));
      for (const r of ordenados) {
        const rechazo = d.rechazadas.find((x) => x.ordenPagoId === r.ordenPagoId);
        const numero = ops.find((o) => o.id === r.ordenPagoId)?.numero ?? null;
        if (rechazo) {
          await conOrden(numero, () => this.ordenes.volverAAprobada(tx, r.ordenPagoId));
          await tx.lotePagoOrden.update({ where: { id: r.id }, data: { resultado: 'RECHAZADA', motivoRechazo: rechazo.motivo } });
          continue;
        }
        const op = await tx.ordenPago.findUniqueOrThrow({ where: { id: r.ordenPagoId } });
        await conOrden(numero, () =>
          this.pago.pagarEnTx(
            tx, op.id, op.version, lote.fechaPago,
            [{ tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: r.importe.toNumber(), cuentaBancariaId: lote.cuentaBancariaId, referencia: `Lote de pago ${lote.numero}` }],
            { lote: true },
          ),
        );
        await tx.lotePagoOrden.update({ where: { id: r.id }, data: { resultado: 'PAGADA' } });
      }
      await tx.lotePago.update({ where: { id }, data: { estado: 'CONFIRMADO', confirmadoPor: this.usuario, confirmadoEn: new Date(), version: { increment: 1 } } });
      await this.auditoria.registrar(tx, { entidad: 'LotePago', entidadId: id, accion: 'MODIFICAR', datos: { confirmado: true, rechazadas: d.rechazadas.length } });
      return this.obtener(id, tx);
    });
  }

  anular(id: string, version: number, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      const lote = await this.loteGenerado(tx, id, version);
      const ops = await this.bloquearOrdenes(tx, lote.ordenes.map((o) => o.ordenPagoId));
      for (const r of lote.ordenes) await conOrden(ops.find((o) => o.id === r.ordenPagoId)?.numero ?? null, () => this.ordenes.volverAAprobada(tx, r.ordenPagoId));
      await tx.lotePago.update({ where: { id }, data: { estado: 'ANULADO', motivoAnulacion: motivo, version: { increment: 1 } } });
      await this.auditoria.registrar(tx, { entidad: 'LotePago', entidadId: id, accion: 'ANULAR', datos: { motivo } });
      return this.obtener(id, tx);
    });
  }
}
