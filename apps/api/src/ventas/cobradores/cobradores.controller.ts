import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { CobradoresService, DatosCobrador } from './cobradores.service';

const esquema = z.object({ nombre: z.string().trim().min(1, 'Indique el nombre').max(80), activo: z.boolean().optional() });

@Controller('ventas/cobradores')
export class CobradoresController {
  constructor(private readonly cobradores: CobradoresService) {}

  @Get() @RequierePermiso()
  listar() { return this.cobradores.listar(); }

  @Post() @RequierePermiso('venta.maestros')
  crear(@Body(new ZodValidationPipe(esquema)) d: DatosCobrador) { return this.cobradores.crear(d); }

  @Patch(':id') @RequierePermiso('venta.maestros')
  modificar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquema)) d: DatosCobrador) { return this.cobradores.modificar(id, d); }
}
