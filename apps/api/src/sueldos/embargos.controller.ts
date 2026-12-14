import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../comun/zod.pipe';
import { EmbargosService } from './embargos.service';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida');
const esquemaEmbargo = z.object({
  tipo: z.enum(['COMUN', 'ALIMENTOS']), juzgado: z.string().trim().min(1, 'Indique el juzgado').max(200), expediente: z.string().trim().min(1, 'Indique el expediente').max(100),
  fechaOficio: fecha, desde: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mes inválido'),
  montoTotal: z.number().positive().max(1e13).nullish(), porcentaje: z.number().positive().max(100, 'El porcentaje va de 0 a 100').nullish(), importeMensual: z.number().positive().max(1e13).nullish(),
});
const esquemaLevantar = z.object({ fecha });

@Controller('sueldos')
export class EmbargosController {
  constructor(private readonly e: EmbargosService) {}

  @Get('empleados/:id/embargos') @RequierePermiso('sueldos.ver')
  listar(@Param('id', ParseUUIDPipe) id: string) { return this.e.listar(id); }

  @Post('empleados/:id/embargos') @RequierePermiso('sueldos.liquidar')
  crear(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaEmbargo)) d: z.infer<typeof esquemaEmbargo>) { return this.e.crear(id, d); }

  @Post('embargos/:id/levantar') @RequierePermiso('sueldos.liquidar')
  levantar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaLevantar)) d: z.infer<typeof esquemaLevantar>) { return this.e.levantar(id, d.fecha); }

  @Delete('embargos/:id') @HttpCode(200) @RequierePermiso('sueldos.liquidar')
  eliminar(@Param('id', ParseUUIDPipe) id: string) { return this.e.eliminar(id); }
}
