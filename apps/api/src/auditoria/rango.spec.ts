import { limiteDiaAR } from './rango';

describe('auditoría: desde y hasta en la hora argentina (E134)', () => {
  it('un día solo va de las 00:00 a las 23:59:59.999 de Argentina', () => {
    expect(limiteDiaAR('2026-12-22', 'inicio')?.toISOString()).toBe('2026-12-22T03:00:00.000Z');
    expect(limiteDiaAR('2026-12-22', 'fin')?.toISOString()).toBe('2026-12-23T02:59:59.999Z');
  });
  it('una hora sin zona se toma como argentina; con zona se respeta', () => {
    expect(limiteDiaAR('2026-12-22T23:59:59', 'fin')?.toISOString()).toBe('2026-12-23T02:59:59.000Z');
    expect(limiteDiaAR('2026-12-22T10:00:00Z', 'inicio')?.toISOString()).toBe('2026-12-22T10:00:00.000Z');
    // E135: con espacio en vez de «T» también es hora argentina
    expect(limiteDiaAR('2026-12-22 23:59:59', 'fin')?.toISOString()).toBe('2026-12-23T02:59:59.000Z');
    expect(() => limiteDiaAR('2026-02-30 10:00', 'fin')).toThrow('no es válida');
  });
  it('vacío no filtra y una fecha inválida es un 400', () => {
    expect(limiteDiaAR(undefined, 'inicio')).toBeUndefined();
    expect(limiteDiaAR('', 'fin')).toBeUndefined();
    expect(() => limiteDiaAR('ayer', 'inicio')).toThrow('La fecha «ayer» no es válida');
    // revisión E134: el motor corre el 30/02 al 02/03 en vez de rechazarlo
    expect(() => limiteDiaAR('2026-02-30', 'inicio')).toThrow('La fecha «2026-02-30» no es válida');
    expect(() => limiteDiaAR('2026-02-31T10:00', 'fin')).toThrow('no es válida');
    expect(limiteDiaAR('2028-02-29', 'inicio')?.toISOString()).toBe('2028-02-29T03:00:00.000Z');
  });
});
