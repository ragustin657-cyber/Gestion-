import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, Res, StreamableFile } from '@nestjs/common';
import { z } from 'zod';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import { devolvibles } from '../../stock/lotes/lotes';
import type { Response } from 'express';
import { EmisionService } from '../emision/emision.service';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { ComprobantesVentaService } from './comprobantes.service';
import { DatosComprobanteVenta, esquemaComprobanteVenta, esquemaMail, esquemaMailMasivo, esquemaModificacionVenta } from './dto';
import { MailVentasService, TextoMail } from './mail-ventas.service';

@Controller('ventas/comprobantes')
export class ComprobantesVentaController {
  constructor(
    private readonly comprobantes: ComprobantesVentaService,
    private readonly emision: EmisionService,
    private readonly tenant: TenantPrisma,
    private readonly mail: MailVentasService,
  ) {}

  /** Con `emitir: true` pide el CAE a continuación; si ARCA falla, el comprobante queda guardado y se informa el error. */
  @Post() @RequierePermiso('venta.emitir')
  async crear(@Body(new ZodValidationPipe(esquemaComprobanteVenta)) d: DatosComprobanteVenta) {
    const c = await this.comprobantes.crear(d);
    return d.emitir ? this.emision.emitir(c.id, { excederCredito: d.excederCredito }) : c;
  }

  @Post(':id/emitir') @RequierePermiso('venta.emitir')
  emitir(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(z.object({ excederCredito: z.boolean().optional() }).default({}))) d: { excederCredito?: boolean }) {
    return this.emision.emitir(id, d);
  }

  @Put(':id') @RequierePermiso('venta.emitir')
  modificar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaModificacionVenta)) d: DatosComprobanteVenta & { version: number }) {
    return this.comprobantes.modificar(id, d.version, d);
  }

  /** E61b: lo devolvible por lote de una factura (nota de crédito con devolución). */
  @Get(':id/devolvibles-lotes') @RequierePermiso('venta.ver')
  async devolviblesLotes(@Param('id', ParseUUIDPipe) id: string, @Query('articuloId', ParseUUIDPipe) articuloId: string) {
    await this.comprobantes.obtener(id);
    const f = await devolvibles(this.tenant.db, { articuloId, facturaId: id });
    return f.lotes.filter((l) => l.cantidad.gt(0)).map((l) => ({ loteId: l.loteId, codigo: l.codigo, vencimiento: l.vencimiento?.toISOString().slice(0, 10) ?? null, cantidad: l.cantidad.toString() }));
  }

  /** E117: comprobantes por mail. */
  @Post('mail-masivo') @RequierePermiso('venta.emitir')
  mailMasivo(@Body(new ZodValidationPipe(esquemaMailMasivo)) d: { ids: string[] }) { return this.mail.masivo(d.ids); }

  @Post(':id/mail') @RequierePermiso('venta.emitir')
  mail_(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaMail)) d: TextoMail) { return this.mail.comprobante(id, d); }

  @Get(':id/pdf') @RequierePermiso('venta.ver')
  async pdf(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const { nombre, contenido } = await this.comprobantes.pdf(id);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nombre}"` });
    return new StreamableFile(contenido);
  }

  @Delete(':id') @RequierePermiso('venta.emitir')
  eliminar(@Param('id', ParseUUIDPipe) id: string) {
    return this.comprobantes.eliminar(id);
  }
}
