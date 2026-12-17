import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, sesion, sesionConPlan } from './helpers';
import { prepararVentas } from './helpers-ventas';

/** Entrega 118: monedas además de ARS y USD. */
describe('monedas (118)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('catálogo con código ARCA y habilitación por empresa', async () => {
    const { http } = await sesion(app, prisma, { permisos: ['moneda.editar'] });
    expect((await http.get('/api/monedas')).body.map((m: { codigo: string }) => m.codigo)).toEqual(['ARS', 'USD']);
    const todas = (await http.get('/api/monedas?todas=true')).body as { codigo: string; codigoArca: string; habilitada: boolean }[];
    expect(todas.find((m) => m.codigo === 'EUR')).toMatchObject({ codigoArca: '060', habilitada: false });
    expect(todas.find((m) => m.codigo === 'USD')).toMatchObject({ codigoArca: 'DOL', habilitada: true });
    const sin = await http.post('/api/cotizaciones', { monedaCodigo: 'EUR', fecha: '2026-11-01', valor: 1500 });
    expect([sin.status, sin.body.message]).toEqual([400, 'La moneda EUR no está habilitada']);
    expect((await http.put('/api/monedas/EUR', { habilitada: true })).status).toBe(200);
    expect((await http.get('/api/monedas')).body.map((m: { codigo: string }) => m.codigo)).toEqual(['ARS', 'EUR', 'USD']);
    expect((await http.post('/api/cotizaciones', { monedaCodigo: 'EUR', fecha: '2026-11-01', valor: 1500 })).status).toBe(201);
    expect((await http.get('/api/cotizaciones/vigente?moneda=EUR&fecha=2026-11-02')).body.valor).toBe('1500');
    const usd = await http.put('/api/monedas/USD', { habilitada: false });
    expect([usd.status, usd.body.message]).toEqual([400, 'ARS y USD están siempre habilitadas']);
    expect((await http.put('/api/monedas/XYZ', { habilitada: true })).status).toBe(404);
    // Otra empresa no la tiene habilitada
    const otra = await sesion(app, prisma, { permisos: ['moneda.editar'] });
    expect((await otra.http.get('/api/monedas')).body.map((m: { codigo: string }) => m.codigo)).toEqual(['ARS', 'USD']);
    // Deshabilitada: no se cargan cotizaciones nuevas, las viejas siguen
    expect((await http.put('/api/monedas/EUR', { habilitada: false })).status).toBe(200);
    expect((await http.post('/api/cotizaciones', { monedaCodigo: 'EUR', fecha: '2026-11-03', valor: 1510 })).status).toBe(400);
    expect((await http.get('/api/cotizaciones/vigente?moneda=EUR&fecha=2026-11-02')).body.valor).toBe('1500');
  });

  it('los documentos aceptan solo monedas habilitadas', async () => {
    const s = await sesionConPlan(app, prisma);
    const cuenta = s.cuenta;
    const caja = { nombre: 'Caja euros', monedaCodigo: 'EUR', cuentaContableId: await cuenta('1.1.01.001') };
    const no = await s.http.post('/api/tesoreria/cajas', caja);
    expect([no.status, no.body.message]).toEqual([400, 'La moneda EUR no está habilitada']);
    const lista = await s.http.post('/api/ventas/listas', { nombre: 'Euro', monedaCodigo: 'EUR' });
    expect([lista.status, lista.body.message]).toEqual([400, 'La moneda EUR no está habilitada']);
    await s.http.put('/api/monedas/EUR', { habilitada: true });
    expect((await s.http.post('/api/tesoreria/cajas', caja)).status).toBe(201);
    expect((await s.http.post('/api/ventas/listas', { nombre: 'Euro', monedaCodigo: 'EUR' })).status).toBe(201);
    expect((await s.http.post('/api/ventas/listas', { nombre: 'Raro', monedaCodigo: 'eu1' })).status).toBe(400);
  });

  it('comprobante de venta en moneda no habilitada', async () => {
    const v = await prepararVentas(app, prisma);
    const r = await v.http.post('/api/ventas/comprobantes', v.datos({ monedaCodigo: 'BRL', cotizacion: 250 }));
    expect([r.status, r.body.message]).toEqual([400, 'La moneda BRL no está habilitada']);
  });
});
