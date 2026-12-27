import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { leerF572 } from './f572-xml';

const PLANTILLA = readFileSync(join(__dirname, '../../../test/fixtures/f572-ejemplo.xml'), 'utf8');
const xml = (cambios: [string, string][] = []) =>
  cambios.reduce((s, [a, b]) => s.replace(a, b), PLANTILLA.replace('{CUIL}', '20172543597').replace('{CUIT}', '30712345671').replace('{NRO}', '1').replace('{EXTRA}', ''));

describe('leerF572: avisos sin nombre o CUIT (E155)', () => {
  it('una carga sin apellido ni nombre se nombra «sin nombre»', () => {
    const f = leerF572(xml([['<parentesco>1</parentesco>', '<parentesco>7</parentesco>'], ['<apellido>GOMEZ</apellido>', '<apellido></apellido>'], ['<nombre>ANA</nombre>', '<nombre></nombre>']]));
    expect(f.avisos).toEqual(['Carga de familia sin nombre con parentesco 7 sin equivalente: se guarda y no se deduce']);
  });

  it('otro empleador sin CUIT se nombra «sin CUIT»', () => {
    const f = leerF572(xml([['<cuit>30700123452</cuit>', '<cuit></cuit>'], ['<ingAp mes="3">', '<ingAp mes="13">']]));
    expect(f.avisos).toEqual(['Otro empleador sin CUIT: un período sin mes válido se descarta']);
  });
});
