import PDFDocument from 'pdfkit';

/** PDF de prueba con un renglón por arreglo de celdas, en las columnas x indicadas (en puntos). */
export function pdfExtracto(renglones: (string | null)[][], xs = [40, 110, 300, 370, 440, 510], porPagina = 40): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const bufs: Buffer[] = [];
    doc.on('data', (b: Buffer) => bufs.push(b));
    doc.on('end', () => resolve(Buffer.concat(bufs)));
    doc.fontSize(9);
    renglones.forEach((r, i) => {
      if (i && i % porPagina === 0) doc.addPage();
      const y = 60 + (i % porPagina) * 15;
      r.forEach((c, j) => { if (c) doc.text(c, xs[j], y, { lineBreak: false }); });
    });
    doc.end();
  });
}

/** PDF sin texto (solo un rectángulo), como un escaneo. */
export function pdfSinTexto(): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: 'A4' });
    const bufs: Buffer[] = [];
    doc.on('data', (b: Buffer) => bufs.push(b));
    doc.on('end', () => resolve(Buffer.concat(bufs)));
    doc.rect(50, 50, 100, 100).fill('#888');
    doc.end();
  });
}
