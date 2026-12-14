import { INestApplication } from '@nestjs/common';
import { crearEjercicio } from '../src/contabilidad/periodos/ejercicios';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { TABLA_PRUEBA } from './helpers-ganancias';
import { prepararSueldos } from './helpers-sueldos';

/** Entrega 103: F.572 sección 5, deducción específica de jubilados (F.1359 02 beneficio y 06 campo 14). */
describe('ganancias: beneficio de jubilado (103)', () => {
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

  it('la específica reemplaza GNI y especial en la anual y va al F.1359', async () => {
    const x = await escenario();
    for (const sem of [1, 2]) expect((await x.http.put(`/api/sueldos/ganancias/tablas/2025/${sem}`, { ...TABLA_PRUEBA, deduccionEspecifica: 9000000 })).status).toBe(200);
    expect((await x.http.get('/api/sueldos/ganancias/tablas/2025/2')).body.deduccionEspecifica).toBe('9000000.00');
    const datos = { cargas: [], otrosEmpleadores: [], deducciones: [], beneficios: { jubilado: true } };
    expect((await x.http.put(`/api/sueldos/ganancias/f572/${x.e.id}/2025`, { datos })).status).toBe(200);
    await x.cerrar((await x.crear('MENSUAL', 2025, 11)).id);
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/calcular')).status).toBe(201);
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar')).status).toBe(201);
    const ls = x.lineas((await x.bin('/api/sueldos/ganancias/f1359/anual/2025')).body as Buffer);
    const r02 = ls.find((l) => l.startsWith('02'))!;
    const r06 = ls.find((l) => l.startsWith('06'))!;
    const imp = (l: string, d: number, h: number) => Number(l.slice(d - 1, h)) / 100;
    expect(r02.slice(31, 32)).toBe('2');
    expect([imp(r06, 14, 28), imp(r06, 97, 111), imp(r06, 127, 141)]).toEqual([0, 0, 9000000]);
    expect(imp(r06, 142, 156)).toBe(9000000);
    const pdf = await x.bin('/api/sueldos/ganancias/anual/2025/certificados.pdf');
    expect(pdf.status).toBe(200);
  });

  it('sin beneficio: beneficio 1 y específica 0', async () => {
    const x = await escenario();
    for (const sem of [1, 2]) await x.http.put(`/api/sueldos/ganancias/tablas/2025/${sem}`, { ...TABLA_PRUEBA, deduccionEspecifica: 9000000 });
    await x.cerrar((await x.crear('MENSUAL', 2025, 11)).id);
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/calcular')).status).toBe(201);
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar')).status).toBe(201);
    const ls = x.lineas((await x.bin('/api/sueldos/ganancias/f1359/anual/2025')).body as Buffer);
    expect(ls.find((l) => l.startsWith('02'))!.slice(31, 32)).toBe('1');
    expect(ls.find((l) => l.startsWith('06'))!.slice(126, 141)).toBe('000000000000000');
  });
});
