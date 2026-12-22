import { archivo, ErrorFormato, linea, lineaSeparada } from './escritor';
import type { Campo } from './campos';

const una = (c: Campo, v: unknown, registro?: number) => linea([c], { [c.nombre]: v as never }, registro);

describe('escritor de ancho fijo', () => {
  it('NUM: ceros a la izquierda; desborde lanza', () => {
    expect(una({ nombre: 'n', largo: 5, tipo: 'NUM' }, 42).texto).toBe('00042');
    try {
      una({ nombre: 'n', largo: 5, tipo: 'NUM' }, 123456);
      throw new Error('no lanzó');
    } catch (e) {
      expect(e).toBeInstanceOf(ErrorFormato);
      expect((e as ErrorFormato).campo).toBe('n');
    }
  });
  it('TXT: espacios, sin acentos y recorte con advertencia', () => {
    expect(una({ nombre: 't', largo: 6, tipo: 'TXT' }, 'Peña').texto).toBe('Pena  ');
    const r = una({ nombre: 'X', largo: 4, tipo: 'TXT' }, 'Sociedad', 3);
    expect(r.texto).toBe('Soci');
    expect(r.advertencias).toEqual(['El campo X (4) del registro 3 se recortó']);
  });
  it('IMPORTE con y sin separador; negativo lanza', () => {
    expect(una({ nombre: 'i', largo: 15, tipo: 'IMPORTE', separador: '' }, '1234.5').texto).toBe('000000000123450');
    expect(una({ nombre: 'i', largo: 16, tipo: 'IMPORTE', separador: ',' }, '50').texto).toBe('0000000000050,00');
    expect(una({ nombre: 'i', largo: 5, tipo: 'IMPORTE', separador: '.' }, '3.5').texto).toBe('03.50');
    expect(() => una({ nombre: 'i', largo: 15, tipo: 'IMPORTE', separador: '' }, '-1')).toThrow(ErrorFormato);
  });
  it('FECHA en los dos formatos, vacía', () => {
    expect(una({ nombre: 'f', largo: 8, tipo: 'FECHA', formato: 'AAAAMMDD' }, new Date('2026-11-05T00:00:00Z')).texto).toBe('20261105');
    expect(una({ nombre: 'f', largo: 10, tipo: 'FECHA', formato: 'DD/MM/AAAA' }, new Date('2026-11-05T00:00:00Z')).texto).toBe('05/11/2026');
    expect(una({ nombre: 'f', largo: 10, tipo: 'FECHA', formato: 'DD/MM/AAAA' }, null).texto).toBe(' '.repeat(10));
    expect(una({ nombre: 'f', largo: 8, tipo: 'FECHA', formato: 'AAAAMMDD' }, null).texto).toBe('00000000');
  });
  it('FIJO con acento descompuesto sale con la letra acentuada, no con «?» (E134)', () => {
    const r = linea([{ nombre: 'a', largo: 5, tipo: 'FIJO', valor: 'Pago\u0301' }, { nombre: 'b', largo: 1, tipo: 'FIJO', valor: 'X' }], {}).texto;
    expect(r).toBe('Pagó X');
    expect(archivo([r]).toString('latin1')).toBe('Pagó X\r\n');
  });

  it('FIJO y largo total exacto', () => {
    const r = linea([{ nombre: 'a', largo: 2, tipo: 'FIJO', valor: '06' }, { nombre: 'b', largo: 3, tipo: 'NUM' }], { b: 7 });
    expect(r.texto).toBe('06007');
  });
  it('archivo: latin1 con CRLF también al final', () => {
    const b = archivo(['ab', 'cd']);
    expect(b.toString('latin1')).toBe('ab\r\ncd\r\n');
    expect(archivo([]).length).toBe(0);
  });
});

describe('escritor separado (E65)', () => {
  it('une por separador, sin relleno, y reemplaza el separador en los textos', () => {
    const r = lineaSeparada(
      [{ nombre: 'a', tipo: 'TXT' }, { nombre: 'b', tipo: 'IMPORTE', separador: ',', decimales: 2 }, { nombre: 'c', tipo: 'FECHA', formato: 'DDMMAAAA' }, { nombre: 'd', tipo: 'NUM' }, { nombre: 'e', tipo: 'FIJO', valor: 'X' }],
      { a: 'Pérez; SA', b: '1234.5', c: '2026-12-05', d: '20-12345678-6' },
      ';',
    );
    expect(r.texto).toBe('Perez  SA;1234,50;05122026;20123456786;X');
    expect(r.advertencias).toEqual([]);
  });
  it('con largo, rellena y recorta como el ancho fijo', () => {
    const r = lineaSeparada([{ nombre: 'a', tipo: 'TXT', largo: 5 }, { nombre: 'n', tipo: 'NUM', largo: 4 }], { a: 'Pérez SA', n: 7 }, '|', 2);
    expect(r.texto).toBe('Perez|0007');
    expect(r.advertencias).toEqual(['El campo a (5) del registro 2 se recortó']);
  });
  it('ancho fijo admite la fecha DDMMAAAA', () => {
    expect(una({ nombre: 'f', largo: 8, tipo: 'FECHA', formato: 'DDMMAAAA' }, '2026-12-05').texto).toBe('05122026');
  });
});

describe('archivo: caracteres fuera de latin1 (E124)', () => {
  it('reemplaza comillas tipográficas, rayas y euro por un carácter latin1 equivalente, sin cambiar el largo', () => {
    const { archivo: arch } = jest.requireActual('./escritor') as typeof import('./escritor');
    expect(arch(['D’Angelo – 5€ “ok”…']).toString('latin1')).toBe('D\'Angelo - 5E "ok".\r\n');
    expect(arch(['Ñandú']).toString('latin1')).toBe('Ñandú\r\n');
  });
});

describe('archivo: letras sin equivalente y emoji (E127)', () => {
  it('Ł y ł pasan a L y l; un emoji (dos unidades UTF-16) pasa a «??» sin cambiar el largo', () => {
    const { archivo: arch } = jest.requireActual('./escritor') as typeof import('./escritor');
    expect(arch(['Łódź ł']).toString('latin1')).toBe('Lódz l\r\n');
    expect(arch(['a😀b']).toString('latin1')).toBe('a??b\r\n');
  });
});
