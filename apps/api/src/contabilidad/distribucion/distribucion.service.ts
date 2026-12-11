import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import type { Ejercicio } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { bloquear } from '../../compras/comun';
import { ConfigComprasService } from '../../compras/config/config-compras.service';
import type { ConceptoCuenta } from '../../compras/config/conceptos';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { AsientosService, RenglonAsiento } from '../asientos/asientos.service';
import { D, Dec } from '../consultas/saldos';

export const DESTINOS = ['RESERVA_LEGAL', 'RESERVA_FACULTATIVA', 'DIVIDENDO_EFECTIVO', 'DIVIDENDO_ACCIONES', 'HONORARIOS_DIRECTORES', 'ABSORCION_PERDIDAS'] as const;
export type Destino = (typeof DESTINOS)[number];
const CONCEPTO_DESTINO: Record<Destino, ConceptoCuenta> = {
  RESERVA_LEGAL: 'RESERVA_LEGAL',
  RESERVA_FACULTATIVA: 'RESERVAS_FACULTATIVAS',
  DIVIDENDO_EFECTIVO: 'DIVIDENDOS_A_PAGAR',
  DIVIDENDO_ACCIONES: 'CAPITAL_SOCIAL',
  HONORARIOS_DIRECTORES: 'HONORARIOS_DIRECTORES',
  ABSORCION_PERDIDAS: 'RESULTADOS_NO_ASIGNADOS',
};
export const ORIGEN_DISTRIBUCION = 'DISTRIBUCION_RESULTADOS';

export interface DatosDistribucion {
  ejercicioId: string;
  fecha: Date;
  acta?: string | null;
  confirmarReservaMenor?: boolean;
  destinos: { destino: Destino; importe: number; cuentaContableId?: string }[];
}

const r2 = (d: Dec) => d.toDecimalPlaces(2, D.ROUND_HALF_UP);
const min = (a: Dec, b: Dec) => (a.lt(b) ? a : b);
const max0 = (a: Dec) => (a.gt(0) ? a : new D(0));

