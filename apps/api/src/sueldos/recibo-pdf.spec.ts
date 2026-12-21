import { DatosRecibo, enHojasSeparadas, finDuplicado, pdfRecibos } from './recibo-pdf';

const recibo = (n: number): DatosRecibo => ({
  empresa: { razonSocial: 'Demo SA', cuit: '30712345671', domicilio: 'Calle 1' },
  empleado: { legajo: 1, apellido: 'Pérez', nombre: 'Juan', cuil: '20123456786', categoria: 'Vendedor A', fechaIngreso: '2020-01-01', antiguedadAnios: 6, basico: '1000000', formaPago: 'TRANSFERENCIA' },
  periodo: '11/2026', numero: 1,
  renglones: Array.from({ length: n }, (_, i) => ({ codigo: String(100 + i), nombre: `Concepto ${i}`, clase: 'REMUNERATIVO' as const, cantidad: null, base: null, porcentaje: null, importe: '1000' })),
  totales: { remunerativo: String(n * 1000), noRemunerativo: '0', descuentos: '0', neto: String(n * 1000) },
  deposito: { fecha: null, banco: null, periodo: null }, fechaPago: '2026-11-28', borrador: false,
});
const paginas = (b: Buffer) => (b.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

describe('recibo de sueldo en PDF (E126)', () => {
  it('un recibo corto lleva original y duplicado en una hoja; uno largo, una hoja para cada copia', async () => {
    expect(paginas(await pdfRecibos([recibo(10)]))).toBe(1);
    expect(paginas(await pdfRecibos([recibo(40)]))).toBe(2);
    // revisión: el mayor recibo que va en media hoja termina dentro de la página (sin hoja suelta con la firma)
    let n = 1;
    while (!enHojasSeparadas(recibo(n + 1))) n++;
    const d = finDuplicado(recibo(n));
    expect([d.paginas, d.fin <= d.limite]).toEqual([1, true]);
  });
});
