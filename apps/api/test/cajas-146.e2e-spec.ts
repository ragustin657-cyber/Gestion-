import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

describe('moneda y sucursal de una caja con traslados o movimientos en curso (E146)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const cajaNueva = async (t: Awaited<ReturnType<typeof prepararTesoreria>>) =>
    (await t.http.post('/api/tesoreria/cajas', { nombre: 'Caja nueva', monedaCodigo: 'ARS', cuentaContableId: await t.cuenta('1.1.01.001'), sucursalId: t.cen.id })).body as { id: string };

  it('una caja que espera un traslado enviado no cambia de moneda ni de sucursal; recibido, sí puede cambiar de nombre', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 1000 });
    const nueva = await cajaNueva(t);
    const tr = await t.http.post('/api/tesoreria/traslados', { fecha: '2026-11-11', cajaOrigenId: t.cajaCen.id, cajaDestinoId: nueva.id, efectivo: { importe: 400 } });
    expect(tr.status).toBe(201);
    const m = await t.http.patch(`/api/tesoreria/cajas/${nueva.id}`, { monedaCodigo: 'USD' });
    expect([m.status, m.body.message]).toEqual([400, 'La caja tiene traslados en tránsito: no se puede cambiar la moneda']);
    const s = await t.http.patch(`/api/tesoreria/cajas/${nueva.id}`, { sucursalId: t.ros.id });
    expect([s.status, s.body.message]).toEqual([400, 'La caja tiene traslados en tránsito: no se puede cambiar de sucursal']);
    expect((await t.http.patch(`/api/tesoreria/cajas/${nueva.id}`, { nombre: 'Caja de paso' })).status).toBe(200);
  });

  it('cambiar la moneda de una caja vacía mientras entra un cobro: no queda un movimiento en otra moneda', async () => {
    const t = await prepararTesoreria(app, prisma);
    for (let i = 0; i < 3; i++) {
      const nueva = await cajaNueva(t);
      const [m, ing] = await Promise.all([
        t.http.patch(`/api/tesoreria/cajas/${nueva.id}`, { monedaCodigo: 'USD' }),
        t.http.post('/api/tesoreria/ingresos', { fecha: '2026-11-05', cajaId: nueva.id, origen: 'CLIENTE', terceroId: t.clienteId, concepto: 'Cobro', efectivo: { importe: 100 } }),
      ]);
      const caja = await prisma.caja.findUniqueOrThrow({ where: { id: nueva.id } });
      const movs = await prisma.movimientoTesoreria.findMany({ where: { cajaId: nueva.id } });
      expect(movs.every((x) => x.monedaCodigo === caja.monedaCodigo)).toBe(true);
      expect([m.status < 300, ing.status < 300].filter(Boolean).length).toBeGreaterThanOrEqual(1);
    }
  });
});
