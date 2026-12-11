import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { zTexto } from '../../comun/esquemas';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { fechaAR } from '../../compras/comun';
import { ConsultasContablesService } from '../consultas/consultas.service';
import { Columna, Fila, tablaPdf } from '../consultas/exportar';
import { BloqueConsolidado, ConsolidacionService } from './consolidacion.service';

const esquemaGrupo = z.object({
  nombre: zTexto.pipe(z.string().max(100)),
  empresas: z.array(z.string().uuid()).max(50),
  cuentasEliminacion: z.array(z.string().trim().regex(/^\d+(\.\d+)*$/, 'Código de cuenta inválido')).max(200),
});
const TITULOS: [string, string][] = [['activo', 'Activo'], ['pasivo', 'Pasivo'], ['patrimonioNeto', 'Patrimonio neto'], ['resultadosPositivos', 'Resultados positivos'], ['resultadosNegativos', 'Resultados negativos']];
/** Con más empresas que esto el PDF muestra solo la suma de las empresas. */
const MAX_COLUMNAS_EMPRESA = 5;

@Controller('contabilidad/consolidacion')
@RequierePermiso('contabilidad.cerrar')
export class ConsolidacionController {
  constructor(private readonly consolidacion: ConsolidacionService, private readonly consultas: ConsultasContablesService) {}

  @Get('empresas')
  @RequierePermiso('plancuentas.ver')
  empresas() {
    return this.consolidacion.empresasAccesibles();
  }

  @Get('grupos')
  @RequierePermiso('plancuentas.ver')
  listar() {
    return this.consolidacion.listar();
  }

  @Post('grupos')
  crear(@Body(new ZodValidationPipe(esquemaGrupo)) d: z.infer<typeof esquemaGrupo>) {
    return this.consolidacion.crear(d);
  }

  @Put('grupos/:id')
  modificar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaGrupo)) d: z.infer<typeof esquemaGrupo>) {
    return this.consolidacion.modificar(id, d);
  }

  @Delete('grupos/:id')
  eliminar(@Param('id', ParseUUIDPipe) id: string) {
    return this.consolidacion.eliminar(id);
  }

  @Get('grupos/:id/balance')
  @RequierePermiso('plancuentas.ver')
  async balance(@Param('id', ParseUUIDPipe) id: string, @Query() q: { fecha?: string; nivel?: string; formato?: string }, @Res({ passthrough: true }) res: Response) {
    const b = await this.consolidacion.balance(id, q);
    if (!q.formato) return b;
    if (q.formato !== 'pdf') throw new BadRequestException('Formato inválido: use pdf');
    const porEmpresa = b.empresas.length <= MAX_COLUMNAS_EMPRESA;
    const imp = (titulo: string, ancho: number): Columna => ({ titulo, ancho, importe: true });
    const anchoImp = porEmpresa ? Math.floor(522 / (b.empresas.length + 2)) : 174;
    const columnas: Columna[] = [
      { titulo: 'Cuenta', ancho: 782 - anchoImp * (porEmpresa ? b.empresas.length + 2 : 3) },
      ...(porEmpresa ? b.empresas.map((e) => imp(e.razonSocial, anchoImp)) : [imp('Suma de las empresas', anchoImp)]),
      imp('Eliminaciones', anchoImp), imp('Consolidado', anchoImp),
    ];
    const valores = (importes: Record<string, string>, eliminacion: string, consolidado: string) => [
      ...(porEmpresa ? b.empresas.map((e) => importes[e.id] ?? '0') : [b.empresas.reduce((t, e) => t + Number(importes[e.id] ?? 0), 0).toFixed(2)]),
      eliminacion, consolidado,
    ];
    const filas: Fila[] = [];
    for (const [clave, titulo] of TITULOS) {
      const bl = (b.bloques as Record<string, BloqueConsolidado>)[clave];
      filas.push([titulo, ...columnas.slice(1).map(() => null)]);
      for (const f of bl.filas) filas.push([`${'  '.repeat(f.nivel - 1)}${f.codigo} ${f.nombre}`, ...valores(f.importes, f.eliminacion, f.consolidado)]);
      filas.push([`Total ${titulo.toLowerCase()}`, ...valores(bl.totales, bl.totales.eliminacion, bl.totales.consolidado)]);
    }
    filas.push(['Control (activo - pasivo - PN - resultado)', ...columnas.slice(1, -1).map(() => null), b.control]);
    const e = await this.consultas.empresa();
    const subtitulo = `${b.grupo.nombre} · al ${fechaAR(b.fecha)}${porEmpresa ? '' : ` · ${b.empresas.length} empresas: columnas sumadas`}`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="balance-consolidado.pdf"');
    return new StreamableFile(await tablaPdf(e.razonSocial, 'Balance consolidado', subtitulo, columnas, filas));
  }
}
