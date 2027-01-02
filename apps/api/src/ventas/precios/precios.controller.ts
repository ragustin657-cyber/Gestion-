import { bonificacionPorCantidad } from './escalas';
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { RequiereAlguno, RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import { esquemaAumento, esquemaMarcas, esquemaRecalculo, esquemaLista, esquemaModLista, esquemaPrecio } from './dto';
import { PreciosService } from './precios.service';
import { zMonedaCodigo } from '../../monedas/habilitadas';
import { zFecha } from '../../comun/esquemas';

@Controller('ventas')
export class PreciosController {
  constructor(
    private readonly precios: PreciosService,
    private readonly tenant: TenantPrisma,
  ) {}

  @Get('listas') @RequierePermiso()
  listas() {
    return this.precios.listas();
  }

  @Post('listas') @RequierePermiso('precios.editar')
  crear(@Body(new ZodValidationPipe(esquemaLista)) d: z.infer<typeof esquemaLista>) {
    return this.precios.crearLista(d);
  }

  @Patch('listas/:id') @RequierePermiso('precios.editar')
  modificar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaModLista)) d: z.infer<typeof esquemaModLista>) {
    return this.precios.modificarLista(id, d);
  }

  @Get('listas/:id/precios') @RequiereAlguno('venta.ver', 'pedido.gestionar')
  preciosDe(@Param('id', ParseUUIDPipe) id: string, @Query('q') q?: string) {
    return this.precios.precios(id, q);
  }

  @Put('listas/:id/precios/:articuloId') @RequierePermiso('precios.editar')
  fijar(@Param('id', ParseUUIDPipe) id: string, @Param('articuloId', ParseUUIDPipe) articuloId: string, @Body(new ZodValidationPipe(esquemaPrecio)) d: { precio: number }) {
    return this.precios.fijarPrecio(id, articuloId, d.precio);
  }

  @Delete('listas/:id/precios/:articuloId') @RequierePermiso('precios.editar')
  borrar(@Param('id', ParseUUIDPipe) id: string, @Param('articuloId', ParseUUIDPipe) articuloId: string) {
    return this.precios.fijarPrecio(id, articuloId, null);
  }

  @Patch('listas/:id/precios/:articuloId/marcas') @RequierePermiso('precios.editar')
  marcas(@Param('id', ParseUUIDPipe) id: string, @Param('articuloId', ParseUUIDPipe) articuloId: string, @Body(new ZodValidationPipe(esquemaMarcas)) d: { fijo?: boolean; margenPct?: number | null }) {
    return this.precios.marcas(id, articuloId, d);
  }

  /** E52: vista previa y aplicación del recálculo de una lista derivada o desde el costo. */
  @Get('listas/:id/recalculo') @RequierePermiso('precios.editar')
  vistaPrevia(@Param('id', ParseUUIDPipe) id: string) {
    return this.precios.vistaPrevia(id);
  }

  @Post('listas/:id/recalculo') @RequierePermiso('precios.editar')
  recalcular(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaRecalculo)) d: { articuloIds?: string[] }) {
    return this.precios.aplicarRecalculo(id, d.articuloIds);
  }

  @Post('listas/:id/aumento') @RequierePermiso('precios.editar')
  aumento(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaAumento)) d: z.infer<typeof esquemaAumento>) {
    return this.precios.aumento(id, d);
  }

  @Post('listas/:id/importar') @RequierePermiso('precios.editar')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: 5 * 1024 * 1024 } }))
  importar(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() archivo?: { buffer: Buffer; originalname: string }) {
    return this.precios.importar(id, archivo?.buffer, archivo?.originalname ?? 'precios.csv');
  }

  @Get('listas/:id/historial') @RequiereAlguno('venta.ver', 'pedido.gestionar')
  historial(@Param('id', ParseUUIDPipe) id: string, @Query('articuloId') articuloId?: string) {
    return this.precios.historial(id, articuloId);
  }

  /** E56: márgenes por rubro de una lista desde el costo. */
  @Get('listas/:id/margenes-rubro') @RequiereAlguno('venta.ver', 'pedido.gestionar')
  margenesRubro(@Param('id', ParseUUIDPipe) id: string) {
    return this.precios.margenesRubro(id);
  }

  @Put('listas/:id/margenes-rubro') @RequierePermiso('precios.editar')
  guardarMargenesRubro(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(z.object({ margenes: z.array(z.object({ rubroId: z.string().uuid('Valor inválido'), margenPct: z.number().min(0, 'Entre 0 y 1000').max(1000, 'Entre 0 y 1000') })) }))) d: { margenes: { rubroId: string; margenPct: number }[] }) {
    return this.precios.guardarMargenesRubro(id, d);
  }

  /** E56: bonificación sugerida por la escala de descuento por cantidad. */
  @Get('bonificacion') @RequiereAlguno('venta.emitir', 'pedido.gestionar')
  bonificacion(@Query(new ZodValidationPipe(z.object({ articuloId: z.string().uuid('Artículo inválido'), cantidad: z.coerce.number().gt(0) }))) q: { articuloId: string; cantidad: number }) {
    return bonificacionPorCantidad(this.tenant.db, q.articuloId, q.cantidad);
  }

  @Get('precio') @RequierePermiso()
  sugerido(@Query(new ZodValidationPipe(z.object({
    terceroId: z.string().uuid('Cliente inválido'), articuloId: z.string().uuid('Artículo inválido'), monedaCodigo: zMonedaCodigo, cotizacion: z.coerce.number().positive().optional(),
    fecha: zFecha.optional(),
  }))) q: { terceroId: string; articuloId: string; monedaCodigo: string; cotizacion?: number; fecha?: Date }) {
    return this.precios.sugerido(this.tenant.db, { ...q, cotizacion: q.cotizacion ?? null, fecha: q.fecha ?? null });
  }
}
