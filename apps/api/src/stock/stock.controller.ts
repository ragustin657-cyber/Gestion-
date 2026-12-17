import { esFechaIso } from '../comun/esquemas';
import { BadRequestException, Body, Controller, Get, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { TenantPrisma } from '../prisma/tenant-prisma.service';
import { propuesta } from './lotes/lotes';
import { ModoStockNegativo } from '@prisma/client';
import { z } from 'zod';
import { RequiereAlguno, RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../comun/zod.pipe';
import { ConfigStockService } from './config-stock.service';

const esquemaConfig = z.object({ stockNegativo: z.nativeEnum(ModoStockNegativo).optional(), lotesVencidos: z.nativeEnum(ModoStockNegativo).optional(), costoPorDeposito: z.boolean().optional() });

@Controller('stock')
export class StockController {
  constructor(private readonly config: ConfigStockService, private readonly tenant: TenantPrisma) {}

  /** E61: propuesta FEFO de lotes para una salida. */
  @Get('lotes/propuesta')
  @RequiereAlguno('stock.ver', 'stock.operar', 'venta.emitir', 'pedido.gestionar', 'fc.crear')
  async propuesta(@Query('articuloId', ParseUUIDPipe) articuloId: string, @Query('depositoId', ParseUUIDPipe) depositoId: string, @Query('cantidad') cantidad: string, @Query('fecha') fecha?: string) {
    const db = this.tenant.db;
    if (fecha && !esFechaIso(fecha)) throw new BadRequestException('Fecha inválida');
    const f = fecha ? new Date(`${fecha}T00:00:00Z`) : new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
    const n = Number(cantidad);
    if (!(n > 0)) throw new BadRequestException('Indique la cantidad');
    const { hay: _hay, ...p } = await propuesta(db, { articuloId, depositoId, cantidad: n, fecha: f, incluirVencidos: (await this.config.modoVencidos(db)) === 'AVISAR' });
    return p;
  }

  @Get('config')
  @RequierePermiso('stock.ver')
  obtenerConfig() {
    return this.config.obtener();
  }

  @Put('config')
  @RequierePermiso('stock.operar')
  guardarConfig(@Body(new ZodValidationPipe(esquemaConfig)) d: z.infer<typeof esquemaConfig>) {
    return this.config.guardar(d);
  }
}
