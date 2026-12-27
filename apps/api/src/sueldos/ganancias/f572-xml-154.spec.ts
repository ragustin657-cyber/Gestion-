import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { leerF572 } from './f572-xml';

const PLANTILLA = readFileSync(join(__dirname, '../../../test/fixtures/f572-ejemplo.xml'), 'utf8');
const xml = (cambios: [string, string][] = []) =>
  cambios.reduce((s, [a, b]) => s.replace(a, b), PLANTILLA.replace('{CUIL}', '20172543597').replace('{CUIT}', '30712345671').replace('{NRO}', '1').replace('{EXTRA}', ''));

describe('leerF572: avisos de datos que no se pueden usar (E154)', () => {
  it('el ejemplo no da avisos', () => {
    expect(leerF572(xml()).avisos).toEqual([]);
  });

  it('parentesco desconocido: se guarda como OTRO y avisa', () => {
    const f = leerF572(xml([['<parentesco>1</parentesco>', '<parentesco>7</parentesco>']]));
    expect(f.datos.cargas[0].parentesco).toBe('OTRO');
    expect(f.avisos).toEqual(['Carga de familia GOMEZ ANA con parentesco 7 sin equivalente: se guarda y no se deduce']);
  });

  it('meses de una carga fuera de 1 a 12: se toma el año completo y avisa', () => {
    const f = leerF572(xml([['<mesDesde>1</mesDesde><mesHasta>12</mesHasta>', '<mesDesde>0</mesDesde><mesHasta>13</mesHasta>']]));
    expect([f.datos.cargas[0].mesDesde, f.datos.cargas[0].mesHasta]).toEqual([1, 12]);
    expect(f.avisos).toEqual([
      'Carga de familia GOMEZ ANA con mes desde inválido: se toma enero',
      'Carga de familia GOMEZ ANA con mes hasta inválido: se toma diciembre',
    ]);
  });

  it('un solo mes inválido se corrige sin tocar el otro', () => {
    const f = leerF572(xml([['<mesDesde>1</mesDesde><mesHasta>12</mesHasta>', '<mesDesde>0</mesDesde><mesHasta>6</mesHasta>']]));
    expect([f.datos.cargas[0].mesDesde, f.datos.cargas[0].mesHasta]).toEqual([1, 6]);
    expect(f.avisos).toEqual(['Carga de familia GOMEZ ANA con mes desde inválido: se toma enero']);
  });

  it('meses invertidos se conservan y avisan que no se deduce', () => {
    const f = leerF572(xml([['<mesDesde>1</mesDesde><mesHasta>12</mesHasta>', '<mesDesde>8</mesDesde><mesHasta>3</mesHasta>']]));
    expect([f.datos.cargas[0].mesDesde, f.datos.cargas[0].mesHasta]).toEqual([8, 3]);
    expect(f.avisos).toEqual(['Carga de familia GOMEZ ANA con mes desde posterior al mes hasta: no se deduce']);
  });

  it('una carga sin meses toma el año completo sin aviso', () => {
    const f = leerF572(xml([['<mesDesde>1</mesDesde><mesHasta>12</mesHasta>', '']]));
    expect([f.datos.cargas[0].mesDesde, f.datos.cargas[0].mesHasta, f.avisos]).toEqual([1, 12, []]);
  });

  it('períodos sin mes válido en deducciones y otros empleadores: se descartan con aviso', () => {
    const f = leerF572(xml([
      ['<periodo mesDesde="1" mesHasta="12"', '<periodo mesDesde="" mesHasta=""'],
      ['<ingAp mes="3">', '<ingAp mes="0">'],
    ]));
    expect(f.datos.deducciones[0].meses).toEqual([]);
    expect(f.datos.otrosEmpleadores[0].meses).toEqual([]);
    expect(f.avisos).toEqual([
      'Otro empleador 30700123452: un período sin mes válido se descarta',
      'Deducción con código 1 (PREPAGA SA): un período sin mes válido se descarta',
    ]);
  });

  it('un período con meses en parte fuera de rango avisa y conserva los válidos', () => {
    const f = leerF572(xml([['<periodo mesDesde="1" mesHasta="12"', '<periodo mesDesde="11" mesHasta="14"']]));
    expect(f.datos.deducciones[0].meses.map((m) => m.mes)).toEqual([11, 12]);
    expect(f.avisos).toEqual(['Deducción con código 1 (PREPAGA SA): se descartan los meses fuera de 1 a 12']);
  });
});
