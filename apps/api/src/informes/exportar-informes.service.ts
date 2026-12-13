import { BadRequestException, Injectable } from '@nestjs/common';
import { ConsultasContablesService } from '../contabilidad/consultas/consultas.service';
import { Columna, Fila, tablaPdf, tablaXlsx } from '../contabilidad/consultas/exportar';
import { InformesService } from './informes.service';

type Q = Record<string, string | undefined>;
export type InformeExportable = 'ventas' | 'margenes' | 'antiguedad' | 'rotacion';
export interface ArchivoInforme { nombre: string; tipo: string; contenido: Buffer }
const fAR = (s?: string) => (s ? s.split('-').reverse().join('/') : '');
const enUsd = (q: Q) => (q.moneda === 'USD' ? ' · En dólares' : '');

/** Excel o PDF de los informes de gestión: lo usan la exportación y los envíos programados (E80). */
@Injectable()
export class ExportarInformesService {
  constructor(private readonly informes: InformesService, private readonly contables: ConsultasContablesService) {}

  private columnasVentas(nombre: string): Columna[] {
    return [{ titulo: nombre, ancho: 260 }, { titulo: 'Ventas', ancho: 100, importe: true }, { titulo: 'Costo', ancho: 100, importe: true }, { titulo: 'Margen', ancho: 100, importe: true }, { titulo: 'Margen %', ancho: 70, importe: true }, { titulo: 'Sin costo', ancho: 100, importe: true }];
  }

  async tabla(formato: string | undefined, nombre: string, titulo: string, subtitulo: string, columnas: Columna[], filas: Fila[]): Promise<ArchivoInforme> {
    if (formato === 'xlsx') return { nombre: `${nombre}.xlsx`, tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', contenido: await tablaXlsx(titulo, subtitulo, columnas, filas) };
    if (formato === 'pdf') return { nombre: `${nombre}.pdf`, tipo: 'application/pdf', contenido: await tablaPdf((await this.contables.empresa()).razonSocial, titulo, subtitulo, columnas, filas) };
    throw new BadRequestException('Formato inválido: use xlsx o pdf');
  }

  /** Datos (sin formato) o archivo (con formato) de un informe. */
  async informe(informe: InformeExportable, q: Q): Promise<{ datos: unknown; archivo?: ArchivoInforme }> {
    if (informe === 'ventas') {
      const r = await this.informes.ventas(q);
      if (!q.formato) return { datos: r };
      const t = r.totales;
      return { datos: r, archivo: await this.tabla(q.formato, `ventas-${q.desde}-${q.hasta}`, `Ventas por ${q.agrupar === 'articulo' ? 'artículo' : q.agrupar === 'mes' ? 'mes' : 'cliente'}`, `${fAR(q.desde)} al ${fAR(q.hasta)}${enUsd(q)}${r.aviso ? ` · ${r.aviso}` : ''}`, this.columnasVentas(q.agrupar === 'articulo' ? 'Artículo' : q.agrupar === 'mes' ? 'Mes' : 'Cliente'),
        [...r.filas.map((f) => [f.nombre, f.ventas, f.costo, f.margen, f.margenPct, f.sinCosto]), ['Total', t.ventas, t.costo, t.margen, t.margenPct, t.sinCosto]]) };
    }
    if (informe === 'antiguedad') {
      const r = await this.informes.antiguedad(q);
      if (!q.formato) return { datos: r };
      const imp = (titulo: string) => ({ titulo, ancho: 85, importe: true });
      const t = r.totales;
      return { datos: r, archivo: await this.tabla(q.formato, `antiguedad-${q.tipo}-${q.fecha}`, `Antigüedad de saldos de ${q.tipo}`, `Al ${fAR(q.fecha)}${enUsd(q)}`,
        [{ titulo: q.tipo === 'clientes' ? 'Cliente' : 'Proveedor', ancho: 200 }, imp('A vencer'), imp('1–30'), imp('31–60'), imp('61–90'), imp('Más de 90'), imp('A favor'), imp('Total')],
        [...r.filas.map((f) => [f.nombre, f.aVencer, f.d1_30, f.d31_60, f.d61_90, f.mas90, f.aFavor, f.total]), ['Total', t.aVencer, t.d1_30, t.d31_60, t.d61_90, t.mas90, t.aFavor, t.total]]) };
    }
    if (informe === 'rotacion') {
      const r = await this.informes.rotacion(q);
      if (!q.formato) return { datos: r };
      const t = r.totales;
      return { datos: r, archivo: await this.tabla(q.formato, `rotacion-${q.desde}-${q.hasta}`, 'Rotación de stock', `${fAR(q.desde)} al ${fAR(q.hasta)}${enUsd(q)}`,
        [{ titulo: 'Artículo', ancho: 230 }, { titulo: 'Stock inicial', ancho: 95, importe: true }, { titulo: 'Stock final', ancho: 95, importe: true }, { titulo: 'Costo vendido', ancho: 95, importe: true }, { titulo: 'Rotación', ancho: 70, importe: true }, { titulo: 'Días de cobertura', ancho: 90, importe: true }],
        [...r.filas.map((f) => [`${f.codigo} ${f.descripcion}`, f.stockInicial, f.stockFinal, f.costoVendido, f.rotacion, f.diasCobertura]), ['Total', t.stockInicial, t.stockFinal, t.costoVendido, t.rotacion, t.diasCobertura]]) };
    }
    const r = await this.informes.margenes(q);
    if (!q.formato) return { datos: r };
    const t = r.totales;
    return { datos: r, archivo: await this.tabla(q.formato, `margenes-${q.desde}-${q.hasta}`, 'Márgenes', `${fAR(q.desde)} al ${fAR(q.hasta)}${enUsd(q)} · Cobertura ${t.cobertura ?? '—'} %`, this.columnasVentas(q.agrupar === 'cliente' ? 'Cliente' : 'Artículo'),
      [...r.filas.map((f) => [f.nombre, f.ventas, f.costo, f.margen, f.margenPct, f.sinCosto]), ['Total', t.ventas, t.costo, t.margen, t.margenPct, t.sinCosto]]) };
  }
}
