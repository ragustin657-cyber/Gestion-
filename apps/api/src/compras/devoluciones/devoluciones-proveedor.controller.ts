import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { CotService } from '../../ventas/remitos/cot/cot.service';
import { esquemaTraslado, type DatosTraslado } from '../../ventas/remitos/cot/traslado';
import { RemitosService } from '../../ventas/remitos/remitos.service';
import { DevolucionesProveedorService, esquemaDevolucionProveedor, esquemaMotivo, type DatosDevolucionProveedor } from './devoluciones-proveedor.service';

/** E60: devoluciones físicas al proveedor (remito R con tipo DEVOLUCION_PROVEEDOR). */
@Controller('compras/devoluciones')
export class DevolucionesProveedorController {
  constructor(private readonly devoluciones: DevolucionesProveedorService, private readonly remitos: RemitosService, private readonly cot: CotService) {}

  @Get() @RequierePermiso('fc.ver')
  listar(@Query() q: { terceroId?: string; pendientes?: string }) {
    return this.devoluciones.listar(q);
  }

  @Get('pendientes-acreditar') @RequierePermiso('fc.ver')
  pendientes(@Query('terceroId', ParseUUIDPipe) terceroId: string) {
    return this.devoluciones.pendientesAcreditar(terceroId);
  }

  @Get(':id') @RequierePermiso('fc.ver')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.devoluciones.obtener(id);
  }

  @Get(':id/pdf') @RequierePermiso('fc.ver')
  async pdf(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    await this.devoluciones.obtener(id);
    const { nombre, contenido } = await this.remitos.pdf(id, true);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="devolucion-${nombre.slice(7)}"` });
    return new StreamableFile(contenido);
  }

  @Post() @RequierePermiso('fc.crear')
  crear(@Body(new ZodValidationPipe(esquemaDevolucionProveedor)) d: DatosDevolucionProveedor) {
    return this.devoluciones.crear(d);
  }

  @Post(':id/anular') @RequierePermiso('fc.anular')
  anular(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaMotivo)) d: { motivo: string }) {
    return this.devoluciones.anular(id, d.motivo);
  }

  @Post(':id/cerrar') @RequierePermiso('fc.crear')
  cerrar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaMotivo)) d: { motivo: string }) {
    return this.devoluciones.cerrar(id, d.motivo);
  }

  @Post(':id/cot') @RequierePermiso('fc.crear')
  async pedirCot(@Param('id', ParseUUIDPipe) id: string) {
    await this.devoluciones.obtener(id);
    return this.cot.pedir(id);
  }

  @Get(':id/cot/archivo') @RequierePermiso('fc.crear')
  async archivoCot(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    await this.devoluciones.obtener(id);
    const { nombre, contenido } = await this.cot.archivo(id);
    res.set({ 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="${nombre}"` });
    return contenido;
  }

  @Put(':id/cot') @RequierePermiso('fc.crear')
  async cargarCot(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(z.object({ cot: z.string().regex(/^\d{16}$/, 'El COT tiene 16 dígitos') }))) d: { cot: string }) {
    await this.devoluciones.obtener(id);
    return this.cot.cargarManual(id, d.cot);
  }

  @Put(':id/traslado') @RequierePermiso('fc.crear')
  async traslado(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaTraslado)) d: DatosTraslado) {
    await this.devoluciones.obtener(id);
    await this.remitos.actualizarTraslado(id, d, true);
    return this.devoluciones.obtener(id);
  }
}
