import { INestApplication } from '@nestjs/common';
import { crearEjercicio } from '../src/contabilidad/periodos/ejercicios';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { TABLA_PRUEBA } from './helpers-ganancias';
import { prepararSueldos } from './helpers-sueldos';

/** Entrega 105: regímenes especiales (Tierra del Fuego, petroleros, poder judicial, Antártida, actores, zona patagónica). */
describe('ganancias: regímenes especiales (105)', () => {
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

  const anual = async (x: Awaited<ReturnType<typeof escenario>>) => {
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/calcular')).status).toBe(201);
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar')).status).toBe(201);
    const r = await x.bin('/api/sueldos/ganancias/f1359/anual/2025');
    expect(r.status).toBe(200);
    return x.lineas(r.body as Buffer);
  };
  const imp = (l: string, d: number, h: number) => Number(l.slice(d - 1, h)) / 100;
  const concepto = (codigo: string, importe: number, rubro: string) =>
    ({ codigo, nombre: `Exento ${rubro}`, clase: 'NO_REMUNERATIVO', tipo: 'FIJO', parametros: { importe }, orden: Number(codigo), exentoGanancias: true, rubroExentoGanancias: rubro });

  it('rubros exentos, deducciones y marcas en el F.1359', async () => {
    const x = await escenario();
    for (const [c, i, r] of [['901', 10000, 'TIERRA_DEL_FUEGO'], ['902', 20000, 'PETROLEROS_POZO'], ['903', 30000, 'PODER_JUDICIAL']] as const) {
      const res = await x.http.post('/api/sueldos/conceptos', concepto(c, i, r));
      expect([res.status, res.body.rubroExentoGanancias]).toEqual([201, r]);
    }
    const datos = {
      cargas: [], otrosEmpleadores: [], ajustes: { retroactivos: [], sgr: [] }, beneficios: { jubilado: false, cautelar: true },
      deducciones: [{ tipo: 'ANTARTIDA', codigo: '', prestador: '', meses: [{ mes: 11, importe: '400000.00' }] }, { tipo: 'ACTORES', codigo: '', prestador: 'AAA', meses: [{ mes: 11, importe: '50000.00' }] }],
    };
    expect((await x.http.put(`/api/sueldos/ganancias/f572/${x.e.id}/2025`, { datos })).status).toBe(200);
    await x.cerrar((await x.crear('MENSUAL', 2025, 11)).id);
    const ls = await anual(x);
    const [r02, r04, r05] = ['02', '04', '05'].map((t) => ls.find((l) => l.startsWith(t))!);
    expect(r02.slice(32, 36)).toBe('1111');
    expect([imp(r04, 59, 73), imp(r04, 74, 88), imp(r04, 284, 298)]).toEqual([10000, 20000, 30000]);
    expect(imp(r04, 254, 268)).toBe(60000);
    expect([imp(r05, 434, 448), imp(r05, 449, 463)]).toEqual([400000, 50000]);
    const pdf = await x.bin('/api/sueldos/ganancias/anual/2025/certificados.pdf');
    expect(pdf.status).toBe(200);
  });

  it('zona patagónica en la mensual: hoja con el 22 % y aviso', async () => {
    const x = await escenario();
    const l1 = await x.crear('MENSUAL', 2025, 11);
    await x.cerrar(l1.id);
    const hoja = async (id: string) => (await prisma.reciboSueldo.findFirstOrThrow({ where: { liquidacionId: id, empleadoId: x.e.id } })).hojaGanancias as { personales: { gni: string; especial: string }; avisos: string[] };
    const h1 = await hoja(l1.id);
    expect((await x.http.post(`/api/sueldos/liquidaciones/${l1.id}/reabrir`)).status).toBe(201);
    const datos = { cargas: [], otrosEmpleadores: [], deducciones: [], ajustes: { retroactivos: [], sgr: [] }, beneficios: { jubilado: false, zonaPatagonica: true } };
    expect((await x.http.put(`/api/sueldos/ganancias/f572/${x.e.id}/2025`, { datos })).status).toBe(200);
    expect((await x.http.delete(`/api/sueldos/liquidaciones/${l1.id}`)).status).toBe(200);
    const l2 = await x.crear('MENSUAL', 2025, 11);
    await x.cerrar(l2.id);
    const h2 = await hoja(l2.id);
    expect(Number(h2.personales.gni)).toBeCloseTo(Number(h1.personales.gni) * 1.22, 1);
    expect(Number(h2.personales.especial)).toBeCloseTo(Number(h1.personales.especial) * 1.22, 1);
    expect(h2.avisos).toContain('Zona patagónica: ganancia no imponible, deducción especial y cargas de familia con el 22 % (art. 30)');
  });

  it('sin marcas: registro 02 en 0', async () => {
    const x = await escenario();
    await x.cerrar((await x.crear('MENSUAL', 2025, 11)).id);
    const r02 = (await anual(x)).find((l) => l.startsWith('02'))!;
    expect(r02.slice(32, 36)).toBe('0000');
  });

  it('zona patagónica: art. 30 con el 22 % en la anual y el F.1359; la casilla se guarda', async () => {
    const x = await escenario();
    await x.cerrar((await x.crear('MENSUAL', 2025, 11)).id);
    const base = (await anual(x)).find((l) => l.startsWith('06'))!;
    await x.http.post('/api/sueldos/ganancias/anual/2025/reabrir');
    const datos = { cargas: [], otrosEmpleadores: [], deducciones: [], ajustes: { retroactivos: [], sgr: [] }, beneficios: { jubilado: false, zonaPatagonica: true } };
    expect((await x.http.put(`/api/sueldos/ganancias/f572/${x.e.id}/2025`, { datos })).status).toBe(200);
    const r06 = (await anual(x)).find((l) => l.startsWith('06'))!;
    // GNI (14-28) y especial (97-111) con el 22 %
    expect(imp(r06, 14, 28)).toBeCloseTo(imp(base, 14, 28) * 1.22, 2);
    expect(imp(r06, 97, 111)).toBeCloseTo(imp(base, 97, 111) * 1.22, 2);
    const g = (await x.http.get(`/api/sueldos/ganancias/f572/${x.e.id}/2025`)).body;
    expect(g.datos.beneficios).toEqual({ jubilado: false, zonaPatagonica: true });
  });
});
