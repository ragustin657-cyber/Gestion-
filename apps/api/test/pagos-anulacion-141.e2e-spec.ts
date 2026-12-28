import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, facturaPendiente, limpiarBase } from './helpers';
import { prepararConciliacion } from './helpers-conciliacion';

describe('anulación de órdenes de pago y cheques endosados (E141)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  /** Factura de 60.500 al proveedor y una OP aprobada por el total. */
  async function preparar() {
    const t = await prepararConciliacion(app, prisma);
    const fc = await facturaPendiente(t.http, prisma, { proveedorId: t.proveedorId, neto: 50000 });
    const nuevaOp = async () => {
      const b = await t.http.post('/api/pagos/ordenes', { terceroId: t.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: fc.movimientoId, importe: 60500 }] });
      if (b.status !== 201) throw new Error(JSON.stringify(b.body));
      const op = (await t.http.post(`/api/pagos/ordenes/${b.body.id}/confirmar`, { version: b.body.version })).body;
      if (op.estado !== 'APROBADA') throw new Error(JSON.stringify(op));
      return op as { id: string; version: number };
    };
    const pagar = async (op: { id: string; version: number }, fechaPago: string, medios: object[]) => {
      const r = await t.http.post(`/api/pagos/ordenes/${op.id}/pagar`, { version: op.version, fechaPago, medios });
      if (r.status !== 200) throw new Error(JSON.stringify(r.body));
      return r.body as { id: string; version: number };
    };
    const anular = (op: { id: string; version: number }) => t.http.post(`/api/pagos/ordenes/${op.id}/anular`, { version: op.version, motivo: 'Error' });
    const transferencia = (importe: number) => ({ tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe, cuentaBancariaId: t.ars.id });
    return { t, nuevaOp, pagar, anular, transferencia };
  }

  /** OP pagada por transferencia el 15/11 y vinculada en la conciliación de noviembre. */
  async function conciliada() {
    const p = await preparar();
    const pagada = await p.pagar(await p.nuevaOp(), '2026-11-15', [p.transferencia(60500)]);
    await p.t.importar(p.t.csv(['15/11/2026;TRANSFERENCIA;;-60.500,00']));
    const c = (await p.t.http.post('/api/conciliacion/conciliaciones', { cuentaBancariaId: p.t.ars.id, desde: '2026-11-01', hasta: '2026-11-30', saldoFinal: -60500 })).body;
    const url = `/api/conciliacion/conciliaciones/${c.id}`;
    const v = await p.t.http.post(`${url}/vinculos/lote`, { vinculos: (await p.t.http.post(`${url}/sugerencias`, {})).body });
    if (v.status >= 300) throw new Error(JSON.stringify(v.body));
    const mov = await prisma.movimientoTesoreria.findFirstOrThrow({ where: { origenTipo: 'OP', origenId: pagada.id } });
    expect(mov.vinculoId).not.toBeNull();
    return { ...p, pagada, url, c, movId: mov.id };
  }

  it('anular una OP con su transferencia conciliada en una conciliación abierta la desvincula', async () => {
    const { t, pagada, anular, movId } = await conciliada();
    const r = await anular(pagada);
    expect([r.status, r.body.estado]).toEqual([200, 'ANULADA']);
    expect(await prisma.movimientoTesoreria.findUniqueOrThrow({ where: { id: movId } })).toMatchObject({ anulado: true, vinculoId: null });
    expect((await prisma.lineaExtracto.findFirstOrThrow({ where: { cuentaBancariaId: t.ars.id } })).estado).toBe('PENDIENTE');
  });

  it('no se anula una OP con su transferencia conciliada en un período cerrado', async () => {
    const { t, pagada, anular, url, c, movId } = await conciliada();
    const cerrar = await t.http.post(`${url}/cerrar`, { version: (await prisma.conciliacion.findUniqueOrThrow({ where: { id: c.id } })).version });
    expect(cerrar.status).toBe(200);
    const r = await anular(pagada);
    expect([r.status, r.body.message]).toEqual([400, 'El movimiento está conciliado en la conciliación del período 01/11/2026–30/11/2026: reábrala para anularlo']);
    // E161: el rechazo no toca la OP (ni su versión)
    expect(await prisma.ordenPago.findUniqueOrThrow({ where: { id: pagada.id } })).toMatchObject({ estado: 'PAGADA', version: pagada.version });
    expect(await prisma.movimientoTesoreria.findUniqueOrThrow({ where: { id: movId } })).toMatchObject({ anulado: false });
    expect((await prisma.movimientoTesoreria.findUniqueOrThrow({ where: { id: movId } })).vinculoId).not.toBeNull();
    expect((await prisma.lineaExtracto.findFirstOrThrow({ where: { cuentaBancariaId: t.ars.id } })).estado).not.toBe('PENDIENTE');
  });

  it('endosar un cheque, anular la OP y volver a endosarlo: el rechazo toma el último endoso', async () => {
    const { t, nuevaOp, pagar, anular, transferencia } = await preparar();
    const chequeId = (await t.ingresar({ cheques: [t.cheque(50000)] })).cheques[0].id;
    const primera = await pagar(await nuevaOp(), '2026-11-15', [{ tipo: 'CHEQUE_TERCERO', chequeId }, transferencia(10500)]);
    expect((await anular(primera)).status).toBe(200);
    const segunda = await pagar(await nuevaOp(), '2026-11-18', [{ tipo: 'CHEQUE_TERCERO', chequeId }, transferencia(10500)]);
    const antes = await t.http.post(`/api/tesoreria/cheques/${chequeId}/rechazar`, { fecha: '2026-11-16', motivo: 'x' });
    expect([antes.status, antes.body.message]).toEqual([400, 'La fecha de rechazo no puede ser anterior al endoso del cheque']);
    // E161: el mismo día del último endoso se acepta
    const r = await t.http.post(`/api/tesoreria/cheques/${chequeId}/rechazar`, { fecha: '2026-11-18', motivo: 'Informado por el proveedor' });
    expect([r.status, r.body.estado]).toEqual([200, 'RECHAZADO']);
    const movs = await prisma.movimientoCuentaCorriente.findMany({ where: { origenTipo: { in: ['CHEQUE_RECHAZADO', 'CHEQUE_RECHAZADO_CLIENTE'] }, origenId: chequeId } });
    expect(movs.map((m) => [m.terceroId, m.importe.toString()]).sort()).toEqual([[t.clienteId, '50000'], [t.proveedorId, '50000']].sort());
    expect(await prisma.ordenPago.findUniqueOrThrow({ where: { id: segunda.id } })).toMatchObject({ estado: 'PAGADA' });
  });

  it('el endoso de una OP anulada no cuenta aunque sea posterior al vigente (revisión E141)', async () => {
    const { t, nuevaOp, pagar, anular, transferencia } = await preparar();
    const chequeId = (await t.ingresar({ cheques: [t.cheque(50000)] })).cheques[0].id;
    const primera = await pagar(await nuevaOp(), '2026-11-15', [{ tipo: 'CHEQUE_TERCERO', chequeId }, transferencia(10500)]);
    expect((await anular(primera)).status).toBe(200);
    await pagar(await nuevaOp(), '2026-11-12', [{ tipo: 'CHEQUE_TERCERO', chequeId }, transferencia(10500)]);
    const r = await t.http.post(`/api/tesoreria/cheques/${chequeId}/rechazar`, { fecha: '2026-11-13', motivo: 'Informado por el proveedor' });
    expect([r.status, r.body.estado]).toEqual([200, 'RECHAZADO']);
  });
});
