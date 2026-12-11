import { Controller, Get, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { tablaPlanilla } from '../../bienes-uso/planilla.controller';
import { PlanillaService } from '../../bienes-uso/planilla.service';
import { fechaAR } from '../../compras/comun';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import { ConsultasContablesService } from '../consultas/consultas.service';
import { documentoPdf, SeccionPdf } from '../consultas/exportar';
import { ejercicioDelRango } from '../consultas/saldos';
import { contenidoFlujo, contenidoResultados, contenidoSituacion, tablaAnexoGastos } from '../estados/estados.controller';
import { EstadosService } from '../estados/estados.service';
import { tablaEvolucionPdf } from '../estados/evolucion-pdf';
import { NotasService } from './notas.service';

const DOS = [{ titulo: 'Rubro / cuenta', ancho: 620 }, { titulo: 'Importe', ancho: 160, importe: true }];
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Juego completo de estados contables de un ejercicio en un solo PDF (E74). */
@Controller('contabilidad/estados')
@RequierePermiso('plancuentas.ver')
export class JuegoCompletoController {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly estados: EstadosService,
    private readonly notas: NotasService,
    private readonly planilla: PlanillaService,
    private readonly consultas: ConsultasContablesService,
  ) {}

  @Get('completo')
  async completo(@Query() q: { ejercicioId?: string }, @Res({ passthrough: true }) res: Response) {
    const hoy = new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
    const ej = await ejercicioDelRango(this.tenant.db, undefined, undefined, hoy, q.ejercicioId || undefined);
    const rango = { desde: iso(ej.desde), hasta: iso(ej.hasta) };
    const periodo = `Ejercicio ${ej.numero}: ${fechaAR(ej.desde)} al ${fechaAR(ej.hasta)}`;
    const situacion = await this.estados.situacion({ fecha: rango.hasta, nivel: '3' });
    const resultados = await this.estados.resultados({ ...rango, nivel: '3' });
    const evolucion = await this.estados.evolucionPn(rango);
    const flujo = await this.estados.flujoEfectivo(rango);
    const gastos = await this.estados.anexoGastos(rango);
    const planilla = await this.planilla.planilla({ ejercicioId: ej.id });
    const notas = await this.notas.listar(ej.id);
    const eepn = tablaEvolucionPdf(evolucion);
    const secciones: SeccionPdf[] = [
      { titulo: 'Estado de situación patrimonial', subtitulo: `Al ${fechaAR(ej.hasta)}`, columnas: DOS, filas: contenidoSituacion(situacion) },
      { titulo: 'Estado de resultados', subtitulo: periodo, columnas: DOS, filas: contenidoResultados(resultados) },
      {
        titulo: 'Estado de evolución del patrimonio neto', subtitulo: periodo, columnas: eepn.columnas,
        filas: [...eepn.filas, ...(evolucion.control !== '0' ? [['Control contra la situación patrimonial: no cuadra', evolucion.control]] : [])],
      },
      { titulo: 'Estado de flujo de efectivo', subtitulo: periodo, columnas: DOS, filas: contenidoFlujo(flujo) },
      { titulo: 'Notas a los estados contables', subtitulo: periodo, parrafos: notas.map((n) => ({ titulo: `Nota ${n.orden} - ${n.titulo}`, texto: n.texto })), vacio: 'Sin notas cargadas para el ejercicio.' },
      { titulo: 'Planilla anexa de bienes de uso', subtitulo: `Al ${fechaAR(ej.hasta)}`, ...tablaPlanilla(planilla) },
      { titulo: 'Anexo de gastos', subtitulo: `${periodo}${gastos.aviso ? ` · ${gastos.aviso}` : ''}`, ...tablaAnexoGastos(gastos) },
    ];
    const e = await this.consultas.empresa();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="estados-contables-ejercicio-${ej.numero}.pdf"`);
    return new StreamableFile(await documentoPdf(e.razonSocial, secciones));
  }
}
