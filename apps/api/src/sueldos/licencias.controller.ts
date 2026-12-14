import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../comun/zod.pipe';
import { LicenciasService } from './licencias.service';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida');
const esquema = z.object({
  empleadoId: z.string().uuid(), tipo: z.enum(['NACIMIENTO', 'MATRIMONIO', 'FALLECIMIENTO', 'FALLECIMIENTO_HERMANO', 'EXAMEN', 'SIN_GOCE'], { errorMap: () => ({ message: 'Tipo de licencia inválido' }) }),
  desde: fecha, hasta: fecha, observaciones: z.string().max(200).nullish(),
});

@Controller('sueldos')
export class LicenciasController {
  constructor(private readonly l: LicenciasService) {}

  @Get('licencias') @RequierePermiso('sueldos.ver')
  listar(@Query('anio') anio: string) { return this.l.listar(Number(anio)); }

  @Get('empleados/:id/licencias') @RequierePermiso('sueldos.ver')
  delEmpleado(@Param('id', ParseUUIDPipe) id: string) { return this.l.delEmpleado(id); }

  @Post('licencias') @RequierePermiso('sueldos.liquidar')
  crear(@Body(new ZodValidationPipe(esquema)) d: z.infer<typeof esquema>) { return this.l.crear(d); }

  @Put('licencias/:id') @RequierePermiso('sueldos.liquidar')
  modificar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquema)) d: z.infer<typeof esquema>) { return this.l.modificar(id, d); }

  @Delete('licencias/:id') @HttpCode(200) @RequierePermiso('sueldos.liquidar')
  eliminar(@Param('id', ParseUUIDPipe) id: string) { return this.l.eliminar(id); }
}
