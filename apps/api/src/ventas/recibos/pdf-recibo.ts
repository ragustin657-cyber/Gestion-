import { pesosAR } from '../../comun/importe';
import PDFDocument from 'pdfkit';
import { importeAR } from '../pdf/pdf-venta';

/** E127: fila con importe en su moneda (sin moneda o ARS = pesos). */
export interface FilaRecibo { descripcion: string; importe: string; moneda?: string }

/** Importe de una fila: en otra moneda lleva su código para no confundirlo con pesos. */
export const importeFila = (f: FilaRecibo) => `${f.moneda && f.moneda !== 'ARS' ? `${f.moneda} ` : ''}${importeAR(f.importe)}`;

export interface DatosPdfRecibo {
  numero: string;
  fecha: string;
  empresa: { razonSocial: string; cuit: string; domicilio?: string | null };
  cliente: { razonSocial: string; cuit: string };
  /** Comprobantes cancelados: descripción e importe. */
  aplicaciones: FilaRecibo[];
  /** Valores recibidos: descripción e importe (el efectivo, en su moneda). */
  valores: FilaRecibo[];
  retenciones: FilaRecibo[];
  total: string;
  anulado: boolean;
}

/** PDF del recibo de cobranza (E117): comprobantes cancelados, valores, retenciones y total. */
export function pdfRecibo(d: DatosPdfRecibo): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, compress: process.env.NODE_ENV !== 'test', info: { Title: `Recibo Nro. ${d.numero}` } });
    const partes: Buffer[] = [];
    doc.on('data', (c: Buffer) => partes.push(c));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);
    doc.font('Helvetica-Bold').fontSize(14).text(d.empresa.razonSocial, 40, 40);
    doc.font('Helvetica').fontSize(9).text(`CUIT ${d.empresa.cuit}${d.empresa.domicilio ? ` · ${d.empresa.domicilio}` : ''}`);
    doc.font('Helvetica-Bold').fontSize(14).text(`Recibo N° ${d.numero}`, 300, 40, { align: 'right' });
    doc.font('Helvetica').fontSize(9).text(`Fecha: ${d.fecha}`, 300, 60, { align: 'right' });
    doc.text('Documento no válido como factura', 300, 72, { align: 'right' });
    doc.moveTo(40, 92).lineTo(555, 92).stroke();
    doc.fontSize(10).text(`Recibimos de ${d.cliente.razonSocial}${d.cliente.cuit ? ` (CUIT ${d.cliente.cuit})` : ''} la suma de ${pesosAR(d.total)}.`, 40, 102, { width: 515 });
    let y = 135;
    const seccion = (titulo: string, filas: FilaRecibo[]) => {
      if (!filas.length) return;
      if (y > 700) { doc.addPage(); y = 40; }
      doc.font('Helvetica-Bold').fontSize(10).text(titulo, 40, y);
      doc.font('Helvetica').fontSize(9);
      for (const f of filas) {
        y += 15;
        if (y > 760) { doc.addPage(); y = 40; }
        doc.text(f.descripcion, 50, y, { width: 400 }).text(importeFila(f), 455, y, { width: 100, align: 'right' });
      }
      y += 25;
    };
    seccion('Comprobantes cancelados', d.aplicaciones);
    seccion('Valores recibidos', d.valores);
    seccion('Retenciones', d.retenciones);
    doc.font('Helvetica-Bold').fontSize(11).text('Total', 340, y).text(pesosAR(d.total), 405, y, { width: 150, align: 'right' });
    if (d.anulado) doc.fillColor('#c00').fontSize(40).text('ANULADO', 40, 380, { width: 515, align: 'center' }).fillColor('black');
    doc.end();
  });
}
