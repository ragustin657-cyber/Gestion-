import { pesosAR } from '../../comun/importe';
import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { leerFilas } from '../../conciliacion/interprete';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import { claveGrupo, DESCUENTOS, Descuento, FilaLiquidacion, FormatoLiquidacion, interpretarLiquidacion } from './importacion-tarjetas';
import { ImpuestoLiquidacion, TarjetasService } from './tarjetas.service';
import { costoFinancieroDe, planesDe } from './contracargos.service';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
const f2 = (x: Dec) => x.toFixed(2);
const normal = (n: string | null) => (n ?? '').trim().replace(/^0+(?=\d)/, '');

export type EstadoFila = 'ENCONTRADO' | 'NO_ENCONTRADO' | 'IMPORTE_DISTINTO' | 'YA_LIQUIDADO' | 'REPETIDO';
interface Grupo {
  clave: string; fecha: string; referencia: string; filas: (FilaLiquidacion & { estado: EstadoFila; cuponId: string | null })[];
  bruto: Dec; descuentos: Record<Descuento, Dec>; neto: Dec; liquidable: boolean; motivo: string | null; aviso: string | null;
}

/** Importación del archivo de liquidación de la procesadora (spec E114). */
@Injectable()
export class ImportacionTarjetasService {
  constructor(private readonly tenant: TenantPrisma, private readonly tarjetas: TarjetasService) {}

  verFormato(tarjetaId: string) {
    return this.tenant.db.formatoLiquidacionTarjeta.findUnique({ where: { tarjetaId } });
  }

  async guardarFormato(tarjetaId: string, d: FormatoLiquidacion) {
    if (!(await this.tenant.db.tarjeta.findUnique({ where: { id: tarjetaId } }))) throw new BadRequestException('Tarjeta inexistente');
    return this.tenant.db.formatoLiquidacionTarjeta.upsert({ where: { tarjetaId }, update: d, create: { ...d, empresaId: this.tenant.empresaId, tarjetaId } });
  }

  /** Vista previa: grupos (fecha de pago + liquidación) con sus cupones buscados entre los de la tarjeta. */
  async previsualizar(tarjetaId: string, archivo?: Buffer) {
    const { grupos, errores } = await this.analizar(tarjetaId, archivo);
    return {
      errores: errores.map((e) => ({ fila: e.fila, mensaje: e.mensaje })),
      grupos: grupos.map((g) => ({
        clave: g.clave, fecha: g.fecha, referencia: g.referencia, liquidable: g.liquidable, motivo: g.motivo, aviso: g.aviso, bruto: f2(g.bruto), neto: f2(g.neto),
        ...Object.fromEntries(DESCUENTOS.map((d) => [d, f2(g.descuentos[d])])),
        filas: g.filas.map((x) => ({ fila: x.fila, lote: x.lote, cupon: x.cupon, bruto: f2(x.bruto), estado: x.estado, cuponId: x.cuponId })),
      })),
    };
  }

