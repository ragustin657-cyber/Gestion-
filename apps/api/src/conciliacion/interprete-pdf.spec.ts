import { pdfExtracto, pdfSinTexto } from '../../test/pdf-extracto';
import { FormatoParseo, parsearExtracto } from './interprete';
import { MODELOS_FORMATO } from './modelos-formato';

const PDF: FormatoParseo = { ...MODELOS_FORMATO.GENERICO_PDF };

describe('intérprete de extractos en PDF (E71)', () => {
  it('arma filas y columnas: débito o crédito vacío no corre las columnas; omite títulos, saldo anterior y totales', async () => {
    const buf = await pdfExtracto([
      ['Banco Demo S.A. - Resumen de cuenta corriente'],
      ['Fecha', 'Concepto', 'Referencia', 'Débito', 'Crédito', 'Saldo'],
      [null, 'Saldo anterior', null, null, null, '10.000,00'],
      ['01/11/2026', 'Depósito en efectivo', '123', null, '1.500,00', '11.500,00'],
      ['02/11/2026', 'Comisión mantenimiento', null, '250,00', null, '11.250,00'],
      ['03/11/2026', 'Transferencia recibida de Cliente SA', '9988', null, '20.000,00', '31.250,00'],
      [null, 'Totales', null, '250,00', '21.500,00', null],
    ]);
    const r = await parsearExtracto(buf, PDF);
    expect(r.errores).toEqual([]);
    expect(r.lineas.map((l) => [l.fecha.toISOString().slice(0, 10), l.concepto, l.referencia, l.importe.toString(), l.saldo?.toString()])).toEqual([
      ['2026-11-01', 'Depósito en efectivo', '123', '1500', '11500'],
      ['2026-11-02', 'Comisión mantenimiento', null, '-250', '11250'],
      ['2026-11-03', 'Transferencia recibida de Cliente SA', '9988', '20000', '31250'],
    ]);
    expect(r.advertencias).toContain('Se omitieron 1 renglones del PDF sin fecha');
    expect(r.advertencias.some((a) => a.startsWith('El saldo'))).toBe(false);
  });

  it('varias páginas, en orden', async () => {
    const filas = Array.from({ length: 5 }, (_, i) => [`0${i + 1}/11/2026`, `Mov ${i + 1}`, null, null, `${i + 1},00`, null]);
    const buf = await pdfExtracto([['Fecha', 'Concepto', 'Referencia', 'Débito', 'Crédito', 'Saldo'], ...filas], undefined, 3);
    const r = await parsearExtracto(buf, PDF);
    expect(r.lineas.map((l) => l.concepto)).toEqual(['Mov 1', 'Mov 2', 'Mov 3', 'Mov 4', 'Mov 5']);
  });

  it('PDF sin texto o archivo que no es PDF: error claro', async () => {
    expect((await parsearExtracto(await pdfSinTexto(), PDF)).errores).toEqual([{ fila: 0, mensaje: 'El PDF no tiene texto: puede ser una imagen escaneada' }]);
    expect((await parsearExtracto(Buffer.from('no es un pdf'), PDF)).errores).toEqual([{ fila: 0, mensaje: 'No se pudo leer el archivo PDF' }]);
  });
});
