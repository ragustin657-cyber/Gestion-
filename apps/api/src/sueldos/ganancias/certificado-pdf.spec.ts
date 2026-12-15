import { filasGravadas } from './certificado-pdf';

describe('certificado: remuneraciones gravadas (E104)', () => {
  const r03 = { bruta: '1000.00', noHabituales: '0.00', sac1: '100.00', sac2: '0.00', otrosBruta: '0.00', total: '1650.00' };
  it('muestra los ajustes de períodos anteriores y de otros empleos, y las filas suman el total', () => {
    const f = filasGravadas({ ...r03, ajustes: '50.00', otrosAjustes: '500.00' });
    expect(f).toEqual([
      ['Remuneración bruta y no habituales', '1000.00'], ['SAC', '100.00'], ['Otros empleos - remuneración bruta', '0.00'],
      ['Ajustes de períodos anteriores (reintegro de SGR)', '50.00'], ['Otros empleos - ajustes (retroactivos)', '500.00'],
    ]);
    expect(f.reduce((s, [, v]) => s + Number(v), 0)).toBe(1650);
  });
  it('sin ajustes no agrega filas', () => {
    expect(filasGravadas({ ...r03, total: '1100.00' }).map(([n]) => n)).toEqual(['Remuneración bruta y no habituales', 'SAC', 'Otros empleos - remuneración bruta']);
  });
});
