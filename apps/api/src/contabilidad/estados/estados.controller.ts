import { BadRequestException, Controller, Get, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { fechaAR } from '../../compras/comun';
import { ConsultasContablesService } from '../consultas/consultas.service';
import { type Columna, Fila, tablaPdf } from '../consultas/exportar';
import { Bloque, COLUMNAS_GASTO, EstadosService, TITULOS_GASTO } from './estados.service';
import type { Actividad } from './evolucion-flujo';
import { tablaEvolucionPdf } from './evolucion-pdf';

const filas = (titulo: string, b: Bloque): Fila[] => [[titulo, null], ...b.filas.map((f) => [`${'  '.repeat(f.nivel - 1)}${f.codigo} ${f.nombre}`, f.importe] as Fila), [`Total ${titulo.toLowerCase()}`, b.total]];

@Controller('contabilidad/estados')
@RequierePermiso('plancuentas.ver')
export class EstadosController {
  constructor(
    private readonly estados: EstadosService,
    private readonly consultas: ConsultasContablesService,
  ) {}

  private async pdf(res: Response, nombre: string, titulo: string, subtitulo: string, contenido: Fila[], columnas: Columna[] = [{ titulo: 'Rubro / cuenta', ancho: 620 }, { titulo: 'Importe', ancho: 160, importe: true }]) {
    const e = await this.consultas.empresa();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}.pdf"`);
    return new StreamableFile(await tablaPdf(e.razonSocial, titulo, subtitulo, columnas, contenido));
  }

  @Get('situacion')
  async situacion(@Query() q: { fecha?: string; nivel?: string; formato?: string; comparativoReexpresado?: string }, @Res({ passthrough: true }) res: Response) {
    const s = await this.estados.situacion(q);
    if (!q.formato) return s;
    if (q.formato !== 'pdf') throw new BadRequestException('Formato inválido: use pdf');
    return this.pdf(res, 'estado-situacion-patrimonial', 'Estado de situación patrimonial', `Al ${fechaAR(new Date(s.fecha))}`, contenidoSituacion(s));
  }

  @Get('resultados')
  async resultados(@Query() q: { desde?: string; hasta?: string; nivel?: string; formato?: string; comparativoReexpresado?: string }, @Res({ passthrough: true }) res: Response) {
    const r = await this.estados.resultados(q);
    if (!q.formato) return r;
    if (q.formato !== 'pdf') throw new BadRequestException('Formato inválido: use pdf');
    return this.pdf(res, 'estado-de-resultados', 'Estado de resultados', `${fechaAR(r.desde)} al ${fechaAR(r.hasta)}`, contenidoResultados(r));
  }

  @Get('evolucion-pn')
  async evolucionPn(@Query() q: { desde?: string; hasta?: string; formato?: string }, @Res({ passthrough: true }) res: Response) {
    const e = await this.estados.evolucionPn(q);
    if (!q.formato) return e;
    if (q.formato !== 'pdf') throw new BadRequestException('Formato inválido: use pdf');
    const t = tablaEvolucionPdf(e);
    return this.pdf(res, 'evolucion-patrimonio-neto', 'Estado de evolución del patrimonio neto', `${fechaAR(e.desde)} al ${fechaAR(e.hasta)}`, t.filas, t.columnas);
  }

  @Get('flujo-efectivo')
  async flujoEfectivo(@Query() q: { desde?: string; hasta?: string; rubroEfectivo?: string; formato?: string }, @Res({ passthrough: true }) res: Response) {
    const f = await this.estados.flujoEfectivo(q);
    if (!q.formato) return f;
    if (q.formato !== 'pdf') throw new BadRequestException('Formato inválido: use pdf');
    return this.pdf(res, 'flujo-de-efectivo', 'Estado de flujo de efectivo', `${fechaAR(f.desde)} al ${fechaAR(f.hasta)}`, contenidoFlujo(f));
  }

  @Get('anexo-gastos')
  async anexoGastos(@Query() q: { desde?: string; hasta?: string; formato?: string }, @Res({ passthrough: true }) res: Response) {
    const a = await this.estados.anexoGastos(q);
    if (!q.formato) return a;
    if (q.formato !== 'pdf') throw new BadRequestException('Formato inválido: use pdf');
    const t = tablaAnexoGastos(a);
    return this.pdf(res, 'anexo-de-gastos', 'Anexo de gastos', `${fechaAR(a.desde)} al ${fechaAR(a.hasta)}${a.aviso ? ` · ${a.aviso}` : ''}`, t.filas, t.columnas);
  }
}

/** Tabla del anexo de gastos para el PDF (se reutiliza en el juego completo). */
export function tablaAnexoGastos(a: Awaited<ReturnType<EstadosService['anexoGastos']>>): { columnas: Columna[]; filas: Fila[] } {
  return {
    columnas: [{ titulo: 'Cuenta', ancho: 212 }, ...COLUMNAS_GASTO.map((c) => ({ titulo: TITULOS_GASTO[c], ancho: 95, importe: true })), { titulo: 'Total', ancho: 95, importe: true }],
    filas: [...a.filas.map((f) => [`${f.codigo} ${f.nombre}`, ...COLUMNAS_GASTO.map((c) => f.importes[c] ?? null), f.total]), ['Total', ...COLUMNAS_GASTO.map((c) => a.totales[c]), a.total]],
  };
}

type Servicio = EstadosService;
/** Contenido del PDF de situación patrimonial (también en el juego completo). */
export function contenidoSituacion(s: Awaited<ReturnType<Servicio['situacion']>>): Fila[] {
  return [
    ...filas('Activo', s.activo), ...filas('Pasivo', s.pasivo),
    ...filas('Patrimonio neto', s.patrimonioNeto).flatMap((f, i, arr) => (i === arr.length - 1 && s.resultadoEnCurso ? [['  Resultado del ejercicio (en curso)', s.resultadoEnCurso] as Fila, f] : [f])),
    ['Total pasivo + patrimonio neto', String(Number(s.pasivo.total) + Number(s.patrimonioNeto.total))],
    ...(s.control !== '0' ? [['Control (activo - pasivo - PN): no cuadra', s.control] as Fila] : []),
  ];
}

export function contenidoResultados(r: Awaited<ReturnType<Servicio['resultados']>>): Fila[] {
  return [...filas('Resultados positivos', r.positivos), ...filas('Resultados negativos', r.negativos), ['Resultado del período', r.resultado]];
}

export function contenidoFlujo(f: Awaited<ReturnType<Servicio['flujoEfectivo']>>): Fila[] {
  const bloque = (titulo: string, a: Actividad): Fila[] => [[titulo, null], ...a.filas.map((x) => [`  ${x.codigo} ${x.nombre}`, x.importe] as Fila), [`Flujo neto de ${titulo.toLowerCase()}`, a.total]];
  return [
    ['Efectivo al inicio', f.efectivoInicio],
    ...bloque('Actividades operativas', f.operativas), ...bloque('Actividades de inversión', f.inversion), ...bloque('Actividades de financiación', f.financiacion),
    ['Variación neta del efectivo', f.variacion], ['Efectivo al cierre', f.efectivoCierre],
  ];
}
