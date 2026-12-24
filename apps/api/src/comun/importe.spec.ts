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
  it('no quedan importes armados a mano como «$ ${…}» con importeAR o un alias (daban «$ -x» con negativos)', () => {
    // Revisión E137: lee los archivos con fs (antes grep con «|| true», que pasaba sin revisar si grep fallaba) y detecta alias
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const raiz = path.join(__dirname, '..');
    const archivos: string[] = [];
    const recorrer = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) recorrer(f); else if (f.endsWith('.ts') && !f.endsWith('.spec.ts')) archivos.push(f); } };
    recorrer(raiz);
    expect(archivos.length).toBeGreaterThan(100);
    const hits: string[] = [];
    for (const f of archivos) {
      const texto = fs.readFileSync(f, 'utf8');
      const alias = [...texto.matchAll(/const (\w+) = importeAR\b/g)].map((m) => m[1]);
      const nombres = ['importeAR', ...alias].join('|');
      const re = new RegExp(`(?<!-)\\$ \\$\\{(?:${nombres})\\(|['"\`]\\$ ['"\`] \\+ (?:${nombres})\\(`);
      texto.split('\n').forEach((l, n) => { if (re.test(l)) hits.push(`${path.relative(raiz, f)}:${n + 1}`); });
    }
    expect(hits).toEqual([]);
  });
});
