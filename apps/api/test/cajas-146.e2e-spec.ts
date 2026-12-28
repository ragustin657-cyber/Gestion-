import { ConflictException, INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service';
import type { TxEmpresa } from '../src/prisma/tenant-prisma.service';
import { registrarMovimiento } from '../src/tesoreria/operaciones/tesoreria-comun';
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

  it('E164: la caja cambia de moneda mientras el cobro espera su bloqueo: el cobro toma la moneda nueva', async () => {
    const t = await prepararTesoreria(app, prisma);
    const nueva = await cajaNueva(t);
    let cobro!: Promise<{ status: number; body: { message?: string } }>;
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Caja" WHERE id = ${nueva.id}::uuid FOR UPDATE`;
      cobro = Promise.resolve(t.http.post('/api/tesoreria/ingresos', { fecha: '2026-11-05', cajaId: nueva.id, origen: 'CLIENTE', terceroId: t.clienteId, concepto: 'Cobro', efectivo: { importe: 100 } }));
      for (let i = 0; ; i++) {
        const [{ n }] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()`;
        if (n > 0) break;
        if (i > 200) throw new Error('El cobro nunca esperó el bloqueo de la caja');
        await new Promise((ok) => setTimeout(ok, 25));
      }
      await tx.caja.update({ where: { id: nueva.id }, data: { monedaCodigo: 'USD' } });
    }, { timeout: 15000 });
    expect((await cobro).status).toBe(201);
    const movs = await prisma.movimientoTesoreria.findMany({ where: { cajaId: nueva.id } });
    expect(movs.map((m) => [m.monedaCodigo, m.importe.toString()])).toEqual([['USD', '100']]);
  });

  it('E164: un movimiento cargado en otra moneda que la caja (releída con el bloqueo) da 409 y no se registra', async () => {
    const t = await prepararTesoreria(app, prisma);
    const nueva = await cajaNueva(t);
    const intento = prisma.$transaction((tx) => registrarMovimiento(tx as unknown as TxEmpresa, t.empresaId, {
      fecha: new Date('2026-11-05T00:00:00Z'), tipo: 'INGRESO', cajaId: nueva.id, monedaCodigo: 'USD', importe: new Prisma.Decimal(100), origenTipo: 'INGRESO', origenId: randomUUID(),
    }));
    await expect(intento).rejects.toThrow('La caja Caja nueva cambió de moneda: vuelva a cargar la operación');
    await expect(intento).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.movimientoTesoreria.count({ where: { cajaId: nueva.id } })).toBe(0);
  });
});
