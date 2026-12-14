import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../comun/zod.pipe';
import { Columna, Fila, tablaPdf, tablaXlsx } from '../contabilidad/consultas/exportar';
import { TenantPrisma } from '../prisma/tenant-prisma.service';
import { PagosSueldosService } from './pagos.service';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida');
const origen = { cuentaBancariaId: z.string().uuid().nullish(), cajaId: z.string().uuid().nullish() };
const esquemaPago = z.object({ fecha, ...origen, reciboIds: z.array(z.string().uuid()).min(1).optional() });
const esquemaPagoCargas = z.object({ anio: z.number().int().min(2000).max(2100), mes: z.number().int().min(1).max(12), cuentaContableDeudaId: z.string().uuid(), importe: z.number().positive(), fecha, ...origen, detalle: z.string().max(200).nullish() });

@Controller('sueldos')
export class PagosSueldosController {
  constructor(private readonly p: PagosSueldosService, private readonly tenant: TenantPrisma) {}

  @Get('vep-f931') @RequierePermiso('sueldos.ver')
  async vep(@Query('anio') anio: string, @Query('mes') mes: string, @Query('formato') formato: string | undefined, @Res({ passthrough: true }) res: Response) {
    const v = await this.p.datosVep(Number(anio), Number(mes));
    if (formato !== 'xlsx' && formato !== 'pdf') return v;
    const columnas: Columna[] = [{ titulo: 'Impuesto', ancho: 10 }, { titulo: 'Concepto', ancho: 10 }, { titulo: 'Subconcepto', ancho: 12 }, { titulo: 'Descripción', ancho: 40 }, { titulo: 'Importe', ancho: 16, importe: true }];
    const filas: Fila[] = [...v.lineas.map((l): Fila => [l.impuesto, l.concepto, l.subconcepto, l.descripcion, l.importe]), ['Total', '', '', '', v.total]];
    const [a, m] = v.periodo.split('-');
    const titulo = 'Datos para el VEP del F.931', sub = `Período ${m}/${a} — CUIT ${v.cuit}`, nombre = `vep-f931-${v.periodo}`;
    if (formato === 'xlsx') {
      res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${nombre}.xlsx"` });
      return new StreamableFile(await tablaXlsx(titulo, sub, columnas, filas));
    }
    const empresa = await this.tenant.db.empresa.findUniqueOrThrow({ where: { id: this.tenant.empresaId } });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${nombre}.pdf"` });
    return new StreamableFile(await tablaPdf(empresa.razonSocial, titulo, sub, columnas, filas));
  }

  @Post('liquidaciones/:id/pagos') @RequierePermiso('sueldos.liquidar')
  pagar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaPago)) d: z.infer<typeof esquemaPago>) { return this.p.pagar(id, d); }

  @Post('pagos/:id/anular') @RequierePermiso('sueldos.liquidar')
  anular(@Param('id', ParseUUIDPipe) id: string) { return this.p.anular(id); }

  @Get('cargas-sociales') @RequierePermiso('sueldos.ver')
  cargas(@Query('anio') anio: string, @Query('mes') mes: string) { return this.p.cargasSociales(Number(anio), Number(mes)); }

  @Get('cargas-sociales/pagos') @RequierePermiso('sueldos.ver')
  pagosCargas(@Query('anio') anio: string, @Query('mes') mes: string) { return this.p.pagosCargas(Number(anio), Number(mes)); }

  @Post('cargas-sociales/pagos') @RequierePermiso('sueldos.liquidar')
  pagarCargas(@Body(new ZodValidationPipe(esquemaPagoCargas)) d: z.infer<typeof esquemaPagoCargas>) { return this.p.pagarCargas(d); }

  @Post('cargas-sociales/pagos/:id/anular') @RequierePermiso('sueldos.liquidar')
  anularCargas(@Param('id', ParseUUIDPipe) id: string) { return this.p.anularCargas(id); }
}
