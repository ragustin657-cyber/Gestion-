import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../comun/zod.pipe';
import { DatosOrden, DatosTerminar, esquemaFiltroOrdenes, esquemaMotivo, esquemaOrden, esquemaTerminar } from './dto';
import { OrdenesProduccionService } from './ordenes.service';

/** E63: órdenes de producción. */
@Controller('produccion/ordenes')
export class OrdenesProduccionController {
  constructor(private readonly ordenes: OrdenesProduccionService) {}

  @Get() @RequierePermiso('stock.ver')
  listar(@Query(new ZodValidationPipe(esquemaFiltroOrdenes)) q: { estado?: string; articuloId?: string }) { return this.ordenes.listar(q); }

  @Get(':id') @RequierePermiso('stock.ver')
  obtener(@Param('id', ParseUUIDPipe) id: string) { return this.ordenes.obtener(id); }

  @Get(':id/pdf') @RequierePermiso('stock.ver')
  async pdf(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const { nombre, contenido } = await this.ordenes.pdf(id);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nombre}"` });
    return new StreamableFile(contenido);
  }

  @Post() @RequierePermiso('stock.operar')
  crear(@Body(new ZodValidationPipe(esquemaOrden)) d: DatosOrden) { return this.ordenes.crear(d); }

  @Post(':id/terminar') @RequierePermiso('stock.operar')
  terminar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaTerminar)) d: DatosTerminar) { return this.ordenes.terminar(id, d); }

  @Post(':id/partes/:parteId/anular') @RequierePermiso('stock.operar')
  anularParte(@Param('id', ParseUUIDPipe) id: string, @Param('parteId', ParseUUIDPipe) parteId: string, @Body(new ZodValidationPipe(esquemaMotivo)) d: { motivo: string }) {
    return this.ordenes.anularParte(id, parteId, d.motivo);
  }

  @Post(':id/cerrar') @RequierePermiso('stock.operar')
  cerrar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaMotivo)) d: { motivo: string }) { return this.ordenes.cerrar(id, d.motivo); }

  @Post(':id/anular') @RequierePermiso('stock.operar')
  anular(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaMotivo)) d: { motivo: string }) { return this.ordenes.anular(id, d.motivo); }
}
