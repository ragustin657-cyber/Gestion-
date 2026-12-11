import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { zTexto } from '../../comun/esquemas';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { NotasService } from './notas.service';

const esquemaNota = z.object({ titulo: zTexto.pipe(z.string().max(200)), texto: z.string().trim().min(1).max(20000) });
const esquemaAlta = esquemaNota.extend({ ejercicioId: z.string().uuid() });
const esquemaMover = z.object({ direccion: z.enum(['ARRIBA', 'ABAJO']) });
const esquemaCopiar = z.object({ ejercicioId: z.string().uuid() });

@Controller('contabilidad/notas')
@RequierePermiso('contabilidad.cerrar')
export class NotasController {
  constructor(private readonly notas: NotasService) {}

  @Get()
  @RequierePermiso('plancuentas.ver')
  listar(@Query('ejercicioId', ParseUUIDPipe) ejercicioId: string) {
    return this.notas.listar(ejercicioId);
  }

  @Post()
  crear(@Body(new ZodValidationPipe(esquemaAlta)) d: z.infer<typeof esquemaAlta>) {
    return this.notas.crear(d.ejercicioId, d);
  }

  @Post('copiar')
  copiar(@Body(new ZodValidationPipe(esquemaCopiar)) d: z.infer<typeof esquemaCopiar>) {
    return this.notas.copiar(d.ejercicioId);
  }

  @Put(':id')
  modificar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaNota)) d: z.infer<typeof esquemaNota>) {
    return this.notas.modificar(id, d);
  }

  @Post(':id/mover')
  mover(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaMover)) d: z.infer<typeof esquemaMover>) {
    return this.notas.mover(id, d.direccion);
  }

  @Delete(':id')
  eliminar(@Param('id', ParseUUIDPipe) id: string) {
    return this.notas.eliminar(id);
  }
}
