import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { zMotivo } from '../../compras/comun';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { DatosRecibo, esquemaRecibo } from './dto';
import { RecibosService } from './recibos.service';
import { esquemaMail } from '../comprobantes/dto';
import { MailVentasService, TextoMail } from '../comprobantes/mail-ventas.service';

const esquemaAnular = z.object({ motivo: zMotivo });

@Controller('ventas/recibos')
export class RecibosController {
  constructor(private readonly recibos: RecibosService, private readonly mail: MailVentasService) {}

  @Post() @RequierePermiso('cobro.registrar')
  crear(@Body(new ZodValidationPipe(esquemaRecibo)) d: DatosRecibo) {
    return this.recibos.crear(d);
  }

  @Post(':id/mail') @RequierePermiso('cobro.registrar')
  mail_(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaMail)) d: TextoMail) {
    return this.mail.recibo(id, d);
  }

  @Get(':id/pdf') @RequierePermiso('venta.ver')
  async pdf(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const { nombre, contenido } = await this.recibos.pdf(id);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nombre}"` });
    return new StreamableFile(contenido);
  }

  @Get(':id') @RequierePermiso('venta.ver')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.recibos.obtener(id);
  }

  @Post(':id/anular') @HttpCode(200) @RequierePermiso('cobro.registrar')
  anular(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaAnular)) b: { motivo: string }) {
    return this.recibos.anular(id, b.motivo);
  }
}
