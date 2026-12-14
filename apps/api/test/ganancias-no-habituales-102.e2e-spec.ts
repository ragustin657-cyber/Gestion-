import { INestApplication } from '@nestjs/common';
import { crearEjercicio } from '../src/contabilidad/periodos/ejercicios';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { TABLA_PRUEBA } from './helpers-ganancias';
import { prepararSueldos } from './helpers-sueldos';

/** Entrega 102: retribuciones no habituales (prorrateo RG 4003 y F.1359 03 campo 4). */
describe('ganancias: no habituales (102)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterEach(() => jest.setSystemTime(new Date('2026-11-06T15:00:00Z')));
  afterAll(async () => app.close());

  const escenario = async () => {
    const s = await prepararSueldos(app, prisma);
    await prisma.empresa.update({ where: { id: s.empresaId }, data: { agenteRetencionGanancias: true } });
    await prisma.$transaction((tx) => crearEjercicio(tx, s.empresaId, new Date('2025-01-01T00:00:00Z'), 0));
    await s.escala('Vendedor B', '2025-06', 30000000);
    for (const sem of [1, 2]) for (const anio of [2025, 2026]) await s.http.put(`/api/sueldos/ganancias/tablas/${anio}/${sem}`, TABLA_PRUEBA);
    const e = await s.empleado();
    const crear = async (tipo: string, anio: number, mes: number) => {
      const r = await s.http.post('/api/sueldos/liquidaciones', { tipo, anio, mes, fechaPago: `${anio}-${String(mes).padStart(2, '0')}-28` });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      return r.body as { id: string };
    };
    const cerrar = async (id: string) => { const r = await s.http.post(`/api/sueldos/liquidaciones/${id}/cerrar`); if (r.status !== 201) throw new Error(JSON.stringify(r.body)); };
    const bin = (url: string) => s.http.get(url).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on('data', (b: Buffer) => p.push(b)); res.on('end', () => cb(null, Buffer.concat(p))); });
    const lineas = (b: Buffer) => b.toString('latin1').split('\r\n').filter((x) => x);
    const err = async (url: string) => { const r = await bin(url); return [r.status, JSON.parse((r.body as Buffer).toString()).message]; };
    return { ...s, e, crear, cerrar, bin, lineas, err };
  };

  const hoja = async (liqId: string, empleadoId: string) => (await prisma.reciboSueldo.findFirstOrThrow({ where: { liquidacionId: liqId, empleadoId } })).hojaGanancias as { bruta: string; avisos: string[] };

  it('prorrateo en la mensual, entera en la anual y campo 4 del F.1359', async () => {
    const x = await escenario();
    const c = await x.http.post('/api/sueldos/conceptos', { codigo: '901', nombre: 'Bono anual', clase: 'REMUNERATIVO', tipo: 'FIJO', parametros: { importe: 12000000 }, orden: 150, noHabitualGanancias: true });
    expect([c.status, c.body.noHabitualGanancias]).toEqual([201, true]);
    const jul = await x.crear('MENSUAL', 2025, 7);
    await x.cerrar(jul.id);
    const h = await hoja(jul.id, x.e.id);
    const r = await prisma.reciboSueldo.findFirstOrThrow({ where: { liquidacionId: jul.id, empleadoId: x.e.id } });
    const remun = Number(r.totalRemunerativo) + Number(r.totalNoRemunerativo);
    // Julio: 1/6 del bono imputado; el resto (10.000.000) diferido
    expect(Number(h.bruta)).toBeCloseTo(remun - 10000000, 2);
    expect(h.avisos.some((a) => a.includes('no habituales') && a.includes('10000000.00'))).toBe(true);
    // El concepto ya no se usa: se desactiva para la anual
    await x.http.put(`/api/sueldos/conceptos/${c.body.id}`, { ...c.body, activo: false });
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/calcular')).status).toBe(201);
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar')).status).toBe(201);
    const ls = x.lineas((await x.bin('/api/sueldos/ganancias/f1359/anual/2025')).body as Buffer);
    const r03 = ls.find((l) => l.startsWith('03'))!;
    const imp = (d: number, hh: number) => Number(r03.slice(d - 1, hh)) / 100;
    expect(imp(29, 43)).toBe(12000000);
    expect(imp(14, 28) + imp(29, 43) + imp(44, 58) + imp(59, 73) + imp(74, 88)).toBeCloseTo(imp(164, 178), 2);
    expect(imp(14, 28)).toBeCloseTo(remun - 12000000, 2);
    const pdf = await x.bin('/api/sueldos/ganancias/anual/2025/certificados.pdf');
    expect(pdf.status).toBe(200);
  });

  it('revisión: el diferido se arrastra (agosto imputa 2/6) y la final imputa el resto', async () => {
    const x = await escenario();
    const c = await x.http.post('/api/sueldos/conceptos', { codigo: '901', nombre: 'Bono anual', clase: 'REMUNERATIVO', tipo: 'FIJO', parametros: { importe: 12000000 }, orden: 150, noHabitualGanancias: true });
    const jul = await x.crear('MENSUAL', 2025, 7);
    await x.cerrar(jul.id);
    await x.http.put(`/api/sueldos/conceptos/${c.body.id}`, { ...c.body, activo: false });
    const rem = async (id: string) => { const r = await prisma.reciboSueldo.findFirstOrThrow({ where: { liquidacionId: id, empleadoId: x.e.id } }); return Number(r.totalRemunerativo) + Number(r.totalNoRemunerativo); };
    const ago = await x.crear('MENSUAL', 2025, 8);
    await x.cerrar(ago.id);
    const h = await hoja(ago.id, x.e.id);
    // Acumulado a agosto: julio + agosto, con el bono imputado 2/6 (diferido 8.000.000)
    expect(Number(h.bruta)).toBeCloseTo((await rem(jul.id)) + (await rem(ago.id)) - 8000000, 2);
    expect(h.avisos.some((a) => a.includes('8000000.00'))).toBe(true);
    const f = await x.http.post('/api/sueldos/egresos', { empleadoId: x.e.id, causa: 'RENUNCIA', fechaEgreso: '2025-09-10', preavisoOtorgado: true, fechaPago: '2025-09-15' });
    expect(f.status).toBe(201);
    await x.cerrar(f.body.id);
    const hf = await hoja(f.body.id, x.e.id);
    expect(hf.avisos.some((a) => a.includes('no habituales'))).toBe(false);
  });

  it('un descuento no puede ser no habitual', async () => {
    const x = await escenario();
    const c = await x.http.post('/api/sueldos/conceptos', { codigo: '902', nombre: 'Desc', clase: 'DESCUENTO', tipo: 'FIJO', parametros: { importe: 1 }, orden: 600, noHabitualGanancias: true });
    expect([c.status, c.body.noHabitualGanancias]).toEqual([201, false]);
  });
});
