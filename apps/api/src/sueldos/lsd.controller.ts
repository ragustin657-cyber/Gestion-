import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Put, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { LsdService } from './lsd.service';

const descarga = (res: Response, a: { nombre: string; contenido: Buffer }) => {
  res.set({ 'Content-Type': 'text/plain; charset=windows-1252', 'Content-Disposition': `attachment; filename="${a.nombre}"` });
  return new StreamableFile(a.contenido);
};

/** Libro de Sueldos Digital (spec E30). */
@Controller('sueldos')
export class LsdController {
  constructor(private readonly lsd: LsdService) {}

  @Get('lsd/conceptos') @RequierePermiso('sueldos.ver')
  async conceptos(@Res({ passthrough: true }) res: Response) {
    return descarga(res, await this.lsd.conceptos());
  }

  /** Rectificativa del Libro (envío RE) de los empleados elegidos (spec E99). */
  @Get('lsd/rectificativa') @RequierePermiso('sueldos.ver')
  async rectificativa(@Query('anio') anio: string, @Query('mes') mes: string, @Query('empleados') empleados: string | undefined, @Res({ passthrough: true }) res: Response) {
    const ids = (empleados ?? '').split(',').map((x) => x.trim()).filter((x) => x);
    if (ids.some((x) => !/^[0-9a-f-]{36}$/i.test(x))) throw new BadRequestException('Empleado inválido');
    return descarga(res, await this.lsd.rectificativa(Number(anio), Number(mes), ids));
  }

  @Get('liquidaciones/:id/lsd') @RequierePermiso('sueldos.ver')
  async liquidacion(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    return descarga(res, await this.lsd.liquidacion(id));
  }

  @Put('liquidaciones/:id/numero-lsd') @RequierePermiso('sueldos.liquidar')
  fijarNumero(@Param('id', ParseUUIDPipe) id: string, @Body() d: { numero?: unknown }) {
    return this.lsd.fijarNumero(id, Number(d?.numero));
  }
}
