import { Prisma } from '@prisma/client';
import { Candidato, circuitoPara, nivelActual, puedeFirmar } from './motor';
import { Circuito, TramoConfig } from './tipos';

const D = (n: number) => new Prisma.Decimal(n);
const nivel = (nombre: string, rolIds: string[] = []) => ({ nombre, rolIds });
const PERMISO = 'oc.aprobar';
const cand = (usuarioId: string, rolId: string, o: Partial<Candidato> = {}): Candidato => ({ usuarioId, rolId, permisos: [PERMISO], superadmin: false, ...o });

describe('circuitoPara (E68)', () => {
  const tramos: TramoConfig[] = [
    { desde: '1000', niveles: [nivel('Jefe')] },
    { desde: '5000000', niveles: [nivel('Jefe'), nivel('Gerente')] },
    { desde: '20000000', niveles: [nivel('Jefe'), nivel('Gerente'), nivel('Director')] },
  ];

  it('debajo del primer tramo → null; igual al desde → null; lo supera → sus niveles', () => {
    expect(circuitoPara(tramos, D(500))).toBeNull();
    expect(circuitoPara(tramos, D(1000))).toBeNull();
    expect(circuitoPara(tramos, D(1000.01))).toEqual([nivel('Jefe')]);
  });

  it('tramo desde 0 toma 0; sin tramos → un nivel sin roles', () => {
    expect(circuitoPara([{ desde: '0', niveles: [nivel('A')] }], D(0))).toEqual([nivel('A')]);
    expect(circuitoPara([], D(123))).toEqual([nivel('Aprobación')]);
  });

  it('elige el tramo de mayor desde superado', () => {
    expect(circuitoPara(tramos, D(25000000))!.map((n) => n.nombre)).toEqual(['Jefe', 'Gerente', 'Director']);
    expect(circuitoPara(tramos, D(5000001))!.map((n) => n.nombre)).toEqual(['Jefe', 'Gerente']);
    expect(circuitoPara(tramos, D(20000000))!.map((n) => n.nombre)).toEqual(['Jefe', 'Gerente']);
  });

  it('nivelActual: primero sin firma; -1 si está completo', () => {
    expect(nivelActual([nivel('A'), nivel('B')])).toBe(0);
    expect(nivelActual([{ ...nivel('A'), firmadoPor: 'u' }, nivel('B')])).toBe(1);
    expect(nivelActual([{ ...nivel('A'), firmadoPor: 'u' }])).toBe(-1);
  });
});

describe('puedeFirmar (E68)', () => {
  const jefe = cand('jefe', 'rJefe');
  const gerente = cand('gerente', 'rGer');
  const otroJefe = cand('jefe2', 'rJefe');
  const circuito: Circuito = [nivel('Jefe', ['rJefe']), nivel('Gerente', ['rGer'])];
  const base = { circuito, creadoPor: 'creador', permiso: PERMISO };

  it('rol del nivel con permiso → sí; otro rol → "No le corresponde firmar este nivel"', () => {
    expect(puedeFirmar({ ...base, usuario: jefe, candidatos: [jefe, gerente] })).toEqual({ puede: true, autoaprobacion: false });
    expect(puedeFirmar({ ...base, usuario: gerente, candidatos: [jefe, gerente] })).toMatchObject({ puede: false, motivo: 'No le corresponde firmar este nivel' });
  });

  it('nivel sin roles → cualquiera con el permiso', () => {
    expect(puedeFirmar({ ...base, circuito: [nivel('A')], usuario: gerente, candidatos: [jefe, gerente] }).puede).toBe(true);
  });

  it('superadmin firma sin el rol', () => {
    const su = cand('su', 'rOtro', { superadmin: true, permisos: [] });
    expect(puedeFirmar({ ...base, usuario: su, candidatos: [jefe, su] }).puede).toBe(true);
  });

  it('el creador no firma si hay otro candidato', () => {
    const creadorJefe = cand('creador', 'rJefe');
    expect(puedeFirmar({ ...base, usuario: creadorJefe, candidatos: [creadorJefe, otroJefe] }))
      .toMatchObject({ puede: false, motivo: 'No puede aprobar una orden creada por usted' });
  });

  it('quien firmó otro nivel no firma si hay otro candidato', () => {
    const c: Circuito = [{ ...nivel('Uno'), firmadoPor: 'jefe' }, nivel('Dos')];
    expect(puedeFirmar({ ...base, circuito: c, usuario: jefe, candidatos: [jefe, gerente] }))
      .toMatchObject({ puede: false, motivo: 'Ya firmó otro nivel de esta orden' });
  });

  it('sin otro candidato (excluidos creador y firmantes) → el creador firma con autoaprobación', () => {
    const creadorJefe = cand('creador', 'rJefe');
    expect(puedeFirmar({ ...base, usuario: creadorJefe, candidatos: [creadorJefe, gerente] })).toEqual({ puede: true, autoaprobacion: true });
  });

  it('usuario + superadmin y dos niveles: el superadmin firma el 1 y el creador el 2 como autoaprobación', () => {
    const creador = cand('creador', 'rAdmin');
    const su = cand('su', 'rAdmin', { superadmin: true });
    const c: Circuito = [nivel('Uno'), nivel('Dos')];
    expect(puedeFirmar({ ...base, circuito: c, usuario: su, candidatos: [creador, su] })).toEqual({ puede: true, autoaprobacion: false });
    const c2: Circuito = [{ ...nivel('Uno'), firmadoPor: 'su' }, nivel('Dos')];
    expect(puedeFirmar({ ...base, circuito: c2, usuario: creador, candidatos: [creador, su] })).toEqual({ puede: true, autoaprobacion: true });
  });

  it('sin el permiso → no, aunque tenga el rol', () => {
    const sinPermiso = cand('x', 'rJefe', { permisos: [] });
    expect(puedeFirmar({ ...base, usuario: sinPermiso, candidatos: [sinPermiso, jefe] }).puede).toBe(false);
  });

  it('E68 fix: nivel cuyo rol no tiene a nadie → vale como sin roles: firma otro con permiso; si no hay otro, el creador con autoaprobación', () => {
    const creador = cand('creador', 'rCompras');
    const otro = cand('otro', 'rTesoreria');
    const c: Circuito = [nivel('Gerente', ['rNadie'])];
    expect(puedeFirmar({ ...base, circuito: c, usuario: otro, candidatos: [creador, otro] })).toEqual({ puede: true, autoaprobacion: false });
    expect(puedeFirmar({ ...base, circuito: c, usuario: creador, candidatos: [creador, otro] })).toMatchObject({ puede: false, motivo: 'No puede aprobar una orden creada por usted' });
    expect(puedeFirmar({ ...base, circuito: c, usuario: creador, candidatos: [creador] })).toEqual({ puede: true, autoaprobacion: true });
  });

  it('circuito completo → no hay nada que firmar', () => {
    const c: Circuito = [{ ...nivel('Uno'), firmadoPor: 'u' }];
    expect(puedeFirmar({ ...base, circuito: c, usuario: jefe, candidatos: [jefe] }).puede).toBe(false);
  });
});
