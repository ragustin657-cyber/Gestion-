import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { zFecha } from '../../compras/comun';
import { fechaQuery } from '../../compras/consultas/consultas.service';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { DiferenciaCambioService } from './diferencia-cambio.service';

const esquemaGenerar = z.object({ fecha: zFecha });

@Controller('tesoreria/diferencia-cambio')
export class DiferenciaCambioController {
  constructor(private readonly servicio: DiferenciaCambioService) {}

  @Get() @RequierePermiso('tesoreria.ver')
  vista(@Query('fecha') fecha?: string) {
    return this.servicio.vistaPrevia(fechaQuery(fecha, true)!);
  }

  @Post() @RequierePermiso('tesoreria.operar')
  generar(@Body(new ZodValidationPipe(esquemaGenerar)) d: { fecha: Date }) {
    return this.servicio.generar(d.fecha);
  }

  @Get('ajustes') @RequierePermiso('tesoreria.ver')
  ajustes(@Query() q: { pagina?: string; porPagina?: string }) {
    return this.servicio.listar(q);
  }

  @Post('ajustes/:id/anular') @RequierePermiso('tesoreria.operar')
  anular(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.anular(id);
  }
}
