import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../comun/zod.pipe';
import { FeriadosService } from './feriados.service';

const esquema = z.object({ fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida'), descripcion: z.string().max(100) });

@Controller('sueldos/feriados')
export class FeriadosController {
  constructor(private readonly f: FeriadosService) {}

  @Get() @RequierePermiso('sueldos.ver')
  listar(@Query('anio') anio: string) { return this.f.listar(Number(anio)); }

  @Post() @RequierePermiso('sueldos.liquidar')
  crear(@Body(new ZodValidationPipe(esquema)) d: z.infer<typeof esquema>) { return this.f.crear(d); }

  @Delete(':id') @HttpCode(200) @RequierePermiso('sueldos.liquidar')
  eliminar(@Param('id', ParseUUIDPipe) id: string) { return this.f.eliminar(id); }
}
