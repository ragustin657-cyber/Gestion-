import { INestApplication } from '@nestjs/common';
import { crearEjercicio } from '../src/contabilidad/periodos/ejercicios';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { TABLA_PRUEBA } from './helpers-ganancias';
import { prepararSueldos } from './helpers-sueldos';

/** Entrega 104: F.572 sección 6, ajustes (retroactivos de otros empleadores y reintegro de SGR). */
describe('ganancias: ajustes del F.572 (104)', () => {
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

  it('retroactivos y reintegro de SGR en el cálculo y el F.1359', async () => {
    const x = await escenario();
    await x.cerrar((await x.crear('MENSUAL', 2025, 11)).id);
    const base = await anual(x);
    const r03b = base.find((l) => l.startsWith('03'))!;
    await x.http.post('/api/sueldos/ganancias/anual/2025/reabrir');
    const datos = {
      cargas: [], otrosEmpleadores: [], deducciones: [{ tipo: 'SGR', codigo: '', prestador: 'SGR SA', meses: [{ mes: 3, importe: '100000.00' }] }],
      ajustes: { retroactivos: [{ cuit: '30-70000000-1', nombre: 'Otra SA', mes: 5, gravado: '500000.00', exento: '20000.00', aportes: '85000.00' }], sgr: [{ mes: 6, importe: '150000.00' }] },
    };
    expect((await x.http.put(`/api/sueldos/ganancias/f572/${x.e.id}/2025`, { datos })).status).toBe(200);
    const ls = await anual(x);
    const [r03, r04, r05] = ['03', '04', '05'].map((t) => ls.find((l) => l.startsWith(t))!);
    // 03: campo 12 retroactivo gravado, campo 11 excedente del reintegro (150.000 − 100.000); total = suma
    expect([imp(r03, 149, 163), imp(r03, 134, 148)]).toEqual([500000, 50000]);
    expect(imp(r03, 164, 178)).toBeCloseTo(imp(r03b, 164, 178) + 550000, 2);
    // 04: campo 18 retroactivo exento, en el total exento
    expect(imp(r04, 239, 253)).toBe(20000);
    expect(imp(r04, 254, 268)).toBe(20000);
    // 05: otros empleos aportes (campo 4) y SGR neto (campo 22) en 0
    expect([imp(r05, 29, 43), imp(r05, 299, 313)]).toEqual([85000, 0]);
    const g = (await x.http.get(`/api/sueldos/ganancias/f572/${x.e.id}/2025`)).body;
    expect(g.datos.ajustes.retroactivos[0].gravado).toBe('500000.00');
  });

  it('la hoja de la mensual avisa el reintegro de SGR descontado y el excedente', async () => {
    const x = await escenario();
    const datos = { cargas: [], otrosEmpleadores: [], deducciones: [{ tipo: 'SGR', codigo: '', prestador: 'SGR SA', meses: [{ mes: 3, importe: '100000.00' }] }], ajustes: { retroactivos: [], sgr: [{ mes: 6, importe: '150000.00' }] } };
    expect((await x.http.put(`/api/sueldos/ganancias/f572/${x.e.id}/2025`, { datos })).status).toBe(200);
    const l = await x.crear('MENSUAL', 2025, 11);
    await x.cerrar(l.id);
    const h = (await prisma.reciboSueldo.findFirstOrThrow({ where: { liquidacionId: l.id, empleadoId: x.e.id } })).hojaGanancias as { avisos: string[] };
    expect(h.avisos).toContain('Reintegro de SGR: 150000.00 (100000.00 descontado de la deducción SGR, 50000.00 suma a la remuneración bruta)');
  });

  it('ajustes de meses posteriores al cálculo no cuentan en la mensual', async () => {
    const x = await escenario();
    const datos = { cargas: [], otrosEmpleadores: [], deducciones: [], ajustes: { retroactivos: [{ cuit: '', nombre: 'Otra', mes: 12, gravado: '90000000.00', exento: '0', aportes: '0' }], sgr: [] } };
    expect((await x.http.put(`/api/sueldos/ganancias/f572/${x.e.id}/2025`, { datos })).status).toBe(200);
    const l = await x.crear('MENSUAL', 2025, 11);
    await x.cerrar(l.id);
    const h = (await prisma.reciboSueldo.findFirstOrThrow({ where: { liquidacionId: l.id, empleadoId: x.e.id } })).hojaGanancias as { bruta: string };
    expect(Number(h.bruta)).toBeLessThan(90000000);
  });
});
