import { importeAR, menosAR, pesosAR } from './importe';

describe('importes en formato argentino (E136)', () => {
  it('pesosAR pone el signo antes del $', () => {
    expect([pesosAR(1234.5), pesosAR('-1234.5'), pesosAR('0'), pesosAR('-0.001')]).toEqual(['$ 1.234,50', '-$ 1.234,50', '$ 0,00', '$ 0,00']);
  });
  it('menosAR muestra una resta como -$ x', () => {
    expect([menosAR('100'), menosAR(0)]).toEqual(['-$ 100,00', '$ 0,00']);
  });
  it('importeAR sin símbolo', () => {
    expect(importeAR('1234567.891')).toBe('1.234.567,89');
  });
});

describe('pulido E137', () => {
  it('medio centavo negativo redondea como el positivo; null es 0; nunca «-0,00»', () => {
    expect([pesosAR(-1.235), pesosAR(1.235)]).toEqual(['-$ 1,24', '$ 1,24']);
    expect([importeAR(null as never), importeAR(undefined as never), importeAR(-0.001), importeAR('-0.004')]).toEqual(['0,00', '0,00', '0,00', '0,00']);
    expect(importeAR(-1.235)).toBe('-1,24');
  });
  it('no quedan importes armados a mano como «$ ${importeAR(…)}» (daban «$ -x» con negativos)', () => {
    const { execSync } = require('child_process') as typeof import('child_process');
    const hits = execSync("grep -rn --include=*.ts --exclude=*.spec.ts -e '\\$ \\${importeAR(' -e \"'\\$ ' + importeAR\" src || true", { cwd: `${__dirname}/../..` }).toString().trim();
    expect(hits).toBe('');
  });
});
