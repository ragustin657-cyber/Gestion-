import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../comun/zod.pipe';
import { LsdDatosService } from './lsd-datos.service';

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida');
const asignacion = z.object({
  cuitUsuaria: z.string().trim().min(1, 'Indique el CUIT de la empresa usuaria'),
  categoria: z.string().trim().min(1, 'Indique la categoría').max(6, 'La categoría tiene hasta 6 caracteres'),
  puesto: z.string().trim().min(1, 'Indique el puesto').max(4, 'El puesto tiene hasta 4 caracteres'),
  desde: dia, hasta: dia.nullish(),
});
const observacion = z.object({ texto: z.string().trim().max(80, 'La observación tiene hasta 80 caracteres') });

/** Asignaciones eventuales y observaciones del Libro de Sueldos Digital (spec E99). */
@Controller('sueldos')
export class LsdDatosController {
  constructor(private readonly s: LsdDatosService) {}

  @Get('empleados/:id/eventuales') @RequierePermiso('sueldos.ver')
  eventuales(@Param('id', ParseUUIDPipe) id: string) { return this.s.eventuales(id); }

  @Post('empleados/:id/eventuales') @RequierePermiso('sueldos.liquidar')
  crear(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(asignacion)) d: z.infer<typeof asignacion>) { return this.s.crearEventual(id, d); }

  @Delete('eventuales/:id') @HttpCode(200) @RequierePermiso('sueldos.liquidar')
  eliminar(@Param('id', ParseUUIDPipe) id: string) { return this.s.eliminarEventual(id); }

  @Get('liquidaciones/:id/observaciones') @RequierePermiso('sueldos.ver')
  observaciones(@Param('id', ParseUUIDPipe) id: string) { return this.s.observaciones(id); }

  @Put('liquidaciones/:id/observaciones/:empleadoId') @RequierePermiso('sueldos.liquidar')
  observar(@Param('id', ParseUUIDPipe) id: string, @Param('empleadoId', ParseUUIDPipe) empleadoId: string, @Body(new ZodValidationPipe(observacion)) d: z.infer<typeof observacion>) {
    return this.s.observar(id, empleadoId, d.texto);
  }
}
