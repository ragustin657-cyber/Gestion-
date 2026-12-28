import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { leerF572 } from './f572-xml';

const PLANTILLA = readFileSync(join(__dirname, '../../../test/fixtures/f572-ejemplo.xml'), 'utf8');
const xml = (cambios: [string, string][] = []) =>
  cambios.reduce((s, [a, b]) => s.replace(a, b), PLANTILLA.replace('{CUIL}', '20172543597').replace('{CUIT}', '30712345671').replace('{NRO}', '1').replace('{EXTRA}', ''));

describe('leerF572: «hasta» del período (E156)', () => {
  it('«hasta» 0 o no numérico descarta el período con aviso', () => {
    for (const h of ['0', 'x']) {
      const f = leerF572(xml([['<periodo mesDesde="1" mesHasta="12"', `<periodo mesDesde="3" mesHasta="${h}"`]]));
      expect(f.datos.deducciones[0].meses).toEqual([]);
      expect(f.avisos).toEqual(['Deducción con código 1 (PREPAGA SA): un período sin mes válido se descarta']);
    }
  });

  it('sin «hasta» es un solo mes, sin aviso', () => {
    const f = leerF572(xml([['<periodo mesDesde="1" mesHasta="12"', '<periodo mesDesde="3"']]));
    expect(f.datos.deducciones[0].meses.map((m) => m.mes)).toEqual([3]);
    expect(f.avisos).toEqual([]);
  });
});

describe('leerF572: números estrictos (E157)', () => {
  it('un «hasta» «12abc» o «3.5» descarta el período con aviso', () => {
    for (const h of ['12abc', '3.5']) {
      const f = leerF572(xml([['<periodo mesDesde="1" mesHasta="12"', `<periodo mesDesde="3" mesHasta="${h}"`]]));
      expect(f.datos.deducciones[0].meses).toEqual([]);
      expect(f.avisos).toEqual(['Deducción con código 1 (PREPAGA SA): un período sin mes válido se descarta']);
    }
  });

  it('un número de presentación negativo se toma como sin número y avisa', () => {
    const f = leerF572(xml([['<nroPresentacion>1</nroPresentacion>', '<nroPresentacion>-3</nroPresentacion>']]));
    expect(f.nroPresentacion).toBe(0);
    expect(f.avisos).toEqual(['Número de presentación -3 inválido: se toma como sin número']);
  });

  it('revisión E157: enteros con decimales en cero («50.00», «3.0») se aceptan', () => {
    const f = leerF572(xml([['<porcentajeDeduccion>100</porcentajeDeduccion>', '<porcentajeDeduccion>50.00</porcentajeDeduccion>'], ['<periodo mesDesde="1" mesHasta="12"', '<periodo mesDesde="3" mesHasta="4.0"']]));
    expect(f.datos.cargas[0].porcentaje).toBe(50);
    expect(f.datos.deducciones[0].meses.map((m) => m.mes)).toEqual([3, 4]);
    expect(f.avisos).toEqual([]);
  });
});

