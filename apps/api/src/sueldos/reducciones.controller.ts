import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../comun/zod.pipe';
import { ReduccionesService } from './reducciones.service';

const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mes inválido');
const esquema = z.object({
  regimen: z.string().trim().min(1, 'Indique el régimen').max(200),
  porcentaje: z.number({ invalid_type_error: 'El porcentaje va de 0 a 100' }),
  desde: mes, hasta: mes.nullish(),
});

@Controller('sueldos')
export class ReduccionesController {
  constructor(private readonly r: ReduccionesService) {}

  @Get('empleados/:id/reducciones') @RequierePermiso('sueldos.ver')
  listar(@Param('id', ParseUUIDPipe) id: string) { return this.r.listar(id); }

  @Post('empleados/:id/reducciones') @RequierePermiso('sueldos.liquidar')
  crear(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquema)) d: z.infer<typeof esquema>) { return this.r.crear(id, d); }

  @Delete('reducciones/:id') @HttpCode(200) @RequierePermiso('sueldos.liquidar')
  eliminar(@Param('id', ParseUUIDPipe) id: string) { return this.r.eliminar(id); }
}
