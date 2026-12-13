import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { escenarioInformes } from './helpers-informes';
import { prepararPresupuestos } from './helpers-presupuestos';

describe('presupuesto en moneda de hoy y por artículo o cliente (entrega 78)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await limpiarBase(prisma);
    await prisma.indiceInflacion.deleteMany();
  });
  afterAll(async () => app.close());

  const indices = (vs: [number, number, number][]) => prisma.indiceInflacion.createMany({ data: vs.map(([anio, mes, valor]) => ({ anio, mes, valor, actualizadoPor: 'test' })) });

  it('comparación en moneda de hoy con el último índice publicado; índice faltante da error', async () => {
    const e = await prepararPresupuestos(app, prisma);
    const p = await e.crear('Plan');
    await e.linea(p.id, '4.1.01', { '2026-10': 100000, '2026-11': 100000 });
    await e.asiento('2026-10-15', [['1.1.02.001', 100000, 0], ['4.1.01', 0, 100000]]);
    await indices([[2026, 10, 100], [2026, 11, 110]]);
    const q = `/api/presupuestos/${p.id}/comparacion?desde=2026-10&hasta=2026-11`;
    const nominal = (await e.http.get(q)).body;
    expect(nominal).toMatchObject({ moneda: 'NOMINAL', indiceBase: null });
    expect(nominal.totales.ingresos).toMatchObject({ presupuesto: '200000.00', real: '100000.00' });
    const hoy = await e.http.get(`${q}&moneda=hoy`);
    expect(hoy.status).toBe(200);
    expect(hoy.body).toMatchObject({ moneda: 'HOY', indiceBase: '2026-11' });
    expect(hoy.body.totales.ingresos).toMatchObject({ presupuesto: '210000.00', real: '110000.00' });
    expect(hoy.body.filas[0]).toMatchObject({ presupuesto: '210000.00', real: '110000.00' });
    expect(hoy.body.serie[0]).toMatchObject({ mes: '2026-10', presupuesto: '110000.00' });
    await prisma.indiceInflacion.deleteMany({ where: { mes: 10 } });
    const falta = await e.http.get(`${q}&moneda=hoy`);
    expect(falta.status).toBe(400);
    expect(falta.body.message).toBe('Faltan los índices de: 10/2026');
  });

  it('ventas por artículo y por cliente contra lo facturado (NC en negativo)', async () => {
    const e = await escenarioInformes(app, prisma);
    const ej = await prisma.ejercicio.findFirstOrThrow({ where: { empresaId: e.empresaId, numero: 1 } });
    const p = (await e.http.post('/api/presupuestos', { ejercicioId: ej.id, nombre: 'Ventas' })).body;
    const V = `/api/presupuestos/${p.id}/ventas`;
    expect((await e.http.put(V, { importes: { '2026-11': 1 } })).body.message).toBe('Indique un artículo o un cliente');
    expect((await e.http.put(V, { articuloId: e.a.id, terceroId: e.y.id, importes: {} })).body.message).toBe('Indique un artículo o un cliente');
    const art = await e.http.put(V, { articuloId: e.a.id, importes: { '2026-11': 1000 } });
    expect(art.status).toBe(200);
    expect((await e.http.put(V, { terceroId: e.y.id, total: 12000 })).status).toBe(200);
    const porArt = (await e.http.get(`${V}?por=articulo&desde=2026-11&hasta=2026-11`)).body;
    const fa = porArt.filas.find((f: { id: string }) => f.id === e.a.id);
    expect(fa).toMatchObject({ presupuesto: '1000.00', real: '760.00', desvio: '-240.00', desvioPct: '-24.00', sinPresupuesto: false });
    expect(porArt.filas.find((f: { id: string }) => f.id === e.s.id)).toMatchObject({ presupuesto: '0.00', real: '300.00', sinPresupuesto: true });
    expect(porArt.totales).toMatchObject({ presupuesto: '1000.00', real: '1060.00' });
    const porCli = (await e.http.get(`${V}?por=cliente&desde=2026-11&hasta=2026-11`)).body;
    expect(porCli.filas.find((f: { id: string }) => f.id === e.y.id)).toMatchObject({ nombre: 'Cliente Y SA', presupuesto: '1000.00', real: '500.00' });
    // La copia lleva las líneas de ventas; fuera de borrador no se editan
    const copia = (await e.http.post('/api/presupuestos', { ejercicioId: ej.id, nombre: 'Copia', copiarDeId: p.id })).body;
    expect((await e.http.get(`/api/presupuestos/${copia.id}/ventas?por=articulo&desde=2026-11&hasta=2026-11`)).body.totales.presupuesto).toBe('1000.00');
    await e.http.post(`/api/presupuestos/${p.id}/presentar`);
    expect((await e.http.put(V, { articuloId: e.a.id, importes: { '2026-11': 5 } })).body.message).toBe('Solo se modifican presupuestos en borrador');
    await prisma.presupuesto.update({ where: { id: p.id }, data: { estado: 'BORRADOR' } });
    expect((await e.http.delete(`${V}?articuloId=${e.a.id}`)).status).toBe(200);
    expect((await e.http.get(`${V}?por=articulo&desde=2026-11&hasta=2026-11`)).body.totales.presupuesto).toBe('0.00');
  });
});
