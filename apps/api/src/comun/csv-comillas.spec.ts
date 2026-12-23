import { filasCsv, numeroAR, puntoDecimalCsv } from './csv';
import { leerPrecios } from '../ventas/precios/importacion';
import { parsearCsvIndices } from '../indices-inflacion/csv';

describe('CSV separado por coma con importes entre comillas (E135)', () => {
  it('marca los campos entre comillas y los toma en formato argentino', () => {
    const [f] = filasCsv('A1,"1.234",1.5,"2,5"');
    expect(f.comillas).toEqual([false, true, false, true]);
    expect([1, 2, 3].map((j) => numeroAR(f[j], puntoDecimalCsv(f, j)))).toEqual(['1234', '1.5', '2.5']);
  });
  it('con punto y coma nada cambia: el punto sigue siendo de miles', () => {
    const [f] = filasCsv('A1;1.234;"1.234"');
    expect([1, 2].map((j) => numeroAR(f[j], puntoDecimalCsv(f, j)))).toEqual(['1234', '1234']);
  });
  it('lista de precios e índices leen "1.234" como mil doscientos treinta y cuatro', async () => {
    expect((await leerPrecios(Buffer.from('P1,"1.234"\nP2,"1.234,50"\nP3,7.5'), 'p.csv')).map((x) => x.precio)).toEqual(['1234', '1234.50', '7.5']);
    expect(parsearCsvIndices('2026-01,"7.864,13"\n2026-02,"8.000"').map((x) => x.valor)).toEqual(['7864.13', '8000']);
  });

  it('revisión E135: "1,234" entre comillas es ambiguo (miles en inglés o decimales argentinos) y no se acepta', async () => {
    const [f] = filasCsv('A1,"1,234","1234,5","1,5","1.234,567","12,345"');
    expect([1, 2, 3, 4, 5].map((j) => numeroAR(f[j], puntoDecimalCsv(f, j)))).toEqual([null, '1234.5', '1.5', '1234.567', null]);
    await expect(leerPrecios(Buffer.from('P1,"1,234"'), 'p.csv')).rejects.toThrow();
  });
});

describe('separador con «;» dentro de comillas (E136)', () => {
  it('un ; entre comillas no cambia el separador', () => {
    const [f] = filasCsv('"Pérez; Juan",1.5');
    expect([[...f], f.sep]).toEqual([['Pérez; Juan', '1.5'], ',']);
  });
  it('un ; fuera de comillas sigue mandando', () => {
    const [f] = filasCsv('"a,b";2,5');
    expect([[...f], f.sep]).toEqual([['a,b', '2,5'], ';']);
  });
});
