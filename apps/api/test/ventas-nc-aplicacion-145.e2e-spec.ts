import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararVentas } from './helpers-ventas';

describe('aplicación automática de una NC con una aplicación simultánea (E145)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('autorizar la NC mientras un cobro aplica la factura: no se revierte la autorización y los saldos no se pasan', async () => {
    const v = await prepararVentas(app, prisma);
    for (let i = 0; i < 6; i++) {
      const fc = await v.factura();
      const deb = await v.movDe(fc.id);
      const { mov } = await v.cobro(1000);
      const nc = await v.http.post('/api/ventas/comprobantes', v.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: fc.id, aplicarAAsociado: true, renglones: [{ descripcion: 'Bonificación', cantidad: 1, precioUnitario: 500, alicuota: 21 }] }));
      if (nc.status !== 201) throw new Error(JSON.stringify(nc.body));
      const [e, a] = await Promise.all([
        v.http.post(`/api/ventas/comprobantes/${nc.body.id}/emitir`, {}),
        v.http.post('/api/ventas/aplicaciones', { terceroId: v.clienteRI.id, fecha: '2026-11-05', items: [{ creditoMovId: mov.id, debitoMovId: deb.id, importe: 1000 }] }),
      ]);
      // La NC se autoriza, o la frena el tope porque el cobro ya bajó el saldo de la factura a 210; nunca otro error
      if (e.status !== 201) expect([e.status, e.body.message]).toEqual([400, 'La nota de crédito supera el saldo de la factura ' + `0001-${String(fc.numero).padStart(8, '0')}`]);
      else expect(e.body.estado).toBe('AUTORIZADO');
      if (a.status !== 201) expect([a.status, a.body.message]).toEqual([400, 'El importe supera el saldo disponible']);
      const saldo = Number((await prisma.movimientoCuentaCorriente.findUniqueOrThrow({ where: { id: deb.id } })).saldo);
      const aplicadoNc = e.status === 201 ? -605 - Number((await v.movDe(nc.body.id)).saldo) : 0;
      expect(saldo).toBeGreaterThanOrEqual(0);
      expect(saldo).toBeCloseTo(1210 - (a.status === 201 ? 1000 : 0) - aplicadoNc, 2);
    }
  });

  it('un cobro en curso sobre la factura baja su saldo antes de que la NC aplique: la NC aplica lo que queda y se autoriza', async () => {
    const v = await prepararVentas(app, prisma);
    const fc = await v.factura();
    const deb = await v.movDe(fc.id);
    const nc = await v.http.post('/api/ventas/comprobantes', v.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: fc.id, aplicarAAsociado: true, renglones: [{ descripcion: 'Bonificación', cantidad: 1, precioUnitario: 500, alicuota: 21 }] }));
    // Simula la transacción de un recibo: tiene el movimiento de la factura bloqueado y lo baja a 210 al confirmar
    let liberar!: () => void;
    const bloqueado = new Promise<void>((ok) => (liberar = ok));
    const recibo = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MovimientoCuentaCorriente" WHERE id = ${deb.id}::uuid FOR UPDATE`;
      liberar();
      // E163: en vez de una espera fija, espera a que la emisión quede bloqueada detrás de este recibo
      for (let i = 0; ; i++) {
        const [{ n }] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()`;
        if (n > 0) break;
        if (i > 200) throw new Error('La emisión nunca quedó bloqueada');
        await new Promise((ok) => setTimeout(ok, 25));
      }
      await tx.movimientoCuentaCorriente.update({ where: { id: deb.id }, data: { saldo: 210, saldoPesos: 210 } });
    }, { timeout: 10000 });
    await bloqueado;
    const emision = Promise.resolve(v.http.post(`/api/ventas/comprobantes/${nc.body.id}/emitir`, {}));
    await recibo;
    const e = await emision;
    expect([e.status, e.body.estado, e.body.message]).toEqual([201, 'AUTORIZADO', undefined]);
    expect(Number((await prisma.movimientoCuentaCorriente.findUniqueOrThrow({ where: { id: deb.id } })).saldo)).toBe(0);
    expect(Number((await v.movDe(nc.body.id)).saldo)).toBe(-395);
  });
});
