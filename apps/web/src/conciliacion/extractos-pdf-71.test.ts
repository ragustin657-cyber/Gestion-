import { ACEPTA_EXTRACTO } from './ConciliacionesPage';
import { CAMPOS_FORMATO } from './FormatosExtracto';

describe('extractos en PDF (web, E71)', () => {
  it('E71: el formato ofrece PDF y la importación acepta .pdf', () => {
    expect(CAMPOS_FORMATO.find((c) => c.nombre === 'tipoArchivo')?.opciones?.map((o) => o.value)).toEqual(['CSV', 'XLSX', 'PDF']);
    expect(ACEPTA_EXTRACTO.split(',')).toContain('.pdf');
  });
});
