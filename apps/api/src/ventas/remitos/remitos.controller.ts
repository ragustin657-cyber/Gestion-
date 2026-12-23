import { z } from 'zod';
import { CotService } from './cot/cot.service';
import { esquemaTraslado, type DatosTraslado } from './cot/traslado';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { DatosRemito, esquemaAnulacionRemito, esquemaDevolucion, type DatosDevolucion, esquemaRemito } from './dto';
import { RemitosService } from './remitos.service';
import { PedidosService } from '../pedidos/pedidos.service';

@Controller('ventas/remitos')
export class RemitosController {
  constructor(private readonly remitos: RemitosService, private readonly cot: CotService) {}

  @Get() @RequierePermiso('venta.ver')
  listar(@Query() q: { terceroId?: string; pendientes?: string; tipo?: string }) {
    return this.remitos.listar(q);
  }

  @Get('pendientes-facturar') @RequierePermiso('venta.ver')
  pendientes(@Query('terceroId') terceroId?: string) {
    return this.remitos.pendientesFacturar(terceroId);
  }

  /** E54: lo que queda por devolver de los remitos de entrega del cliente. */
  @Get('devolvibles') @RequierePermiso('venta.ver')
  devolvibles(@Query('terceroId', ParseUUIDPipe) terceroId: string) {
    return this.remitos.devolvibles(terceroId);
  }

  /** E61b: lo devolvible por lote de un renglón de remito de entrega. */
  @Get('devolvibles-lotes') @RequierePermiso('venta.ver')
  devolviblesLotes(@Query('remitoRenglonId', ParseUUIDPipe) remitoRenglonId: string) {
    return this.remitos.devolviblesLotes(remitoRenglonId);
  }

  /** E54: devoluciones pendientes de acreditar (nota de crédito). */
  @Get('pendientes-acreditar') @RequierePermiso('venta.ver')
  pendientesAcreditar(@Query('terceroId', ParseUUIDPipe) terceroId: string) {
    return this.remitos.pendientesAcreditar(terceroId);
  }

  /** E57: pedir o reintentar el COT de ARBA. */
  @Post(':id/cot') @RequierePermiso('pedido.gestionar')
  async pedirCot(@Param('id', ParseUUIDPipe) id: string) {
    await this.remitos.obtener(id);
    return this.cot.pedir(id);
  }

  @Get(':id/cot/archivo') @RequierePermiso('pedido.gestionar')
  async archivoCot(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    await this.remitos.obtener(id);
    const { nombre, contenido } = await this.cot.archivo(id);
    res.set({ 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="${nombre}"` });
    return contenido;
  }

  @Put(':id/cot') @RequierePermiso('pedido.gestionar')
  async cargarCot(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(z.object({ cot: z.string().regex(/^\d{16}$/, 'El COT tiene 16 dígitos') }))) d: { cot: string }) {
    await this.remitos.obtener(id);
    return this.cot.cargarManual(id, d.cot);
  }

  /** E57: datos del traslado (COT de ARBA). */
  @Put(':id/traslado') @RequierePermiso('pedido.gestionar')
  actualizarTraslado(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaTraslado)) d: DatosTraslado) {
    return this.remitos.actualizarTraslado(id, d);
  }

  @Get(':id') @RequierePermiso('venta.ver')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.remitos.obtener(id);
  }

  @Get(':id/pdf') @RequierePermiso('venta.ver')
  async pdf(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const { nombre, contenido } = await this.remitos.pdf(id);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nombre}"` });
    return new StreamableFile(contenido);
  }

  @Post() @RequierePermiso('pedido.gestionar')
  crear(@Body(new ZodValidationPipe(esquemaRemito)) d: DatosRemito) {
    return this.remitos.crear(d);
  }

  /** E54: remito de devolución. */
  @Post('devoluciones') @RequierePermiso('pedido.gestionar')
  devolucion(@Body(new ZodValidationPipe(esquemaDevolucion)) d: DatosDevolucion) {
    return this.remitos.crearDevolucion(d);
  }

  @Post(':id/anular') @RequierePermiso('pedido.gestionar')
  anular(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaAnulacionRemito)) d: { motivo: string }) {
    return this.remitos.anular(id, d.motivo);
  }
}

/** Remitos y pedidos con cantidades pendientes de facturar de un cliente (selector de la factura). */
@Controller('ventas/pendientes-facturar')
export class PendientesFacturarController {
  constructor(
    private readonly remitos: RemitosService,
    private readonly pedidos: PedidosService,
  ) {}

  @Get() @RequierePermiso('venta.ver')
  async pendientes(@Query('terceroId') terceroId?: string) {
    const pedidos = await this.pedidos.listar({ terceroId, pendientes: 'facturar' });
    const conStock = new Set((await this.pedidos.articulosConStock(pedidos.flatMap((p) => p.renglones.map((r) => r.articuloId)))));
    return {
      remitos: await this.remitos.pendientesFacturar(terceroId),
      pedidos: pedidos.flatMap((p) => p.renglones
        .filter((r) => Number(r.pendienteFacturar) > 0 && !(r.articuloId && conStock.has(r.articuloId)))
        .map((r) => ({ pedidoRenglonId: r.id, pedidoId: p.id, numero: `Pedido ${p.numero}`, articuloId: r.articuloId, descripcion: r.descripcion, cantidad: r.cantidad.toString(), pendiente: r.pendienteFacturar, precioUnitario: r.precioUnitario.toString(), alicuota: r.alicuota, bonificacionPct: r.bonificacionPct.toString(), monedaPedido: p.monedaCodigo, cotizacionPedido: p.cotizacion.toString(), vendedorPedido: p.vendedorId }))),
    };
  }
}