@Injectable()
export class DistribucionResultadosService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly asientos: AsientosService,
    private readonly conceptos: ConfigComprasService,
    private readonly auditoria: AuditoriaService,
    private readonly cls: ClsService,
  ) {}

  /** Saldo (debe − haber) de las cuentas indicadas y sus descendientes en el ejercicio, hasta la fecha inclusive. */
  private async saldo(tx: TxEmpresa, cuentaIds: string[], ejercicioId: string, fecha: Date, distribuido: string, conDescendientes = false): Promise<Dec> {
    let ids = cuentaIds;
    if (conDescendientes) {
      const raices = await tx.cuentaContable.findMany({ where: { id: { in: cuentaIds } } });
      const todas = await tx.cuentaContable.findMany({ where: { OR: raices.map((r) => ({ codigo: { startsWith: `${r.codigo}.` } })) } });
      ids = [...cuentaIds, ...todas.map((c) => c.id)];
    }
    const s = await tx.asientoRenglon.aggregate({
      where: { cuentaContableId: { in: ids }, asiento: { ejercicioId, fecha: { lte: fecha }, tipo: { notIn: ['CIERRE', 'REFUNDICION'] }, NOT: { origenTipo: ORIGEN_DISTRIBUCION, origenId: distribuido } } },
      _sum: { debe: true, haber: true },
    });
    return (s._sum.debe ?? new D(0)).minus(s._sum.haber ?? new D(0));
  }

  /** Ejercicio distribuido (cerrado, sin distribución vigente) y ejercicio de la asamblea (el siguiente). */
  private async ejercicios(tx: TxEmpresa, ejercicioId: string, fecha: Date): Promise<{ e: Ejercicio; sig: Ejercicio }> {
    const e = await tx.ejercicio.findUnique({ where: { id: ejercicioId } });
    if (!e) throw new NotFoundException('Ejercicio no encontrado');
    if (e.estado !== 'CERRADO') throw new BadRequestException('Cierre el ejercicio antes de distribuir su resultado');
    if (await tx.distribucionResultados.count({ where: { ejercicioId, anuladoEn: null } }))
      throw new BadRequestException(`El resultado del ejercicio ${e.numero} ya fue distribuido`);
    const sig = await tx.ejercicio.findFirst({ where: { numero: e.numero + 1 } });
    if (!sig || fecha < sig.desde || fecha > sig.hasta) throw new BadRequestException('La asamblea debe ser en el ejercicio siguiente al distribuido');
    return { e, sig };
  }

  private async calcular(tx: TxEmpresa, ejercicioId: string, fecha: Date) {
    const { e, sig } = await this.ejercicios(tx, ejercicioId, fecha);
    const cuentas = {} as Record<Destino, string>;
    for (const d of DESTINOS) cuentas[d] = await this.conceptos.cuenta(tx, CONCEPTO_DESTINO[d]);
    const resultadoId = await this.conceptos.cuenta(tx, 'RESULTADO_DEL_EJERCICIO');
    const configuradas = new Map((await tx.cuentaContable.findMany({ where: { id: { in: [...Object.values(cuentas), resultadoId] } } })).map((c) => [c.id, c]));
    const verificar = (id: string, concepto: ConceptoCuenta, tipo: 'PATRIMONIO_NETO' | 'PASIVO') => {
      const c = configuradas.get(id);
      if (!c || !c.imputable || c.tipo !== tipo) throw new BadRequestException(`La cuenta configurada para ${concepto} debe ser imputable y de ${tipo === 'PASIVO' ? 'pasivo' : 'patrimonio neto'}`);
      return c;
    };
    for (const d of DESTINOS) verificar(cuentas[d], CONCEPTO_DESTINO[d], d === 'DIVIDENDO_EFECTIVO' || d === 'HONORARIOS_DIRECTORES' ? 'PASIVO' : 'PATRIMONIO_NETO');
    verificar(resultadoId, 'RESULTADO_DEL_EJERCICIO', 'PATRIMONIO_NETO');
    const capitalSocial = verificar(cuentas.DIVIDENDO_ACCIONES, 'CAPITAL_SOCIAL', 'PATRIMONIO_NETO');
    const rubroCapital = capitalSocial.padreId ?? capitalSocial.id;
    // Las distribuciones anteriores del mismo ejercicio (anuladas) y sus contraasientos no cuentan, sea cual sea su fecha
    const resultado = (await this.saldo(tx, [resultadoId], sig.id, fecha, e.id)).neg();
    const perdidas = max0(await this.saldo(tx, [cuentas.ABSORCION_PERDIDAS], sig.id, fecha, e.id));
    const capital = (await this.saldo(tx, [rubroCapital], sig.id, fecha, e.id, true)).neg();
    const reservaActual = (await this.saldo(tx, [cuentas.RESERVA_LEGAL], sig.id, fecha, e.id)).neg();
    const absorcion = resultado.gt(0) ? min(perdidas, resultado) : new D(0);
    const base = r2(resultado.minus(absorcion).mul('0.05'));
    const tope = max0(r2(capital.mul('0.2')).minus(reservaActual));
    const reservaLegal = base.gt(0) ? min(base, tope) : new D(0);
    return { e, sig, resultadoId, cuentas, resultado, perdidas, capital, reservaActual, absorcion, reservaLegal };
  }

  async previa(ejercicioId: string, fecha: Date) {
    const c = await this.calcular(this.tenant.db, ejercicioId, fecha);
    return {
      ejercicio: { id: c.e.id, numero: c.e.numero, desde: c.e.desde, hasta: c.e.hasta },
      resultado: c.resultado.toString(), perdidasAcumuladas: c.perdidas.toString(), absorcionSugerida: c.absorcion.toString(),
      reservaLegalSugerida: c.reservaLegal.toString(), capital: c.capital.toString(), reservaLegalActual: c.reservaActual.toString(),
      cuentas: c.cuentas, avisos: c.resultado.gt(0) ? [] : ['No hay resultado positivo para distribuir'],
    };
  }

  registrar(d: DatosDistribucion) {
    return this.tenant.transaccion(async (tx) => {
      await bloquear(tx, 'Ejercicio', this.tenant.empresaId, [d.ejercicioId]);
      const c = await this.calcular(tx, d.ejercicioId, d.fecha);
      if (c.resultado.isZero()) throw new BadRequestException('No hay resultado para distribuir');
      const renglones: RenglonAsiento[] = [];
      const detalle: { destino: Destino; importe: string; cuentaContableId: string }[] = [];
      if (c.resultado.lt(0)) {
        if (d.destinos.length) throw new BadRequestException('Con pérdida no hay destinos para distribuir');
        renglones.push({ cuentaContableId: c.cuentas.ABSORCION_PERDIDAS, debe: c.resultado.neg().toFixed(2) }, { cuentaContableId: c.resultadoId, haber: c.resultado.neg().toFixed(2) });
      } else {
        let total = new D(0);
        let legal = new D(0);
        let absorcion = new D(0);
        for (const x of d.destinos) {
          const importe = r2(new D(x.importe));
          const cuentaContableId = x.cuentaContableId ?? c.cuentas[x.destino];
          if (x.cuentaContableId) {
            const cta = await tx.cuentaContable.findUnique({ where: { id: x.cuentaContableId } });
            if (!cta || !cta.imputable || !cta.activa) throw new BadRequestException('La cuenta del destino debe ser imputable y activa');
            if (cta.tipo !== 'PATRIMONIO_NETO' && cta.tipo !== 'PASIVO') throw new BadRequestException('La cuenta del destino debe ser de patrimonio neto o pasivo');
          }
          total = total.plus(importe);
          if (x.destino === 'RESERVA_LEGAL') legal = legal.plus(importe);
          if (x.destino === 'ABSORCION_PERDIDAS') absorcion = absorcion.plus(importe);
          detalle.push({ destino: x.destino, importe: importe.toString(), cuentaContableId });
          renglones.push({ cuentaContableId, haber: importe.toFixed(2) });
        }
        if (total.gt(c.resultado)) throw new BadRequestException('Los destinos superan el resultado a distribuir');
        if (absorcion.gt(c.perdidas)) throw new BadRequestException('La absorción supera las pérdidas acumuladas');
        // Art. 71: con pérdidas sin absorber no se distribuyen ganancias (sí la reserva legal y los honorarios)
        const distribuye = d.destinos.some((x) => x.destino === 'DIVIDENDO_EFECTIVO' || x.destino === 'DIVIDENDO_ACCIONES' || x.destino === 'RESERVA_FACULTATIVA');
        if (distribuye && absorcion.lt(c.perdidas)) throw new BadRequestException('Absorba primero las pérdidas acumuladas (art. 71, ley 19.550)');
        if (legal.lt(c.reservaLegal) && !d.confirmarReservaMenor) throw new BadRequestException(`La reserva legal es menor que la mínima de ley (${c.reservaLegal.toString()})`);
        const remanente = c.resultado.minus(total);
        if (remanente.gt(0)) renglones.push({ cuentaContableId: c.cuentas.ABSORCION_PERDIDAS, haber: remanente.toFixed(2) });
        renglones.unshift({ cuentaContableId: c.resultadoId, debe: c.resultado.toFixed(2) });
      }
      const ultimo = await tx.distribucionResultados.findFirst({ orderBy: { numero: 'desc' } });
      const numero = (ultimo?.numero ?? 0) + 1;
      const asiento = await this.asientos.generar(tx, {
        fecha: d.fecha, descripcion: `Distribución de resultados - ejercicio ${c.e.numero}${d.acta ? ` - ${d.acta}` : ''}`,
        origenTipo: ORIGEN_DISTRIBUCION, origenId: c.e.id, renglones,
      });
      const usuario = this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId;
      const r = await tx.distribucionResultados.create({
        data: {
          empresaId: this.tenant.empresaId, numero, ejercicioId: c.e.id, fecha: d.fecha, acta: d.acta || null,
          resultado: c.resultado, detalle, asientoId: asiento.id, creadoPor: usuario,
        },
      });
      await this.auditoria.registrar(tx, { entidad: 'DistribucionResultados', entidadId: r.id, accion: 'CREAR', datos: { numero, ejercicio: c.e.numero, detalle } });
      return this.vista(r, c.e.numero);
    });
  }

  anular(id: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      const previo = await tx.distribucionResultados.findUnique({ where: { id } });
      if (!previo) throw new NotFoundException('Distribución no encontrada');
      await bloquear(tx, 'Ejercicio', this.tenant.empresaId, [previo.ejercicioId]);
      const d = await tx.distribucionResultados.findUniqueOrThrow({ where: { id } });
      if (d.anuladoEn) throw new BadRequestException('La distribución ya está anulada');
      const hoy = new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
      const e = await tx.ejercicio.findUniqueOrThrow({ where: { id: d.ejercicioId } });
      await this.asientos.contraasiento(tx, d.asientoId, hoy < d.fecha ? d.fecha : hoy, `Anulación de la distribución de resultados - ejercicio ${e.numero}`);
      const r = await tx.distribucionResultados.update({ where: { id }, data: { anuladoEn: new Date(), motivoAnulacion: motivo } });
      await this.auditoria.registrar(tx, { entidad: 'DistribucionResultados', entidadId: id, accion: 'ANULAR', datos: { motivo } });
      return this.vista(r, e.numero);
    });
  }

  async listar() {
    const db = this.tenant.db;
    const ds = await db.distribucionResultados.findMany({ orderBy: { numero: 'desc' } });
    const ejercicios = new Map((await db.ejercicio.findMany()).map((e) => [e.id, e.numero]));
    return ds.map((d) => this.vista(d, ejercicios.get(d.ejercicioId) ?? null));
  }

  private vista(d: { id: string; numero: number; ejercicioId: string; fecha: Date; acta: string | null; resultado: Dec; detalle: unknown; asientoId: string; anuladoEn: Date | null; motivoAnulacion: string | null }, ejercicio: number | null) {
    return {
      id: d.id, numero: d.numero, ejercicioId: d.ejercicioId, ejercicio, fecha: d.fecha.toISOString().slice(0, 10), acta: d.acta,
      resultado: d.resultado.toString(), detalle: d.detalle, asientoId: d.asientoId, anuladoEn: d.anuladoEn, motivoAnulacion: d.motivoAnulacion,
    };
  }
}
