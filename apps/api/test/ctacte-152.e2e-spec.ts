import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, facturaPendiente, limpiarBase } from './helpers';
import { prepararPagos } from './helpers-pagos';

/** Entrega 152: cuenta corriente de proveedores con «desde». */
describe('cuenta corriente de proveedores con desde (E152)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('trae el saldo inicial y el pago en el período de una factura anterior', async () => {
    const p = await prepararPagos(app, prisma);
    const vieja = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000, fecha: '2026-10-20' });
    await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 500, fecha: '2026-11-05' });
    const op = await p.opAprobada([{ movimientoId: vieja.movimientoId, importe: 1210 }]);
    expect((await p.pagar(op, [{ tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: 1210, cuentaBancariaId: p.ars.id }])).status).toBe(200);
    const cc = (await p.http.get(`/api/compras/cuenta-corriente/${p.proveedorId}`).query({ desde: '2026-11-01' })).body as { saldoInicialPesos: string; movimientos: { comprobante: string; importePesos: string; acumuladoPesos: string }[] };
    expect(cc.saldoInicialPesos).toBe('1210.00');
    expect(cc.movimientos.map((m) => [m.comprobante.slice(0, 2), m.importePesos, m.acumuladoPesos])).toEqual([['FC', '605.00', '1815.00'], ['OP', '-1210.00', '605.00']]);
    // Sin desde, el saldo inicial es cero y el acumulado termina igual
    const todo = (await p.http.get(`/api/compras/cuenta-corriente/${p.proveedorId}`)).body as typeof cc;
    expect([todo.saldoInicialPesos, todo.movimientos.at(-1)!.acumuladoPesos]).toEqual(['0.00', '605.00']);
    // Con hasta antes del pago, el pago no figura y el inicial no cambia
    const nov = (await p.http.get(`/api/compras/cuenta-corriente/${p.proveedorId}`).query({ desde: '2026-11-01', hasta: '2026-11-10' })).body as typeof cc;
    expect([nov.saldoInicialPesos, nov.movimientos.map((m) => m.acumuladoPesos)]).toEqual(['1210.00', ['1815.00']]);
  });
});
