import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { DatosResumen, DatosTarjetaCorporativa, TarjetasCorporativasService } from './tarjetas-corporativas.service';

const zFecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida');
const zNoNegativo = z.number().finite().min(0, 'No puede ser negativo');
const esquemaTarjeta = z.object({
  nombre: z.string().trim().min(1).max(60), ultimosDigitos: z.string().trim().regex(/^\d{4}$/, 'Indique los últimos 4 dígitos').nullish().or(z.literal('')),
  cuentaBancariaId: z.string().uuid(), cuentaContableId: z.string().uuid().nullish(), activa: z.boolean().optional(),
});
const esquemaResumen = z.object({
  tarjetaId: z.string().uuid(), fechaCierre: zFecha, fechaPago: zFecha, consumoIds: z.array(z.string().uuid()),
  cargos: zNoNegativo.default(0), ivaCargos: zNoNegativo.default(0), cuentaBancariaId: z.string().uuid().nullish(),
});
const esquemaMotivo = z.object({ motivo: z.string().trim().min(1, 'Indique el motivo').max(200) });

/** Tarjetas corporativas (E116). */
@Controller('tesoreria')
export class TarjetasCorporativasController {
  constructor(private readonly s: TarjetasCorporativasService) {}

  @Get('tarjetas-corporativas') @RequierePermiso('tesoreria.ver')
  listar() { return this.s.listar(); }

  @Post('tarjetas-corporativas') @RequierePermiso('tesoreria.tarjetas')
  crear(@Body(new ZodValidationPipe(esquemaTarjeta)) d: DatosTarjetaCorporativa) { return this.s.crear(d); }

  @Put('tarjetas-corporativas/:id') @RequierePermiso('tesoreria.tarjetas')
  modificar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaTarjeta)) d: DatosTarjetaCorporativa) { return this.s.modificar(id, d); }

  @Get('tarjetas-corporativas/:id/consumos') @RequierePermiso('tesoreria.ver')
  consumos(@Param('id', ParseUUIDPipe) id: string, @Query('pendientes') pendientes?: string) { return this.s.consumos(id, pendientes === 'true'); }

  @Get('resumenes-tarjeta-corporativa') @RequierePermiso('tesoreria.ver')
  resumenes() { return this.s.resumenes(); }

  @Post('resumenes-tarjeta-corporativa') @RequierePermiso('tesoreria.tarjetas')
  pagar(@Body(new ZodValidationPipe(esquemaResumen)) d: DatosResumen) { return this.s.pagarResumen(d); }

  @Post('resumenes-tarjeta-corporativa/:id/anular') @RequierePermiso('tesoreria.tarjetas')
  anular(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaMotivo)) d: { motivo: string }) { return this.s.anularResumen(id, d.motivo); }
}
