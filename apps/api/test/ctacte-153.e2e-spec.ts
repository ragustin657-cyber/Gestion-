import { INestApplication } from '@nestjs/common';
import { ConsultasContablesService } from '../src/contabilidad/consultas/consultas.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, facturaPendiente, limpiarBase, sesion } from './helpers';
import { prepararPagos } from './helpers-pagos';

/** Entrega 153: menores de la revisión de la entrega 152. */
describe('cuenta corriente y libros: menores de E152 (E153)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('un pago con fecha del período sobre una factura posterior a «hasta» no entra; desde > hasta da 400', async () => {
    const p = await prepararPagos(app, prisma);
    const fc = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000, fecha: '2026-12-05' });
    const op = await p.opAprobada([{ movimientoId: fc.movimientoId, importe: 1210 }]);
    expect((await p.pagar(op, [{ tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: 1210, cuentaBancariaId: p.ars.id }])).status).toBe(200);
    // Pago retroactivo: la aplicación queda fechada antes que la factura
    await prisma.aplicacionCuentaCorriente.updateMany({ where: { movimientoId: fc.movimientoId }, data: { fecha: new Date('2026-11-30T00:00:00Z') } });
    const cc = (await p.http.get(`/api/compras/cuenta-corriente/${p.proveedorId}`).query({ desde: '2026-11-01', hasta: '2026-11-30' })).body as { movimientos: unknown[] };
    expect(cc.movimientos).toEqual([]);
    const inv = await p.http.get(`/api/compras/cuenta-corriente/${p.proveedorId}`).query({ desde: '2026-12-01', hasta: '2026-11-30' });
    expect([inv.status, inv.body.message]).toEqual([400, 'La fecha desde no puede ser posterior a la fecha hasta']);
  });

  it('el Diario con un formato inválido avisa el formato aunque falten las fechas', async () => {
    const { http } = await sesion(app, prisma, { superadmin: true });
    const r = await http.get('/api/contabilidad/diario?formato=csv');
    expect([r.status, r.body.message]).toEqual([400, 'Formato inválido: use xlsx o pdf']);
    // Revisión E153: el rechazo llega antes de leer el Diario completo
    const espia = jest.spyOn(app.get(ConsultasContablesService), 'diario');
    expect((await http.get('/api/contabilidad/diario?formato=csv')).status).toBe(400);
    expect(espia).not.toHaveBeenCalled();
    espia.mockRestore();
  });
});
