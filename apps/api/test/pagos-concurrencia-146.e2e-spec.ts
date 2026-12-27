import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, facturaPendiente, limpiarBase } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

describe('órdenes de pago simultáneas sobre el mismo saldo (E146)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('dos órdenes nuevas por todo el saldo de la misma factura: entra una sola', async () => {
    const t = await prepararTesoreria(app, prisma);
    for (let i = 0; i < 3; i++) {
      const fc = await facturaPendiente(t.http, prisma, { proveedorId: t.proveedorId, neto: 15000 });
      const op = () => t.http.post('/api/pagos/ordenes', { terceroId: t.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: fc.movimientoId, importe: 18150 }] });
      const rs = await Promise.all([op(), op()]);
      expect(rs.map((r) => r.status).sort()).toEqual([201, 400]);
      expect(rs.find((r) => r.status === 400)!.body.message).toMatch(/^El importe a cancelar supera el saldo disponible del comprobante/);
    }
  });

  it('modificar un borrador para tomar el saldo mientras se crea otra orden: entra una sola', async () => {
    const t = await prepararTesoreria(app, prisma);
    for (let i = 0; i < 3; i++) {
      const fc = await facturaPendiente(t.http, prisma, { proveedorId: t.proveedorId, neto: 15000 });
      const b = await t.http.post('/api/pagos/ordenes', { terceroId: t.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: fc.movimientoId, importe: 100 }] });
      const rs = await Promise.all([
        t.http.patch(`/api/pagos/ordenes/${b.body.id}`, { terceroId: t.proveedorId, fecha: '2026-11-10', version: b.body.version, imputaciones: [{ movimientoId: fc.movimientoId, importe: 18150 }] }),
        t.http.post('/api/pagos/ordenes', { terceroId: t.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: fc.movimientoId, importe: 18050 }] }),
      ]);
      expect(rs.filter((r) => r.status < 300)).toHaveLength(1);
    }
  });
});
