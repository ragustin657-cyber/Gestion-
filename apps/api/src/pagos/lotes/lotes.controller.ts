import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { zFecha } from '../../compras/comun';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { esquemaMotivo } from '../ordenes/dto';
import { DatosConfirmarLote, DatosGenerarLote, esquemaConfirmarLote, esquemaGenerarLote } from './dto';
import { LotesPagoService } from './lotes.service';

@Controller('pagos/lotes')
@RequierePermiso('pago.ejecutar')
export class LotesPagoController {
  constructor(private readonly lotes: LotesPagoService) {}

  @Get('candidatas')
  candidatas(@Query('cuentaBancariaId', ParseUUIDPipe) cuentaBancariaId: string, @Query('fechaPago') fechaPago: string) {
    const f = zFecha.safeParse(fechaPago ?? '');
    if (!f.success) throw new BadRequestException('Fecha inválida');
    return this.lotes.candidatas(cuentaBancariaId, f.data);
  }

  @Get()
  listar() {
    return this.lotes.listar();
  }

  @Get(':id')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.lotes.obtener(id);
  }

  @Get(':id/archivo')
  async archivo(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const l = await this.lotes.archivo(id);
    res.set({ 'Content-Type': l.nombreArchivo.endsWith('.csv') ? 'text/csv; charset=latin1' : 'text/plain; charset=latin1', 'Content-Disposition': `attachment; filename="${l.nombreArchivo}"` });
    return new StreamableFile(Buffer.from(l.archivo));
  }

  @Post()
  generar(@Body(new ZodValidationPipe(esquemaGenerarLote)) d: DatosGenerarLote) {
    return this.lotes.generar(d);
  }

  @Post(':id/confirmar') @HttpCode(200)
  confirmar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaConfirmarLote)) d: DatosConfirmarLote) {
    return this.lotes.confirmar(id, d);
  }

  @Post(':id/anular') @HttpCode(200)
  anular(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaMotivo)) b: { version: number; motivo: string }) {
    return this.lotes.anular(id, b.version, b.motivo);
  }
}
