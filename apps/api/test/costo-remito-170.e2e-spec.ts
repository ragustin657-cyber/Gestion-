import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararPedidos } from './helpers-pedidos';

describe('costo de un remito facturado en partes (E170)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('las partes suman el costo exacto de la salida del remito en el informe de ventas', async () => {
    const x = await prepararPedidos(app, prisma);
    await x.http.patch(`/api/empresas/actual/puntos-venta/${x.puntoVenta.id}`, { depositoId: x.deposito.id });
    const b = await x.articulo(true, 'ART-T');
    await x.inicial(b.id, 3, 3.333333);
    const r = await x.remito([{ articuloId: b.id, descripcion: 'Producto', cantidad: 3 }]);
    const movs = await prisma.movimientoStock.findMany({ where: { origenId: r.body.id } });
    const real = movs.reduce((t, m) => t - Number(m.importe), 0).toFixed(2);
    expect(real).toBe('10.00');
    for (let i = 0; i < 3; i++) {
      const f = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ fecha: `2026-11-0${3 + i}`, renglones: [{ origen: 'REMITO', remitoRenglonId: r.body.renglones[0].id, descripcion: 'Producto', cantidad: 1, precioUnitario: 100, alicuota: 21 }] }), emitir: true });
      expect(f.body.estado).toBe('AUTORIZADO');
    }
    const i = (await x.http.get('/api/informes/ventas?desde=2026-01-01&hasta=2027-12-31&agrupar=articulo')).body;
    expect(i.filas.find((y: { clave: string }) => y.clave === b.id).costo).toBe(real);
    // E171: las partes anteriores al período cuentan para el acumulado (3,33 + 3,34 + 3,33): la segunda sola da 6,67 − 3,33
    const segunda = (await x.http.get('/api/informes/ventas?desde=2026-11-04&hasta=2026-11-04&agrupar=articulo')).body;
    expect(segunda.filas.find((y: { clave: string }) => y.clave === b.id).costo).toBe('3.34');
  });

  it('los renglones de venta tienen índice por renglón de remito (E171)', async () => {
    // E172: el índice exacto, en el esquema en uso y sobre la columna
    const ix = await prisma.$queryRawUnsafe<{ indexdef: string }[]>(`SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'ComprobanteVentaRenglon' AND indexname = 'ComprobanteVentaRenglon_remitoRenglonId_idx'`);
    expect(ix.map((i) => i.indexdef.replace(/^.* USING /, ''))).toEqual(['btree ("remitoRenglonId")']);
  });
});
