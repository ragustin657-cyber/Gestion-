import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { columnaValida } from '../../conciliacion/interprete';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { FormatoLiquidacion, MODELOS_LIQUIDACION_TARJETA } from './importacion-tarjetas';
import { ImportacionTarjetasService } from './importacion-tarjetas.service';

const subida = FileInterceptor('archivo', { limits: { fileSize: 5 * 1024 * 1024 } });
type Archivo = { buffer: Buffer };
const zColumna = z.string().trim().refine(columnaValida, 'Columna inválida (número o letra)');
const zOpcional = zColumna.nullish().or(z.literal('').transform(() => null)).transform((x) => x ?? null);
const esquemaFormato = z.object({
  tipoArchivo: z.enum(['CSV', 'XLSX']), separador: z.enum([',', ';']).nullish().transform((x) => x ?? null), hoja: z.string().trim().nullish().transform((x) => x || null),
  filaInicio: z.number().int().min(1).max(100), formatoFecha: z.enum(['DD/MM/AAAA', 'DD-MM-AAAA', 'AAAA-MM-DD']), separadorDecimal: z.enum([',', '.']),
  columnaFechaPago: zColumna, columnaReferencia: zOpcional, columnaLote: zOpcional, columnaCupon: zColumna, columnaBruto: zColumna,
  columnaArancel: zOpcional, columnaIvaArancel: zOpcional, columnaCostoFinanciero: zOpcional, columnaIvaCostoFinanciero: zOpcional,
  columnaRetIva: zOpcional, columnaRetIibb: zOpcional, columnaRetGanancias: zOpcional, columnaPercIva: zOpcional, columnaPercIibb: zOpcional,
  jurisdiccionIibb: z.string().regex(/^9\d\d$/, 'Jurisdicción inválida').nullish().or(z.literal('').transform(() => null)).transform((x) => x ?? null),
  columnaNeto: zOpcional,
}).refine((f) => f.tipoArchivo !== 'CSV' || !!f.separador, { message: 'Indique el separador del CSV' });
const esquemaSubida = z.object({ tarjetaId: z.string().uuid('Tarjeta inválida'), referencias: z.string().optional() });

/** Importación de liquidaciones de tarjeta (spec E114). */
@Controller('tesoreria')
export class ImportacionTarjetasController {
  constructor(private readonly s: ImportacionTarjetasService) {}

  @Get('tarjetas/modelos-liquidacion') @RequierePermiso('tesoreria.ver')
  modelos() { return MODELOS_LIQUIDACION_TARJETA; }

  @Get('tarjetas/:id/formato-liquidacion') @RequierePermiso('tesoreria.ver')
  async formato(@Param('id', ParseUUIDPipe) id: string) { return (await this.s.verFormato(id)) ?? null; }

  @Put('tarjetas/:id/formato-liquidacion') @RequierePermiso('tesoreria.maestros.editar')
  guardar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaFormato)) d: FormatoLiquidacion) { return this.s.guardarFormato(id, d); }

  @Post('liquidaciones-tarjeta/importar') @HttpCode(200) @RequierePermiso('tesoreria.tarjetas') @UseInterceptors(subida)
  previsualizar(@Body(new ZodValidationPipe(esquemaSubida)) b: z.infer<typeof esquemaSubida>, @UploadedFile() archivo?: Archivo) {
    return this.s.previsualizar(b.tarjetaId, archivo?.buffer);
  }

  @Post('liquidaciones-tarjeta/importar/confirmar') @RequierePermiso('tesoreria.tarjetas') @UseInterceptors(subida)
  confirmar(@Body(new ZodValidationPipe(esquemaSubida)) b: z.infer<typeof esquemaSubida>, @UploadedFile() archivo?: Archivo) {
    let referencias: string[] | null = null;
    if (b.referencias) {
      try {
        const r = JSON.parse(b.referencias);
        if (!Array.isArray(r) || r.some((x) => typeof x !== 'string')) throw new Error();
        referencias = r;
      } catch {
        throw new BadRequestException('Referencias inválidas');
      }
    }
    return this.s.confirmar(b.tarjetaId, archivo?.buffer, referencias);
  }
}