  /** Crea una liquidación por grupo liquidable (o por los elegidos, por clave fecha|número); cada uno por separado: un error no frena a los demás. */
  async confirmar(tarjetaId: string, archivo: Buffer | undefined, elegidos: string[] | null) {
    const { grupos, formato } = await this.analizar(tarjetaId, archivo);
    const creadas: { referencia: string; fecha: string; id: string; numero: number }[] = [];
    const errores: { referencia: string; fecha: string; mensaje: string }[] = [];
    for (const g of grupos) {
      if (elegidos && !elegidos.includes(g.clave)) continue;
      if (!g.liquidable) { if (elegidos) errores.push({ referencia: g.referencia, fecha: g.fecha, mensaje: g.motivo ?? 'No se puede liquidar' }); continue; }
      const impuestos: ImpuestoLiquidacion[] = [];
      const imp = (clase: ImpuestoLiquidacion['clase'], tipo: ImpuestoLiquidacion['tipo'], x: Dec, jurisdiccion?: string | null) => { if (x.gt(0)) impuestos.push({ clase, tipo, importe: Number(x), ...(jurisdiccion ? { jurisdiccion } : {}) }); };
      const jur = formato.jurisdiccionIibb;
      imp('RETENCION', 'IVA', g.descuentos.retIva); imp('RETENCION', 'IIBB', g.descuentos.retIibb, jur); imp('RETENCION', 'GANANCIAS', g.descuentos.retGanancias);
      imp('PERCEPCION', 'IVA', g.descuentos.percIva); imp('PERCEPCION', 'IIBB', g.descuentos.percIibb, jur);
      try {
        const l = await this.tarjetas.liquidar({
          tarjetaId, fecha: g.fecha, referencia: g.referencia || null, cuponIds: g.filas.map((x) => x.cuponId!),
          arancel: Number(g.descuentos.arancel), ivaArancel: Number(g.descuentos.ivaArancel), costoFinanciero: Number(g.descuentos.costoFinanciero),
          ivaCostoFinanciero: Number(g.descuentos.ivaCostoFinanciero), impuestos, neto: Number(g.neto),
        });
        creadas.push({ referencia: g.referencia, fecha: g.fecha, id: l.id, numero: l.numero });
      } catch (e) {
        errores.push({ referencia: g.referencia, fecha: g.fecha, mensaje: e instanceof Error ? e.message : 'Error al liquidar' });
      }
    }
    return { creadas, errores };
  }

