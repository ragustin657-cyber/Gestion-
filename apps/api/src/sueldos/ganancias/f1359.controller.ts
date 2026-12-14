import { BadRequestException, Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { F1359Service } from './f1359.service';

const txt = (res: Response, a: { nombre: string; contenido: Buffer }) => {
  res.set({ 'Content-Type': 'text/plain; charset=windows-1252', 'Content-Disposition': `attachment; filename="${a.nombre}"` });
  return new StreamableFile(a.contenido);
};
const pdf = (res: Response, nombre: string, contenido: Buffer) => {
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${nombre}"` });
  return new StreamableFile(contenido);
};

/** Secuencia de la presentación (E101): vacía = 0 (original); 1 a 99 rectificativas. */
const secuenciaDe = (q: string | undefined) => {
  if (q === undefined || q === '') return 0;
  if (!/^\d{1,2}$/.test(q)) throw new BadRequestException('La secuencia va de 0 a 99');
  return Number(q);
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const empleadosDe = (q: string | undefined) => {
  const ids = (q ?? '').split(',').map((x) => x.trim()).filter((x) => x);
  if (ids.some((x) => !UUID.test(x))) throw new BadRequestException('Empleado inválido');
  return ids;
};

/** F.1359 y certificados de Ganancias de cuarta (spec E32 §6 a §8). */
@Controller('sueldos')
export class F1359Controller {
  constructor(private readonly f: F1359Service) {}

  @Get('ganancias/f1359/anual/:anio') @RequierePermiso('sueldos.liquidar')
  async anual(@Param('anio', ParseIntPipe) anio: number, @Query('secuencia') s: string | undefined, @Res({ passthrough: true }) res: Response) { return txt(res, await this.f.anual(anio, secuenciaDe(s))); }

  @Get('ganancias/f1359/final/:anio/:mes') @RequierePermiso('sueldos.liquidar')
  async final(@Param('anio', ParseIntPipe) anio: number, @Param('mes', ParseIntPipe) mes: number, @Query('secuencia') s: string | undefined, @Res({ passthrough: true }) res: Response) {
    return txt(res, await this.f.final(anio, mes, secuenciaDe(s)));
  }

  @Get('ganancias/f1359/distracto/:anio') @RequierePermiso('sueldos.liquidar')
  async distracto(@Param('anio', ParseIntPipe) anio: number, @Query('secuencia') s: string | undefined, @Res({ passthrough: true }) res: Response) { return txt(res, await this.f.distracto(anio, secuenciaDe(s))); }

  @Get('ganancias/f1359/informativa/:anio/:mes') @RequierePermiso('sueldos.liquidar')
  async informativa(@Param('anio', ParseIntPipe) anio: number, @Param('mes', ParseIntPipe) mes: number, @Query('empleados') e: string | undefined, @Query('secuencia') s: string | undefined, @Res({ passthrough: true }) res: Response) {
    const secuencia = secuenciaDe(s);
    return txt(res, await this.f.informativa(anio, mes, empleadosDe(e), secuencia));
  }

  @Get('ganancias/f1359/informativa/:anio/:mes/certificados.pdf') @RequierePermiso('sueldos.liquidar')
  async certificadosInformativa(@Param('anio', ParseIntPipe) anio: number, @Param('mes', ParseIntPipe) mes: number, @Query('empleados') e: string | undefined, @Res({ passthrough: true }) res: Response) {
    return pdf(res, `certificados-ganancias-informativa-${anio}${String(mes).padStart(2, '0')}.pdf`, await this.f.certificadosInformativa(anio, mes, empleadosDe(e)));
  }

  @Get('ganancias/anual/:anio/certificados.pdf') @RequierePermiso('sueldos.ver')
  async certificados(@Param('anio', ParseIntPipe) anio: number, @Res({ passthrough: true }) res: Response) { return pdf(res, `certificados-ganancias-${anio}.pdf`, await this.f.certificadosAnual(anio)); }

  @Get('liquidaciones/:id/ganancias-certificado.pdf') @RequierePermiso('sueldos.ver')
  async certificadoFinal(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) { return pdf(res, 'certificado-ganancias.pdf', await this.f.certificadoFinal(id)); }
}
