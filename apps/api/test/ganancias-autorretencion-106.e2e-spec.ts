import { INestApplication } from '@nestjs/common';
import { crearEjercicio } from '../src/contabilidad/periodos/ejercicios';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { TABLA_PRUEBA } from './helpers-ganancias';
import { prepararSueldos } from './helpers-sueldos';

/** Entrega 106: impuesto autorretenido por el trabajador (RG ARCA 5683/25). */
describe('ganancias: autorretención (106)', () => {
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
    const f572 = (autorretenciones: { mes: number; importe: string }[]) =>
      s.http.put(`/api/sueldos/ganancias/f572/${e.id}/2025`, { datos: { cargas: [], otrosEmpleadores: [], deducciones: [], autorretenciones } });
    const hoja = async (id: string) => (await prisma.reciboSueldo.findFirstOrThrow({ where: { liquidacionId: id, empleadoId: e.id } })).hojaGanancias as { autorretenido?: string; calculado: string; importe: string; impuesto: string; retenidoAnterior: string };
    return { ...s, e, crear, cerrar, bin, lineas, f572, hoja };
  };
  const imp = (l: string, d: number, h: number) => Number(l.slice(d - 1, h)) / 100;

  it('la mensual no retiene lo autorretenido y el F.1359 lo informa en el 08 campo 8', async () => {
    const x = await escenario();
    expect((await x.f572([{ mes: 5, importe: '300000.00' }, { mes: 12, importe: '999.00' }])).status).toBe(200);
    const l = await x.crear('MENSUAL', 2025, 11);
    await x.cerrar(l.id);
    const h = await x.hoja(l.id);
    expect(h.autorretenido).toBe('300000.00');
    expect(Number(h.calculado)).toBeCloseTo(Number(h.impuesto) - Number(h.retenidoAnterior) - 300000, 2);
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/calcular')).status).toBe(201);
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar')).status).toBe(201);
    const r = await x.bin('/api/sueldos/ganancias/f1359/anual/2025');
    expect(r.status).toBe(200);
    const r08 = x.lineas(r.body as Buffer).find((y) => y.startsWith('08'))!;
    // Diciembre también cuenta en la anual: 300.000 + 999
    expect(imp(r08, 76, 90)).toBe(300999);
    expect(imp(r08, 91, 105)).toBeCloseTo(imp(r08, 61, 75) - 300999, 2);
    expect((await x.bin('/api/sueldos/ganancias/anual/2025/certificados.pdf')).status).toBe(200);
  });

  it('revisión: autorretenido mayor que el impuesto no hace devolver al empleador lo que no retuvo (anual y su ajuste)', async () => {
    const x = await escenario();
    expect((await x.f572([{ mes: 12, importe: '90000000.00' }])).status).toBe(200);
    await x.cerrar((await x.crear('MENSUAL', 2025, 11)).id);
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/calcular')).status).toBe(201);
    const v = (await x.http.get('/api/sueldos/ganancias/anual/2025')).body;
    const fila = v.empleados[0] as { impuesto: string; retenido: string; pagosACuenta: string; autorretenido: string; saldo: string };
    const sinAuto = Number(fila.impuesto) - Number(fila.retenido) - Number(fila.pagosACuenta);
    expect(fila.autorretenido).toBe('90000000.00');
    expect(Number(fila.saldo)).toBeCloseTo(Math.min(sinAuto, 0), 2);
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar')).status).toBe(201);
    // El F.1359 informa el saldo real (negativo, a favor del trabajador)
    const r08 = x.lineas((await x.bin('/api/sueldos/ganancias/f1359/anual/2025')).body as Buffer).find((y) => y.startsWith('08'))!;
    expect(r08.slice(90, 105)).toMatch(/^-/);
  });

  it('un F.572 sin autorretenciones sigue andando', async () => {
    const x = await escenario();
    expect((await x.http.put(`/api/sueldos/ganancias/f572/${x.e.id}/2025`, { datos: { cargas: [], otrosEmpleadores: [], deducciones: [] } })).status).toBe(200);
    const l = await x.crear('MENSUAL', 2025, 11);
    await x.cerrar(l.id);
    expect((await x.hoja(l.id)).autorretenido ?? '0.00').toBe('0.00');
    const g = (await x.http.get(`/api/sueldos/ganancias/f572/${x.e.id}/2025`)).body;
    expect(g.datos.autorretenciones).toEqual([]);
  });
});
