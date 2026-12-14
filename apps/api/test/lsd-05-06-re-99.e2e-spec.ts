import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { REG04 } from '../src/sueldos/lsd-diseno';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

const CBU = '2850590940090418135201';
/** Posición de la remuneración bruta dentro del registro 04. */
const POS_BRUTA = (() => { let p = 0; for (const c of REG04) { if (c.nombre === 'Remuneración bruta') return p; p += c.largo; } throw new Error('campo'); })();
const bruta = (l: string) => Number(l.slice(POS_BRUTA, POS_BRUTA + 15)) / 100;

describe('LSD: registros 05 y 06 y rectificativa RE (E99)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-11', 1000000);
    const empresa = await prisma.empresa.findUniqueOrThrow({ where: { id: s.empresaId } });
    const crear = async (tipo: string, anio: number, mes: number) => {
      const r = await s.http.post('/api/sueldos/liquidaciones', { tipo, anio, mes, fechaPago: `${anio}-${String(mes).padStart(2, '0')}-28` });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      return r.body as { id: string };
    };
    const cerrar = async (id: string) => { const r = await s.http.post(`/api/sueldos/liquidaciones/${id}/cerrar`); if (r.status !== 201) throw new Error(JSON.stringify(r.body)); };
    const bin = (url: string) => s.http.get(url).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on('data', (c: Buffer) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
    const lineas = (b: Buffer) => b.toString('latin1').split('\r\n').filter((x) => x);
    const err = async (p: Promise<{ status: number; body: { message: unknown } }>) => { const r = await p; return [r.status, r.body.message]; };
    return { ...s, empresa, crear, cerrar, bin, lineas, err };
  };

  it('asignaciones eventuales (05) y observaciones (06) en el Libro', async () => {
    const x = await escenario();
    const e = await x.empleado({ cbu: CBU });
    const otro = await x.empleado({ cbu: CBU });
    const asignar = (d: Record<string, unknown>) => x.http.post(`/api/sueldos/empleados/${e.id}/eventuales`, { cuitUsuaria: '30712345671', categoria: 'OPER', puesto: 'A1', desde: '2026-11-01', hasta: null, ...d });
    const a = await asignar({ hasta: '2026-11-10' });
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ empleadoId: e.id, cuitUsuaria: '30712345671', categoria: 'OPER', puesto: 'A1', desde: '2026-11-01', hasta: '2026-11-10' });
    expect((await asignar({ cuitUsuaria: '30-50000000-3', puesto: 'B2', desde: '2026-11-11', hasta: '2026-12-31' })).status).toBe(201);
    expect(await x.err(asignar({ desde: '2026-11-05', hasta: '2026-11-06' }))).toEqual([400, 'El empleado ya tiene una asignación eventual en ese período']);
    expect(await x.err(asignar({ cuitUsuaria: '30712345670', desde: '2027-01-01' }))).toEqual([400, 'CUIT de la empresa usuaria inválido']);
    expect(await x.err(asignar({ desde: '2020-01-01', hasta: '2020-02-01' }))).toEqual([400, 'La asignación no puede empezar antes del ingreso del empleado']);
    expect(await x.err(asignar({ desde: '2027-02-01', hasta: '2027-01-01' }))).toEqual([400, 'La fecha hasta no puede ser anterior a la desde']);
    expect(await x.err(asignar({ categoria: 'OPERARIO', desde: '2027-01-01' }))).toEqual([400, 'La categoría tiene hasta 6 caracteres']);
    expect(await x.err(asignar({ categoria: 'OP€R', desde: '2027-01-01' }))).toEqual([400, 'La categoría o el puesto tienen caracteres que el Libro no admite']);
    const tmp = await asignar({ desde: '2028-01-01' });
    expect((await x.http.delete(`/api/sueldos/eventuales/${tmp.body.id}`)).status).toBe(200);
    expect((await x.http.get(`/api/sueldos/empleados/${e.id}/eventuales`)).body.map((y: { puesto: string }) => y.puesto)).toEqual(['A1', 'B2']);

    const l = await x.crear('MENSUAL', 2026, 11);
    const obs = (empleadoId: string, texto: string) => x.http.put(`/api/sueldos/liquidaciones/${l.id}/observaciones/${empleadoId}`, { texto });
    expect((await obs(e.id, 'Licencia por examen')).status).toBe(200);
    expect((await obs(otro.id, 'Se borra')).status).toBe(200);
    expect((await obs(otro.id, '  ')).status).toBe(200);
    expect(await x.err(obs(e.id, 'x'.repeat(81)))).toEqual([400, 'La observación tiene hasta 80 caracteres']);
    expect(await x.err(obs(e.id, 'Pago € extra'))).toEqual([400, 'La observación tiene caracteres que el Libro no admite']);
    const ajeno = await x.empleado({ cbu: CBU, fechaIngreso: '2027-01-01' });
    expect(await x.err(obs(ajeno.id, 'Hola'))).toEqual([400, 'El empleado no está en la liquidación']);
    // Sobrevive al recálculo del borrador
    expect((await x.http.post(`/api/sueldos/liquidaciones/${l.id}/recalcular`)).status).toBeLessThan(300);
    expect((await x.http.get(`/api/sueldos/liquidaciones/${l.id}/observaciones`)).body).toEqual([{ empleadoId: e.id, texto: 'Licencia por examen' }]);
    await x.cerrar(l.id);
    const ls = x.lineas((await x.bin(`/api/sueldos/liquidaciones/${l.id}/lsd`)).body as Buffer);
    const cuil = (await prisma.empleado.findUniqueOrThrow({ where: { id: e.id } })).cuil.replace(/\D/g, '');
    const propias = ls.filter((y) => y.slice(2, 13) === cuil);
    const tipos = propias.map((y) => y.slice(0, 2));
    expect(tipos.slice(-4)).toEqual(['04', '05', '05', '06']);
    const [r04, a05, b05, r06] = propias.slice(-4);
    expect([a05.length, r06.length]).toEqual([65, 93]);
    expect(a05.slice(13, 39)).toBe('OPER  A1  2026110120261110');
    expect(a05.slice(54)).toBe('30712345671');
    expect(b05.slice(13, 39)).toBe('OPER  B2  2026111100000000');
    expect(b05.slice(54)).toBe('30500000003');
    const ra = Number(a05.slice(39, 54)) / 100, rb = Number(b05.slice(39, 54)) / 100;
    expect(ra).toBeCloseTo(Math.round((bruta(r04) * 10) / 30 * 100) / 100, 2);
    expect((ra + rb).toFixed(2)).toBe(bruta(r04).toFixed(2));
    expect(r06.slice(13).trimEnd()).toBe('Licencia por examen');
    // El otro empleado: sin 05 ni 06
    const cuilOtro = (await prisma.empleado.findUniqueOrThrow({ where: { id: otro.id } })).cuil.replace(/\D/g, '');
    expect(ls.filter((y) => y.slice(2, 13) === cuilOtro && (y.startsWith('05') || y.startsWith('06')))).toEqual([]);
    // Observación cargada con la liquidación cerrada: la nueva descarga la incluye con el mismo número
    expect((await obs(otro.id, 'Cargada después del cierre')).status).toBe(200);
    const ls2 = x.lineas((await x.bin(`/api/sueldos/liquidaciones/${l.id}/lsd`)).body as Buffer);
    expect(ls2[0].slice(22, 27)).toBe(ls[0].slice(22, 27));
    expect(ls2.find((y) => y.startsWith(`06${cuilOtro}`))!.slice(13).trimEnd()).toBe('Cargada después del cierre');
    // Primera quincena: sin observaciones
    await prisma.empleado.update({ where: { id: e.id }, data: { pagoQuincenal: true } });
    const q = await x.crear('QUINCENA', 2026, 12);
    expect(await x.err(x.http.put(`/api/sueldos/liquidaciones/${q.id}/observaciones/${e.id}`, { texto: 'x' }))).toEqual([400, 'La primera quincena no va al Libro']);
  });

  it('final: el 05 termina con el egreso y la rectificativa toma la final', async () => {
    const x = await escenario();
    const e = await x.empleado({ cbu: CBU });
    expect((await x.http.post(`/api/sueldos/empleados/${e.id}/eventuales`, { cuitUsuaria: '30712345671', categoria: 'OPER', puesto: 'A1', desde: '2026-11-01', hasta: null })).status).toBe(201);
    const eg = await x.http.post('/api/sueldos/egresos', { empleadoId: e.id, causa: 'RENUNCIA', fechaEgreso: '2026-11-15', preavisoOtorgado: false, fechaPago: '2026-11-20' });
    expect(eg.status).toBe(201);
    const fid = eg.body.liquidacionId ?? eg.body.id;
    await x.cerrar(fid);
    const ls = x.lineas((await x.bin(`/api/sueldos/liquidaciones/${fid}/lsd`)).body as Buffer);
    const r05 = ls.find((y) => y.startsWith('05'))!;
    expect(r05.slice(13, 39)).toBe('OPER  A1  2026110120261115');
    const f04 = ls.find((y) => y.startsWith('04'))!;
    expect((Number(r05.slice(39, 54)) / 100).toFixed(2)).toBe(bruta(f04).toFixed(2));
    const r = await x.bin(`/api/sueldos/lsd/rectificativa?anio=2026&mes=11&empleados=${e.id}`);
    expect(r.status).toBe(200);
    const re04 = x.lineas(r.body as Buffer)[1];
    expect(re04).toBe(f04);
  });

  it('rectificativa RE: 01 y 04 de los empleados elegidos con las bases del mes', async () => {
    const x = await escenario();
    const e = await x.empleado({ cbu: CBU });
    await x.empleado({ cbu: CBU });
    const g = await x.empleado({ cbu: CBU, fechaIngreso: '2027-01-01' });
    const re = (q: string) => x.bin(`/api/sueldos/lsd/rectificativa?${q}`);
    const errRe = async (q: string) => { const r = await re(q); return [r.status, JSON.parse((r.body as Buffer).toString()).message]; };
    const m = await x.crear('MENSUAL', 2026, 12);
    expect(await errRe(`anio=2026&mes=12&empleados=${e.id}`)).toEqual([400, 'La liquidación mensual de 12/2026 no está cerrada']);
    await x.cerrar(m.id);
    const s = await x.crear('SAC', 2026, 12);
    await x.cerrar(s.id);
    expect(await errRe(`anio=2026&mes=10&empleados=${e.id}`)).toEqual([400, 'No hay liquidaciones cerradas de 10/2026']);
    expect(await errRe('anio=2026&mes=12&empleados=')).toEqual([400, 'Elija al menos un empleado']);
    expect(await errRe(`anio=2026&mes=12&empleados=${e.id},${g.id}`)).toEqual([400, `Sin liquidaciones cerradas de 12/2026: Pérez, Juan 3`]);
    const r = await re(`anio=2026&mes=12&empleados=${e.id}`);
    expect(r.status).toBe(200);
    const cuit = x.empresa.cuit.replace(/\D/g, '');
    expect(r.headers['content-disposition']).toContain(`LSD-RE-${cuit}-202612.txt`);
    const ls = x.lineas(r.body as Buffer);
    expect(ls.map((y) => y.slice(0, 2))).toEqual(['01', '04']);
    expect(ls[0]).toBe(`01${cuit}RE202612${' '.repeat(8)}000001`);
    const cuil = (await prisma.empleado.findUniqueOrThrow({ where: { id: e.id } })).cuil.replace(/\D/g, '');
    const de = async (id: string) => x.lineas((await x.bin(`/api/sueldos/liquidaciones/${id}/lsd`)).body as Buffer).find((y) => y.startsWith(`04${cuil}`))!;
    const [m04, s04] = [await de(m.id), await de(s.id)];
    expect(ls[1].length).toBe(370);
    expect(ls[1].slice(0, POS_BRUTA)).toBe(m04.slice(0, POS_BRUTA));
    expect(bruta(ls[1]).toFixed(2)).toBe((bruta(m04) + bruta(s04)).toFixed(2));
  });
});
