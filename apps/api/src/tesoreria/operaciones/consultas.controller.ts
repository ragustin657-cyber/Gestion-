import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { Columna, tablaPdf, tablaXlsx } from '../../contabilidad/consultas/exportar';
import { FlujoService, ParamsFlujo } from '../../finanzas/flujo.service';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ConsultasTesoreriaService, FiltroCheques } from './consultas.service';

@Controller('tesoreria')
@RequierePermiso('tesoreria.ver')
export class ConsultasTesoreriaController {
  constructor(private readonly consultas: ConsultasTesoreriaService, private readonly flujos: FlujoService) {}

  @Get('cheques')
  cheques(@Query() q: FiltroCheques) {
    return this.consultas.cheques(q);
  }

  @Get('saldos')
  saldos(@Query('fecha') fecha?: string) {
    return this.consultas.saldos(fecha);
  }

  @Get('movimientos')
  movimientos(@Query() q: { cuentaBancariaId?: string; cajaId?: string; desde?: string; hasta?: string }) {
    return this.consultas.movimientos(q);
  }

  @Get('flujo')
  async flujo(@Query() q: ParamsFlujo & { formato?: string }, @Res({ passthrough: true }) res: Response) {
    const r = await this.flujos.flujo(q);
    if (!q.formato) return r;
    const imp = (titulo: string): Columna => ({ titulo, ancho: 62, importe: true });
    // E82: las columnas de escenario solo cuando se aplicó uno
    const ing: [string, string][] = [['cheques', 'Cheques'], ['transferencias', 'Transferencias'], ['cobranzas', 'Cobranzas'], ['vencidoACobrar', 'Vencido a cobrar'], ...(r.escenario ? [['otrosIngresos', 'Otros ingresos'] as [string, string]] : [])];
    const egr: [string, string][] = [['chequesPropios', 'Cheques propios'], ['ordenesPago', 'OP'], ['proveedores', 'Proveedores'], ['vencidoAPagar', 'Vencido a pagar'],
      ...(r.escenario ? ([['sueldos', 'Sueldos'], ['cargasSociales', 'Cargas sociales'], ['impuestos', 'Impuestos'], ['otrosEgresos', 'Otros egresos']] as [string, string][]) : [])];
    const columnas: Columna[] = [{ titulo: 'Período', ancho: 90 }, ...ing.map(([, t]) => imp(t)), ...egr.map(([, t]) => imp(t)), imp('Total ingresos'), imp('Total egresos'), imp('Saldo')];
    const filas = [['Saldo inicial', ...Array(ing.length + egr.length + 2).fill(null), r.saldoInicial],
      ...r.filas.map((f) => [f.etiqueta, ...ing.map(([k]) => (f.ingresos as Record<string, string>)[k]), ...egr.map(([k]) => (f.egresos as Record<string, string>)[k]), f.totalIngresos, f.totalEgresos, f.saldo])];
    const titulo = 'Flujo de fondos proyectado';
    const subtitulo = `Del ${r.desde.split('-').reverse().join('/')} al ${r.hasta.split('-').reverse().join('/')}${r.incluirVencidos ? '' : ' · sin vencidos'}${r.escenario ? ` · Escenario: ${r.escenario.nombre}` : ''}`;
    if (q.formato === 'xlsx') {
      res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="flujo-${r.desde}.xlsx"` });
      return new StreamableFile(await tablaXlsx(titulo, subtitulo, columnas, filas));
    }
    if (q.formato === 'pdf') {
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="flujo-${r.desde}.pdf"` });
      return new StreamableFile(await tablaPdf(await this.flujos.razonSocial(), titulo, subtitulo, columnas, filas));
    }
    throw new BadRequestException('Formato inválido: use xlsx o pdf');
  }

  @Get('flujo/detalle')
  detalleFlujo(@Query() q: { desde?: string; hasta?: string; incluirVencidos?: string; escenarioId?: string }) {
    return this.flujos.detalle(q);
  }

  @Get('cheques/:id')
  cheque(@Param('id', ParseUUIDPipe) id: string) {
    return this.consultas.cheque(id);
  }
}