  private async analizar(tarjetaId: string, archivo?: Buffer) {
    if (!archivo?.length) throw new BadRequestException('Adjunte el archivo de liquidación');
    const formato = await this.verFormato(tarjetaId);
    if (!formato) throw new BadRequestException('La tarjeta no tiene formato de liquidación configurado');
    const f = formato as unknown as FormatoLiquidacion;
    let crudas;
    try {
      crudas = await leerFilas(archivo, f.tipoArchivo, f.separador, f.hoja);
    } catch {
      throw new BadRequestException('No se pudo leer el archivo');
    }
    const { filas, errores } = interpretarLiquidacion(crudas, f);
    // Cupones de la tarjeta con esos números (cualquier estado: los liquidados avisan que ya se importaron)
    const numeros = [...new Set(filas.map((x) => x.cupon))];
    // E174: se filtran en la base por número normalizado (mismo criterio que normal()), no todos los cupones de la tarjeta
    const ids = numeros.length ? (await this.tenant.db.$queryRawUnsafe<{ id: string }[]>(
      `SELECT id FROM "CuponTarjeta" WHERE "empresaId" = $1::uuid AND "tarjetaId" = $2::uuid AND estado <> 'ANULADO' AND numero IS NOT NULL
         AND regexp_replace(btrim(numero), '^0+(?=[0-9])', '') = ANY($3::text[])`, this.tenant.empresaId, tarjetaId, numeros)).map((r) => r.id) : [];
    const cupones = (ids.length ? await this.tenant.db.cuponTarjeta.findMany({ where: { id: { in: ids } }, orderBy: [{ fecha: 'asc' }, { id: 'asc' }] }) : [])
      .filter((c) => numeros.includes(normal(c.numero)));
    const usados = new Set<string>();
    const conEstado = filas.map((x) => {
      const candidatos = cupones.filter((c) => normal(c.numero) === x.cupon && (!x.lote || !c.lote || normal(c.lote) === normal(x.lote)));
      const libre = candidatos.find((c) => c.estado === 'PENDIENTE' && !usados.has(c.id) && c.importe.eq(x.bruto));
      let estado: EstadoFila;
      if (libre) { usados.add(libre.id); estado = 'ENCONTRADO'; }
      else if (candidatos.some((c) => usados.has(c.id) && c.importe.eq(x.bruto))) estado = 'REPETIDO';
      else if (candidatos.some((c) => c.estado === 'PENDIENTE' && !usados.has(c.id))) estado = 'IMPORTE_DISTINTO';
      else if (candidatos.some((c) => c.estado === 'LIQUIDADO')) estado = 'YA_LIQUIDADO';
      else estado = 'NO_ENCONTRADO';
      return { ...x, estado, cuponId: libre?.id ?? null };
    });
    const porClave = new Map<string, typeof conEstado>();
    for (const x of conEstado) porClave.set(claveGrupo(x.fecha, x.referencia), [...(porClave.get(claveGrupo(x.fecha, x.referencia)) ?? []), x]);
    const conError = new Set(errores.map((e) => e.clave).filter((c): c is string => !!c));
    const refs = [...new Set(conEstado.map((x) => x.referencia).filter(Boolean))];
    const importadas = new Set((refs.length ? await this.tenant.db.liquidacionTarjeta.findMany({ where: { tarjetaId, estado: { not: 'ANULADO' }, referencia: { in: refs } }, select: { referencia: true } }) : []).map((l) => l.referencia));
    const porId = new Map(cupones.map((c) => [c.id, c]));
    const grupos: Grupo[] = [];
    // E174: la tarjeta se lee una vez; sin planes de cuotas no hay costo esperado contra el cual avisar
    const tarjeta = formato.columnaCostoFinanciero ? await this.tenant.db.tarjeta.findUnique({ where: { id: tarjetaId } }) : null;
    const conPlanes = !!tarjeta && planesDe(tarjeta.planesCuotas).length > 0;
    for (const fs of porClave.values()) {
      const descuentos = Object.fromEntries(DESCUENTOS.map((d) => [d, fs.reduce((s, x) => s.plus(x.descuentos[d]), new D(0))])) as Record<Descuento, Dec>;
      const bruto = fs.reduce((s, x) => s.plus(x.bruto), new D(0));
      const totalDesc = DESCUENTOS.reduce((s, d) => s.plus(descuentos[d]), new D(0));
      const neto = formato.columnaNeto ? fs.reduce((s, x) => s.plus(x.neto ?? 0), new D(0)) : bruto.minus(totalDesc);
      const referencia = fs[0].referencia;
      let motivo: string | null = null;
      const clave = claveGrupo(fs[0].fecha, referencia);
      if (referencia && importadas.has(referencia)) motivo = 'Liquidación ya importada';
      else if (conError.has(clave)) motivo = 'Hay filas con error';
      else if (fs.some((x) => x.estado !== 'ENCONTRADO')) motivo = 'Hay cupones sin conciliar';
      else if ((descuentos.retIibb.gt(0) || descuentos.percIibb.gt(0)) && !formato.jurisdiccionIibb) motivo = 'Indique en el formato la jurisdicción de la retención de IIBB';
      else if (!bruto.minus(totalDesc).minus(neto).isZero()) motivo = `El neto no cierra con los descuentos (diferencia ${f2(bruto.minus(totalDesc).minus(neto).abs())})`;
      else if (!neto.gt(0)) motivo = 'El neto debe ser mayor que cero';
      // E115: el costo financiero del archivo contra el de los planes de cuotas (solo avisa)
      let aviso: string | null = null;
      if (tarjeta && conPlanes) {
        const esperado = costoFinancieroDe(new Map([[tarjeta.id, tarjeta]]), fs.flatMap((x) => { const c = x.cuponId ? porId.get(x.cuponId) : undefined; return c ? [c] : []; })).costo;
        if (esperado.minus(descuentos.costoFinanciero).abs().gt(1)) aviso = `Costo financiero distinto del plan (esperado ${pesosAR(esperado)})`;
      }
      grupos.push({ clave, fecha: fs[0].fecha, referencia, filas: fs, bruto, descuentos, neto, liquidable: !motivo, motivo, aviso });
    }
    grupos.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.referencia.localeCompare(b.referencia));
    return { grupos, errores, formato };
  }
}
