import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequiereAlguno, RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../comun/zod.pipe';
import { SolicitudesService } from './solicitudes.service';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida');
const esquema = z.object({
  empleadoId: z.string().uuid(), clase: z.enum(['VACACIONES', 'LICENCIA'], { errorMap: () => ({ message: 'Clase de solicitud inválida' }) }),
  tipoLicencia: z.enum(['NACIMIENTO', 'MATRIMONIO', 'FALLECIMIENTO', 'FALLECIMIENTO_HERMANO', 'EXAMEN', 'SIN_GOCE'], { errorMap: () => ({ message: 'Tipo de licencia inválido' }) }).nullish(),
  anio: z.number().int().nullish(), desde: fecha, hasta: fecha, observaciones: z.string().max(200).nullish(),
});
const rechazo = z.object({ motivo: z.string().max(200).optional() });

@Controller('sueldos/solicitudes')
export class SolicitudesController {
  constructor(private readonly s: SolicitudesService) {}

  @Get() @RequierePermiso('sueldos.ver')
  listar(@Query('estado') estado?: string) { return this.s.listar(estado || undefined); }

  @Get('empleados') @RequierePermiso('sueldos.solicitar')
  empleados() { return this.s.empleados(); }

  @Get('mias') @RequierePermiso('sueldos.solicitar')
  mias() { return this.s.mias(); }

  @Post() @RequierePermiso('sueldos.solicitar')
  pedir(@Body(new ZodValidationPipe(esquema)) d: z.infer<typeof esquema>) { return this.s.pedir(d); }

  @Post(':id/aprobar') @RequierePermiso('sueldos.liquidar')
  aprobar(@Param('id', ParseUUIDPipe) id: string) { return this.s.aprobar(id); }

  @Post(':id/rechazar') @RequierePermiso('sueldos.liquidar')
  rechazar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(rechazo)) d: z.infer<typeof rechazo>) { return this.s.rechazar(id, d.motivo ?? ''); }

  @Post(':id/cancelar') @RequiereAlguno('sueldos.solicitar', 'sueldos.liquidar')
  cancelar(@Param('id', ParseUUIDPipe) id: string) { return this.s.cancelar(id); }
}
