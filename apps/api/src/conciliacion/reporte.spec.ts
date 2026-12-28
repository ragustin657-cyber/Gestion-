import { secciones, DatosReporte } from './reporte';

const it_ = (importe: string) => ({ fecha: '2027-01-10', descripcion: 'x', referencia: null, importe });
const datos = (o: Partial<DatosReporte> = {}): DatosReporte => ({
  encabezado: { empresa: 'E', cuit: '1', cuenta: 'Banco', monedaCodigo: 'ARS', periodo: '01/2027', estado: 'ABIERTA', cerradaPor: null, cerradaEn: null },
  saldoExtracto: '1000', creditosNoAcreditados: [], debitosNoDebitados: [], lineasPendientes: [], saldoLibros: '1000', diferencia: '0', ...o,
});

describe('reporte de conciliación (E139)', () => {
  it('separa los movimientos del banco pendientes en créditos y débitos, con importes sin signo y el sentido en el título', () => {
    const s = secciones(datos({ debitosNoDebitados: [it_('50')], lineasPendientes: [it_('300'), it_('-120.5'), it_('20')] }));
    expect(s.map((x) => [x.titulo, x.importe])).toEqual([
      ['Saldo según extracto', '1000'],
      ['(+) Créditos registrados no acreditados por el banco', 0],
      ['(−) Débitos registrados no debitados por el banco', 50],
      ['(−) Créditos del banco pendientes de registrar', 320],
      ['(+) Débitos del banco pendientes de registrar', 120.5],
      ['Saldo según libros', '1000'],
      ['Diferencia', '0'],
    ]);
    expect(s[2].items!.map((x) => x.importe)).toEqual(['50']);
    expect(s[4].items!.map((x) => x.importe)).toEqual(['120.5']);
  });

  it('las secciones cuadran: extracto + créditos − débitos − créditos del banco + débitos del banco = libros', () => {
    const s = secciones(datos({ saldoExtracto: '1000', creditosNoAcreditados: [it_('200')], debitosNoDebitados: [it_('50')], lineasPendientes: [it_('300'), it_('-120.5')], saldoLibros: '970.5' }));
    const v = s.map((x) => Number(x.importe));
    expect(Math.round((v[0] + v[1] - v[2] - v[3] + v[4]) * 100) / 100).toBe(v[5]);
  });

  it('un débito no debitado guardado con signo negativo se muestra sin signo y resta igual (E164)', () => {
    const s = secciones(datos({ debitosNoDebitados: [it_('-50')] }));
    expect(s[2].importe).toBe(50);
    expect(s[2].items!.map((x) => x.importe)).toEqual(['50']);
  });

  it('una línea del banco en 0 no figura en ninguna sección (E142)', () => {
    const s = secciones(datos({ lineasPendientes: [it_('0'), it_('0.00'), it_('-0'), it_('10')] }));
    expect(s[3].items!.map((x) => x.importe)).toEqual(['10']);
    expect(s[4].items).toEqual([]);
  });
});
