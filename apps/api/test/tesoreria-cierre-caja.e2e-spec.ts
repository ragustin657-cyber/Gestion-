import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, facturaPendiente, limpiarBase } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

describe('cierre de caja (entrega 70)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const cerrar = (t: Awaited<ReturnType<typeof prepararTesoreria>>, fecha: string, contado: number, extra: object = {}) =>
    t.http.post('/api/tesoreria/arqueos', { fecha, cajaId: t.cajaCen.id, contado, cierra: true, ...extra });

  it('el cierre bloquea movimientos y anulaciones de la caja hasta su fecha', async () => {
    const t = await prepararTesoreria(app, prisma);
    const ing = await t.ingresar({ efectivo: 5000 });
    const c = await cerrar(t, '2026-11-12', 5000);
    expect(c.status).toBe(201);
    expect(c.body.cierra).toBe(true);
    const cuenta = await t.cuenta('4.2.01');
    const movimiento = (fecha: string, cajaId = t.cajaCen.id) =>
      t.http.post('/api/tesoreria/movimientos-caja', { fecha, cajaId, tipo: 'INGRESO', cuentaContableId: cuenta, concepto: 'Fondo', importe: 100 });
    const bloqueado = await movimiento('2026-11-12');
    expect(bloqueado.status).toBe(400);
    expect(bloqueado.body.message).toBe('La caja está cerrada hasta 12/11/2026');
    expect((await movimiento('2026-11-13')).status).toBe(201);
    expect((await movimiento('2026-11-12', t.cajaRos.id)).status).toBe(201);
    const anular = await t.http.post(`/api/tesoreria/ingresos/${ing.id}/anular`, { motivo: 'Error' });
    expect(anular.status).toBe(400);
    expect(anular.body.message).toBe('La caja está cerrada hasta 12/11/2026');
    expect((await prisma.ingresoValores.findUniqueOrThrow({ where: { id: ing.id } })).estado).not.toBe('ANULADO');
  });

  it('las denominaciones deben sumar el contado', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 5000 });
    const denominaciones = [{ valor: 1000, cantidad: 4 }, { valor: 500, cantidad: 2 }];
    const mal = await cerrar(t, '2026-11-12', 4900, { denominaciones, motivo: 'x' });
    expect(mal.status).toBe(400);
    expect(mal.body.message).toBe('El contado no coincide con el detalle de billetes y monedas');
    const bien = await cerrar(t, '2026-11-12', 5000, { denominaciones });
    expect(bien.status).toBe(201);
    expect(bien.body.denominaciones).toEqual(denominaciones);
  });

  it('no se cierra en una fecha ya cerrada; solo se reabre el último cierre', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 5000 });
    const a = await cerrar(t, '2026-11-12', 5000);
    const otra = await cerrar(t, '2026-11-12', 5000);
    expect(otra.status).toBe(400);
    expect(otra.body.message).toBe('La caja ya está cerrada hasta 12/11/2026');
    const b = await cerrar(t, '2026-11-14', 5000);
    expect(b.status).toBe(201);
    const viejo = await t.http.post(`/api/tesoreria/arqueos/${a.body.id}/reabrir`, { motivo: 'Corrección' });
    expect(viejo.status).toBe(400);
    expect(viejo.body.message).toBe('Solo se puede reabrir el último cierre de la caja');
    expect((await t.http.post(`/api/tesoreria/arqueos/${b.body.id}/reabrir`, {})).status).toBe(400);
    const ok = await t.http.post(`/api/tesoreria/arqueos/${b.body.id}/reabrir`, { motivo: 'Faltó un gasto' });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ cierra: false, motivoReapertura: 'Faltó un gasto' });
    expect(ok.body.reabiertoEn).toBeTruthy();
    const mov = await t.http.post('/api/tesoreria/movimientos-caja', {
      fecha: '2026-11-13', cajaId: t.cajaCen.id, tipo: 'EGRESO', cuentaContableId: await t.cuenta('5.2.02'), concepto: 'Gasto', importe: 100,
    });
    expect(mov.status).toBe(201);
    const listado = (await t.http.get(`/api/tesoreria/arqueos?cajaId=${t.cajaCen.id}`)).body.items;
    expect(listado.map((x: { cierra: boolean }) => x.cierra)).toEqual([false, true]);
  });

  it('el saldo del sistema es el de la fecha del arqueo', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 5000 });
    const r = await t.http.post('/api/tesoreria/ingresos', {
      fecha: '2026-11-20', cajaId: t.cajaCen.id, origen: 'CLIENTE', terceroId: t.clienteId, concepto: 'Cobranza', efectivo: { importe: 1000 }, cheques: [], transferencias: [],
    });
    expect(r.status).toBe(201);
    const a = await t.http.post('/api/tesoreria/arqueos', { fecha: '2026-11-15', cajaId: t.cajaCen.id, contado: 5000 });
    expect(a.status).toBe(201);
    expect(a.body.saldoSistema).toBe('5000');
    expect(a.body.diferencia).toBe('0');
  });

  it('detalle del período entre cierres', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 5000 });
    await cerrar(t, '2026-11-12', 5000);
    const cuenta = await t.cuenta('5.2.02');
    await t.http.post('/api/tesoreria/movimientos-caja', { fecha: '2026-11-13', cajaId: t.cajaCen.id, tipo: 'EGRESO', cuentaContableId: cuenta, concepto: 'Gasto', importe: 300 });
    await t.http.post('/api/tesoreria/movimientos-caja', { fecha: '2026-11-14', cajaId: t.cajaCen.id, tipo: 'INGRESO', cuentaContableId: await t.cuenta('4.2.01'), concepto: 'Fondo', importe: 1000 });
    const b = await cerrar(t, '2026-11-16', 5600, { motivo: 'Sobrante' });
    expect(b.status).toBe(201);
    const d = await t.http.get(`/api/tesoreria/arqueos/${b.body.id}`);
    expect(d.status).toBe(200);
    expect(d.body).toMatchObject({
      numero: b.body.numero, cierra: true, desde: '2026-11-13', hasta: '2026-11-16', saldoInicial: '5000', ingresos: '1000', egresos: '300',
      saldoSistema: '5700', contado: '5600', diferencia: '-100', caja: { id: t.cajaCen.id, nombre: 'Caja central', monedaCodigo: 'ARS' },
    });
    expect(d.body.movimientos.map((m: { descripcion: string; importe: string }) => [m.descripcion, m.importe])).toEqual([['Gasto', '-300'], ['Fondo', '1000']]);
    expect((await t.http.get('/api/tesoreria/arqueos/00000000-0000-0000-0000-000000000000')).status).toBe(404);
  });

  it('revisión E70: pagar una OP en efectivo con fecha en el período cerrado se rechaza', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 5000 });
    expect((await cerrar(t, '2026-11-12', 5000)).status).toBe(201);
    const fc = await facturaPendiente(t.http, prisma, { proveedorId: t.proveedorId, neto: 1000 });
    const b = await t.http.post('/api/pagos/ordenes', { terceroId: t.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: fc.movimientoId, importe: 1210 }] });
    const op = (await t.http.post(`/api/pagos/ordenes/${b.body.id}/confirmar`, { version: b.body.version })).body;
    const medios = [{ tipo: 'EFECTIVO', monedaCodigo: 'ARS', importe: 1210, cajaId: t.cajaCen.id }];
    const r = await t.http.post(`/api/pagos/ordenes/${op.id}/pagar`, { version: op.version, fechaPago: '2026-11-11', medios });
    expect(r.status).toBe(400);
    expect(r.body.message).toBe('La caja está cerrada hasta 12/11/2026');
    expect(await t.saldoCaja(t.cajaCen.id)).toBe(5000);
    expect((await t.http.post(`/api/pagos/ordenes/${op.id}/pagar`, { version: op.version, fechaPago: '2026-11-13', medios })).status).toBe(200);
  });
});
