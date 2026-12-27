import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararVentas } from './helpers-ventas';

describe('tope de notas de crédito en paralelo (E144)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('dos borradores de NC simultáneos contra la misma factura no superan juntos su saldo', async () => {
    const v = await prepararVentas(app, prisma);
    for (let i = 0; i < 3; i++) {
      const fc = await v.factura();
      const nc = () => v.http.post('/api/ventas/comprobantes', v.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: fc.id, aplicarAAsociado: false, renglones: [{ descripcion: 'Bonificación', cantidad: 1, precioUnitario: 826.45, alicuota: 21 }] }));
      const rs = await Promise.all([nc(), nc()]);
      expect(rs.map((r) => r.status).sort()).toEqual([201, 400]);
      expect(rs.find((r) => r.status === 400)!.body.message).toMatch(/^La nota de crédito supera el saldo de la factura/);
      expect(await prisma.comprobanteVenta.count({ where: { comprobanteAsociadoId: fc.id } })).toBe(1);
    }
  });

  it('NC con un comprobante asociado inexistente: el mismo 400 de siempre (E146)', async () => {
    const v = await prepararVentas(app, prisma);
    const r = await v.http.post('/api/ventas/comprobantes', v.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: '00000000-0000-4000-8000-000000000000', aplicarAAsociado: false }));
    expect([r.status, r.body.message]).toEqual([400, 'El comprobante asociado debe ser una factura o nota de débito autorizada']);
  });
});
