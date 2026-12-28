import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, facturaPendiente, limpiarBase } from './helpers';
import { prepararPagos } from './helpers-pagos';

/** Entrega 159: prueba que faltaba de la entrega 153 («hasta» con un pago posterior). */
describe('cuenta corriente del proveedor: «hasta» con un pago posterior (E159)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('la factura del período figura impaga y el pago posterior a «hasta» no entra; con un «hasta» que lo incluye, sí', async () => {
    const p = await prepararPagos(app, prisma);
    const fc = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000, fecha: '2026-11-10' });
    const op = await p.opAprobada([{ movimientoId: fc.movimientoId, importe: 1210 }]);
    expect((await p.pagar(op, [{ tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: 1210, cuentaBancariaId: p.ars.id }])).status).toBe(200);
    await prisma.aplicacionCuentaCorriente.updateMany({ where: { movimientoId: fc.movimientoId }, data: { fecha: new Date('2026-12-10T00:00:00Z') } });
    type Mov = { comprobante: string; acumuladoPesos: string };
    const nov = (await p.http.get(`/api/compras/cuenta-corriente/${p.proveedorId}`).query({ desde: '2026-11-01', hasta: '2026-11-30' })).body as { movimientos: Mov[] };
    expect(nov.movimientos.map((m) => m.comprobante.startsWith('OP '))).toEqual([false]);
    expect(Number(nov.movimientos[0].acumuladoPesos)).toBe(1210);
    const dic = (await p.http.get(`/api/compras/cuenta-corriente/${p.proveedorId}`).query({ desde: '2026-11-01', hasta: '2026-12-31' })).body as { movimientos: Mov[] };
    expect(dic.movimientos.map((m) => m.comprobante.startsWith('OP '))).toEqual([false, true]);
    expect(Number(dic.movimientos[1].acumuladoPesos)).toBe(0);
  });
});
