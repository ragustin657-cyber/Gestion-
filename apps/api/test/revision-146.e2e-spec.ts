import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, facturaPendiente, limpiarBase } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

/** Revisión E146: orden de bloqueo de las órdenes de pago y moneda de la caja en traslados e ingresos de cheques. */
describe('revisión E146', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  /** Transacción que retiene filas en el orden indicado (simula un pago en curso) y suelta al terminar. */
  const retener = (pasos: ((tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0]) => Promise<unknown>)[]) => {
    let listo!: () => void;
    const tomado = new Promise<void>((ok) => (listo = ok));
    const fin = prisma.$transaction(async (tx) => {
      await pasos[0](tx);
      listo();
      for (const p of pasos.slice(1)) {
        await new Promise((ok) => setTimeout(ok, 700));
        await p(tx);
      }
    }, { timeout: 15000 });
    return { tomado, fin };
  };
  const forUpdate = (tabla: string, id: string) => (tx: { $queryRawUnsafe: PrismaService['$queryRawUnsafe'] }) =>
    tx.$queryRawUnsafe(`SELECT id FROM "${tabla}" WHERE id = $1::uuid FOR UPDATE`, id);

  it('crear una orden mientras un pago tiene tomado al proveedor y va por la factura: sin bloqueo mutuo', async () => {
    const t = await prepararTesoreria(app, prisma);
    const fc = await facturaPendiente(t.http, prisma, { proveedorId: t.proveedorId, neto: 15000 });
    const pago = retener([forUpdate('Tercero', t.proveedorId), forUpdate('MovimientoCuentaCorriente', fc.movimientoId)]);
    await pago.tomado;
    const op = t.http.post('/api/pagos/ordenes', { terceroId: t.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: fc.movimientoId, importe: 100 }] });
    const [r] = await Promise.all([op, pago.fin]);
    expect(r.status).toBe(201);
  });

  it('modificar un borrador mientras un pago tiene tomada la orden y va por el proveedor: sin bloqueo mutuo', async () => {
    const t = await prepararTesoreria(app, prisma);
    const fc = await facturaPendiente(t.http, prisma, { proveedorId: t.proveedorId, neto: 15000 });
    const b = await t.http.post('/api/pagos/ordenes', { terceroId: t.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: fc.movimientoId, importe: 100 }] });
    const pago = retener([forUpdate('OrdenPago', b.body.id), forUpdate('Tercero', t.proveedorId)]);
    await pago.tomado;
    const mod = t.http.patch(`/api/pagos/ordenes/${b.body.id}`, { terceroId: t.proveedorId, fecha: '2026-11-10', version: b.body.version, imputaciones: [{ movimientoId: fc.movimientoId, importe: 200 }] });
    const [r] = await Promise.all([mod, pago.fin]);
    expect(r.status).toBe(200);
  });

  it('enviar un traslado a una caja que cambia de moneda mientras tanto: moneda distinta', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 1000 });
    const nueva = (await t.http.post('/api/tesoreria/cajas', { nombre: 'Caja nueva', monedaCodigo: 'ARS', cuentaContableId: await t.cuenta('1.1.01.001'), sucursalId: t.cen.id })).body as { id: string };
    const cambio = retener([async (tx) => { await forUpdate('Caja', nueva.id)(tx); await tx.caja.update({ where: { id: nueva.id }, data: { monedaCodigo: 'USD' } }); }, async () => undefined]);
    await cambio.tomado;
    const env = t.http.post('/api/tesoreria/traslados', { fecha: '2026-11-11', cajaOrigenId: t.cajaCen.id, cajaDestinoId: nueva.id, efectivo: { importe: 400 } });
    const [r] = await Promise.all([env, cambio.fin]);
    expect(r.status).toBe(400);
    expect(await prisma.traslado.count({ where: { cajaDestinoId: nueva.id } })).toBe(0);
  });

  it('ingreso de solo cheques en una caja que cambia de moneda mientras tanto: el cheque queda en la moneda de la caja', async () => {
    const t = await prepararTesoreria(app, prisma);
    const nueva = (await t.http.post('/api/tesoreria/cajas', { nombre: 'Caja nueva', monedaCodigo: 'ARS', cuentaContableId: await t.cuenta('1.1.01.001'), sucursalId: t.cen.id })).body as { id: string };
    const cambio = retener([async (tx) => { await forUpdate('Caja', nueva.id)(tx); await tx.caja.update({ where: { id: nueva.id }, data: { monedaCodigo: 'USD' } }); }, async () => undefined]);
    await cambio.tomado;
    const ing = t.http.post('/api/tesoreria/ingresos', {
      fecha: '2026-11-10', cajaId: nueva.id, origen: 'CLIENTE', terceroId: t.clienteId, concepto: 'Cobranza', transferencias: [],
      cheques: [{ tipo: 'FISICO', banco: 'Galicia', numero: '777001', libradorNombre: 'Librador SA', libradorCuit: '30500010912', fechaEmision: '2026-11-01', fechaPago: '2030-12-01', importe: 500 }],
    });
    await Promise.all([ing, cambio.fin]);
    for (const c of await prisma.chequeTercero.findMany({ where: { cajaId: nueva.id } })) expect(c.monedaCodigo).toBe('USD');
  });
});
