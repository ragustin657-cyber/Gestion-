import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { ClsService } from 'nestjs-cls';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { AsientosService } from '../contabilidad/asientos/asientos.service';
import { CLAVE_CONTEXTO, ContextoRequest } from '../contexto/contexto';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { AmortizacionService, bloquearBienes } from './amortizacion.service';
import { BienesService } from './bienes.service';
import { acumuladaPorParte, componentesValor, DatosBien, finDeVida, mesDe, sumarMeses } from './calculo';

const D = Prisma.Decimal;
const hoy = () => new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
const mmaaaa = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;

export const esquemaMejora = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida').transform((s) => new Date(`${s}T00:00:00Z`)),
  descripcion: z.string().trim().min(1, 'Requerido').max(200),
  importe: z.number().positive('Debe ser mayor que cero'),
  mesesAdicionales: z.number().int('Debe ser un número entero').min(0, 'No puede ser negativo').max(1200, 'No puede superar 1200').default(0),
  cuentaContrapartidaId: z.string().uuid('Valor inválido'),
});
export type DatosMejora = z.infer<typeof esquemaMejora>;

/** E85: revalúo técnico (valor residual según el tasador a la fecha). */
export const esquemaRevaluo = z.object({
  fecha: esquemaMejora.shape.fecha,
  descripcion: z.string().trim().min(1, 'Requerido').max(200).default('Revalúo técnico'),
  valorRevaluado: z.number().min(0, 'No puede ser negativo'),
  mesesAdicionales: esquemaMejora.shape.mesesAdicionales,
  cuentaContrapartidaId: esquemaMejora.shape.cuentaContrapartidaId,
});
export type DatosRevaluo = z.infer<typeof esquemaRevaluo>;
type Tipo = 'MEJORA' | 'REVALUO';

/** E84: mejoras que suman valor y extienden la vida útil de un bien. */
@Injectable()
export class MejorasService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly asientos: AsientosService,
    private readonly amortizacion: AmortizacionService,
    private readonly bienes: BienesService,
    private readonly auditoria: AuditoriaService,
    private readonly cls: ClsService,
  ) {}

  crear(bienId: string, d: DatosMejora) {
    return this.registrar(bienId, d, 'MEJORA', () => new D(d.importe));
  }

  /** E85: la diferencia entre el valor revaluado y el residual contable entra como un ajuste de valor desde su mes. */
  revaluar(bienId: string, d: DatosRevaluo) {
    return this.registrar(bienId, { ...d, importe: 0 }, 'REVALUO', (residual, valorResidual) => {
      const v = new D(d.valorRevaluado);
      if (v.lessThan(valorResidual)) throw new BadRequestException('El valor revaluado no puede ser menor que el valor residual del bien');
      const importe = v.minus(residual).toDecimalPlaces(2);
      if (importe.isZero()) throw new BadRequestException('El valor revaluado es igual al residual contable');
      return importe;
    });
  }

  private registrar(bienId: string, d: DatosMejora, tipo: Tipo, calcularImporte: (residual: Prisma.Decimal, valorResidual: Prisma.Decimal) => Prisma.Decimal) {
    const nombre = tipo === 'REVALUO' ? 'El revalúo' : 'La mejora';
    return this.tenant.transaccion(async (tx) => {
      await bloquearBienes(tx, this.tenant.empresaId);
      const b = await tx.bienUso.findUnique({ where: { id: bienId }, include: { rubro: true, mejoras: true } });
      if (!b) throw new NotFoundException('Bien de uso inexistente');
      if (b.estado === 'BAJA') throw new BadRequestException('El bien está dado de baja');
      const mes = mesDe(d.fecha);
      if (mes < mesDe(b.fechaAlta)) throw new BadRequestException(`${nombre} no puede ser anterior al alta`);
      if (mes > mesDe(hoy())) throw new BadRequestException(`${nombre} no puede ser de un mes futuro`);
      // La venta en emisión dará de baja el valor que tenga el bien al pedir el CAE
      const enVenta = await tx.comprobanteVentaRenglon.findFirst({ where: { bienUsoId: bienId, comprobante: { emisionEnCurso: { not: null }, estado: { not: 'AUTORIZADO' } } } });
      if (enVenta) throw new BadRequestException(`El bien N° ${b.numero} se está vendiendo: no se le agregan ${tipo === 'REVALUO' ? 'revalúos' : 'mejoras'}`);
      if (b.fechaAmortizacionInicial && mes <= mesDe(b.fechaAmortizacionInicial)) throw new BadRequestException(`${nombre} debe ser posterior a la amortización acumulada de la carga inicial`);
      if (b.mejoras.some((m) => mesDe(m.fecha) > mes)) throw new BadRequestException('Hay una mejora o un revalúo posterior: se cargan en orden');
      if (await tx.amortizacionBien.count({ where: { bienId, mes: { gte: mes }, proceso: { estado: 'VIGENTE' } } })) throw new BadRequestException(`El bien tiene amortizaciones desde ${mmaaaa(mes)}: anúlelas primero`);
      const anterior = sumarMeses(mes, -1);
      if (!(await this.amortizacion.pendienteHasta(tx, bienId, anterior)).isZero()) throw new BadRequestException(`Genere primero la amortización de ${mmaaaa(anterior)}`);
      const datos = { ...b, mejoras: b.mejoras.map((m) => ({ fecha: m.fecha, importe: m.importe, mesesAdicionales: m.mesesAdicionales })) };
      if (finDeVida(datos) < mes && d.mesesAdicionales === 0) throw new BadRequestException(`El bien ya terminó su vida útil: indique los meses que extiende ${tipo === 'REVALUO' ? 'el revalúo' : 'la mejora'}`);
      const contra = await tx.cuentaContable.findUnique({ where: { id: d.cuentaContrapartidaId } });
      if (!contra || !contra.imputable) throw new BadRequestException('La cuenta de contrapartida debe ser imputable');
      if (contra.id === b.rubro.cuentaOrigenId) throw new BadRequestException('La contrapartida no puede ser la cuenta del rubro');
      const importe = calcularImporte(tipo === 'REVALUO' ? await this.residualRevaluo(tx, datos, bienId, mes) : new D(0), new D(b.valorResidual)).toDecimalPlaces(2);
      const m = await tx.mejoraBienUso.create({
        data: { empresaId: this.tenant.empresaId, bienId, tipo, fecha: d.fecha, descripcion: d.descripcion, importe, mesesAdicionales: d.mesesAdicionales, cuentaContrapartidaId: contra.id, creadoPor: this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId },
      });
      // Un revalúo negativo va al revés: la contrapartida al debe y la cuenta del rubro al haber
      const abs = importe.abs().toFixed(2);
      const [debe, haber] = importe.isNegative() ? [contra.id, b.rubro.cuentaOrigenId] : [b.rubro.cuentaOrigenId, contra.id];
      const asiento = await this.asientos.generar(tx, {
        fecha: d.fecha,
        descripcion: tipo === 'REVALUO' ? `Revalúo técnico del bien de uso N° ${b.numero}` : `Mejora del bien de uso N° ${b.numero} - ${d.descripcion}`,
        origenTipo: tipo === 'REVALUO' ? 'BIEN_USO_REVALUO' : 'BIEN_USO_MEJORA', origenId: m.id,
        renglones: [{ cuentaContableId: debe, debe: abs }, { cuentaContableId: haber, haber: abs }],
      });
      await tx.mejoraBienUso.update({ where: { id: m.id }, data: { asientoId: asiento.id } });
      await this.auditoria.registrar(tx, { entidad: 'BienUso', entidadId: bienId, accion: 'MODIFICAR', datos: { [tipo === 'REVALUO' ? 'revaluo' : 'mejora']: { ...d, importe: importe.toFixed(2), fecha: d.fecha.toISOString().slice(0, 10) } } });
      return this.bienes.obtener(bienId, tx);
    });
  }

  /**
   * Residual contable al mes del revalúo. Si la empresa aplica el ajuste por inflación, cada parte (bien, mejoras,
   * revalúos anteriores) se reexpresa desde su origen al mes del revalúo, para que el bien quede en el valor revaluado.
   */
  private async residualRevaluo(tx: TxEmpresa, b: DatosBien, bienId: string, mes: string) {
    const registros = await tx.amortizacionBien.findMany({ where: { bienId, proceso: { estado: 'VIGENTE' } }, select: { mes: true, importe: true } });
    const acum = acumuladaPorParte(b, registros);
    const partes = componentesValor(b, mes).map((c) => ({ origen: c.origen, residual: c.valor.minus(acum.get(c.origen) ?? 0) }));
    if (!(await tx.configAjusteInflacion.findFirst())) return partes.reduce((t, p) => t.plus(p.residual), new D(0));
    const indices = new Map((await tx.indiceInflacion.findMany()).map((i) => [`${i.anio}-${String(i.mes).padStart(2, '0')}`, new D(i.valor)]));
    const faltan = [...new Set([...partes.map((p) => p.origen), mes])].filter((m) => !indices.has(m)).sort();
    if (faltan.length) throw new BadRequestException(`Faltan los índices de: ${faltan.map(mmaaaa).join(', ')}: cárguelos para calcular el residual reexpresado`);
    return partes.reduce((t, p) => t.plus(p.residual.times(indices.get(mes)!).div(indices.get(p.origen)!)), new D(0)).toDecimalPlaces(2);
  }

  /** Solo la última mejora del bien y sin amortizaciones desde su mes. */
  eliminar(bienId: string, mejoraId: string) {
    return this.tenant.transaccion(async (tx) => {
      await bloquearBienes(tx, this.tenant.empresaId);
      const m = await tx.mejoraBienUso.findFirst({ where: { id: mejoraId, bienId } });
      if (!m) throw new NotFoundException('Mejora o revalúo inexistente');
      const b = await tx.bienUso.findUniqueOrThrow({ where: { id: bienId } });
      if (b.estado === 'BAJA') throw new BadRequestException('El bien está dado de baja: anule primero la baja');
      const ultima = await tx.mejoraBienUso.findFirst({ where: { bienId }, orderBy: [{ fecha: 'desc' }, { creadoEn: 'desc' }] });
      if (ultima!.id !== m.id) throw new BadRequestException('Solo se puede eliminar la última mejora o revalúo');
      const mes = mesDe(m.fecha);
      if (await tx.amortizacionBien.count({ where: { bienId, mes: { gte: mes }, proceso: { estado: 'VIGENTE' } } })) throw new BadRequestException(`El bien tiene amortizaciones desde ${mmaaaa(mes)}: anúlelas primero`);
      if (m.asientoId) await this.asientos.contraasiento(tx, m.asientoId, hoy(), `Eliminación ${m.tipo === 'REVALUO' ? 'del revalúo' : 'de la mejora'} del bien de uso N° ${b.numero}`, m.fecha);
      await tx.mejoraBienUso.delete({ where: { id: m.id } });
      await this.auditoria.registrar(tx, { entidad: 'BienUso', entidadId: bienId, accion: 'MODIFICAR', datos: { mejoraEliminada: m.id } });
      return this.bienes.obtener(bienId, tx);
    });
  }
}
