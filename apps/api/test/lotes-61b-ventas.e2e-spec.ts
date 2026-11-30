import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararPedidos } from './helpers-pedidos';

describe('lotes 61b: devoluciones de venta', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async (control: 'LOTE' | 'SERIE' = 'LOTE') => {
    const e = await prepararPedidos(app, prisma);
    await e.http.patch(`/api/empresas/actual/puntos-venta/${e.puntoVenta.id}`, { depositoId: e.deposito.id });
    const a = await e.articulo();
    await e.http.patch(`/api/articulos/${a.id}`, { controlLote: control });
    if (control === 'LOTE')
      await e.inicial(a.id, 10, 10, { renglones: [{ articuloId: a.id, cantidad: 10, costoUnitario: 10, lotes: [{ codigo: 'ENE', vencimiento: '2027-01-15', cantidad: 4 }, { codigo: 'MAR', vencimiento: '2027-03-01', cantidad: 6 }] }] });
    else await e.inicial(a.id, 3, 100, { renglones: [{ articuloId: a.id, cantidad: 3, costoUnitario: 100, series: ['S1', 'S2', 'S3'] }] });
    const saldos = async () => {
      const ss = await prisma.saldoLote.findMany({ where: { articuloId: a.id } });
      const lotes = new Map((await prisma.lote.findMany({ where: { articuloId: a.id } })).map((l) => [l.id, l.codigo]));
      return Object.fromEntries(ss.filter((x) => !x.cantidad.isZero()).map((x) => [lotes.get(x.loteId), x.cantidad.toString()]));
    };
    const lote = (codigo: string) => prisma.lote.findFirstOrThrow({ where: { articuloId: a.id, codigo } });
    const devolver = (renglones: Record<string, unknown>[]) => e.http.post('/api/ventas/remitos/devoluciones', { terceroId: e.clienteRI.id, puntoVentaId: e.puntoVenta.id, fecha: '2026-11-05', renglones });
    const renglonFactura = (cantidad: number, o: Record<string, unknown> = {}) => ({ articuloId: a.id, descripcion: 'Producto', cantidad, precioUnitario: 100, alicuota: 21, ...o });
    return { ...e, a, saldos, lote, devolver, renglonFactura };
  };

  describe('remito de devolución', () => {
    it('sin elegir propone lo que salió y entra a esos lotes al costo de salida', async () => {
      const x = await escenario();
      const r = await x.remito([{ articuloId: x.a.id, descripcion: 'Producto', cantidad: 7 }]);
      expect(await x.saldos()).toEqual({ MAR: '3' });
      const dl = await x.http.get(`/api/ventas/remitos/devolvibles-lotes?remitoRenglonId=${r.body.renglones[0].id}`);
      expect(dl.body.map((l: { codigo: string; cantidad: string }) => [l.codigo, l.cantidad])).toEqual([['ENE', '4'], ['MAR', '3']]);
      const d = await x.devolver([{ remitoRenglonOrigenId: r.body.renglones[0].id, cantidad: 5 }]);
      expect(d.status).toBe(201);
      expect(await x.saldos()).toEqual({ ENE: '4', MAR: '4' });
      const movs = await prisma.movimientoStock.findMany({ where: { origenId: d.body.id } });
      expect(movs.every((m) => m.costoUnitario.toString() === '10')).toBe(true);
      // Lo devuelto ya no se puede devolver otra vez
      const ene = await x.lote('ENE');
      const otra = await x.devolver([{ remitoRenglonOrigenId: r.body.renglones[0].id, cantidad: 2, lotes: [{ loteId: ene.id, cantidad: 2 }] }]);
      expect([otra.status, otra.body.message]).toEqual([400, 'Del lote ENE de ART-1 se pueden devolver 0']);
    });

    it('un lote que no salió en el remito se rechaza; series obligatorias', async () => {
      const x = await escenario();
      const ene = await x.lote('ENE');
      const mar = await x.lote('MAR');
      const r = await x.remito([{ articuloId: x.a.id, descripcion: 'Producto', cantidad: 2, lotes: [{ loteId: mar.id, cantidad: 2 }] }]);
      const d = await x.devolver([{ remitoRenglonOrigenId: r.body.renglones[0].id, cantidad: 1, lotes: [{ loteId: ene.id, cantidad: 1 }] }]);
      expect([d.status, d.body.message]).toEqual([400, `El lote ENE de ART-1 no salió en el remito ${r.body.numeroTexto}`]);
      const y = await escenario('SERIE');
      const rs = await y.remito([{ articuloId: y.a.id, descripcion: 'Producto', cantidad: 2, series: ['S1', 'S2'] }]);
      const sin = await y.devolver([{ remitoRenglonOrigenId: rs.body.renglones[0].id, cantidad: 1 }]);
      expect([sin.status, sin.body.message]).toEqual([400, 'Indique los números de serie de ART-1']);
      const otra = await y.devolver([{ remitoRenglonOrigenId: rs.body.renglones[0].id, cantidad: 1, series: ['S3'] }]);
      expect([otra.status, otra.body.message]).toEqual([400, `El número de serie S3 de ART-1 no salió en el remito ${rs.body.numeroTexto}`]);
      const ok = await y.devolver([{ remitoRenglonOrigenId: rs.body.renglones[0].id, cantidad: 1, series: ['S2'] }]);
      expect(ok.status).toBe(201);
      expect(await y.saldos()).toEqual({ S2: '1', S3: '1' });
    });
  });

  describe('nota de crédito con devolución', () => {
    it('devuelve los lotes de la factura, guarda en el borrador y entra al emitir', async () => {
      const x = await escenario();
      const f = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ renglones: [x.renglonFactura(5)] }), emitir: true });
      expect(await x.saldos()).toEqual({ MAR: '5' });
      const dl = await x.http.get(`/api/ventas/comprobantes/${f.body.id}/devolvibles-lotes?articuloId=${x.a.id}`);
      expect(dl.body.map((l: { codigo: string; cantidad: string }) => [l.codigo, l.cantidad])).toEqual([['ENE', '4'], ['MAR', '1']]);
      const mar = await x.lote('MAR');
      const nc = await x.http.post('/api/ventas/comprobantes', x.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: f.body.id, devuelveMercaderia: true, renglones: [x.renglonFactura(1, { lotes: [{ loteId: mar.id, cantidad: 1 }] })] }));
      expect(nc.status).toBe(201);
      expect((await x.http.get(`/api/ventas/comprobantes/${nc.body.id}`)).body.renglones[0].lotes).toEqual([{ loteId: mar.id, codigo: 'MAR', cantidad: '1' }]);
      const em = await x.http.post(`/api/ventas/comprobantes/${nc.body.id}/emitir`, {});
      expect(em.body.estado).toBe('AUTORIZADO');
      expect(await x.saldos()).toEqual({ MAR: '6' });
      // Ya no queda MAR para devolver
      const otra = await x.http.post('/api/ventas/comprobantes', x.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: f.body.id, devuelveMercaderia: true, renglones: [x.renglonFactura(1, { lotes: [{ loteId: mar.id, cantidad: 1 }] })] }));
      expect([otra.status, otra.body.message]).toEqual([400, 'Del lote MAR de ART-1 se pueden devolver 0']);
    });

    it('lo devuelto por remito de devolución no vuelve a entrar por nota de crédito', async () => {
      const x = await escenario();
      const r = await x.remito([{ articuloId: x.a.id, descripcion: 'Producto', cantidad: 7 }]);
      const f = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ renglones: [{ origen: 'REMITO', remitoRenglonId: r.body.renglones[0].id, descripcion: 'Producto', cantidad: 7, precioUnitario: 100, alicuota: 21 }] }), emitir: true });
      expect(f.body.estado).toBe('AUTORIZADO');
      const ene = await x.lote('ENE');
      const d = await x.devolver([{ remitoRenglonOrigenId: r.body.renglones[0].id, cantidad: 3, lotes: [{ loteId: ene.id, cantidad: 3 }] }]);
      expect(d.status).toBe(201);
      const nc = await x.http.post('/api/ventas/comprobantes', x.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: f.body.id, devuelveMercaderia: true, renglones: [x.renglonFactura(2, { lotes: [{ loteId: ene.id, cantidad: 2 }] })] }));
      expect([nc.status, nc.body.message]).toEqual([400, 'Del lote ENE de ART-1 se pueden devolver 1']);
    });

    it('ventas anteriores al control de lote no se devuelven con lote', async () => {
      const e = await prepararPedidos(app, prisma);
      await e.http.patch(`/api/empresas/actual/puntos-venta/${e.puntoVenta.id}`, { depositoId: e.deposito.id });
      const a = await e.articulo();
      await e.inicial(a.id, 2, 10);
      const f = await e.http.post('/api/ventas/comprobantes', { ...e.datos({ renglones: [{ articuloId: a.id, descripcion: 'P', cantidad: 2, precioUnitario: 100, alicuota: 21 }] }), emitir: true });
      await e.http.patch(`/api/articulos/${a.id}`, { controlLote: 'LOTE' });
      const nc = await e.http.post('/api/ventas/comprobantes', e.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: f.body.id, devuelveMercaderia: true, renglones: [{ articuloId: a.id, descripcion: 'P', cantidad: 1, precioUnitario: 100, alicuota: 21 }] }));
      expect([nc.status, nc.body.message]).toEqual([400, 'La salida de ART-1 es anterior al control de lote: regularice con un inventario']);
    });
  });
  describe('revisión 61b', () => {
    it('una devolución con renglones de dos remitos del mismo lote: cada renglón tiene su fondo', async () => {
      const x = await escenario();
      const mar = await x.lote('MAR');
      const r1 = await x.remito([{ articuloId: x.a.id, descripcion: 'Producto', cantidad: 3, lotes: [{ loteId: mar.id, cantidad: 3 }] }]);
      const r2 = await x.remito([{ articuloId: x.a.id, descripcion: 'Producto', cantidad: 3, lotes: [{ loteId: mar.id, cantidad: 3 }] }]);
      const d = await x.devolver([{ remitoRenglonOrigenId: r1.body.renglones[0].id, cantidad: 3 }, { remitoRenglonOrigenId: r2.body.renglones[0].id, cantidad: 3 }]);
      expect(d.status).toBe(201);
      expect(await x.saldos()).toEqual({ ENE: '4', MAR: '6' });
    });

    it('series indicadas como lotes: la cantidad tiene que coincidir con el renglón', async () => {
      const x = await escenario('SERIE');
      const f = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ renglones: [x.renglonFactura(2, { series: ['S1', 'S2'] })] }), emitir: true });
      const s1 = await x.lote('S1');
      const s2 = await x.lote('S2');
      const nc = await x.http.post('/api/ventas/comprobantes', x.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: f.body.id, devuelveMercaderia: true, renglones: [x.renglonFactura(1, { lotes: [{ loteId: s1.id, cantidad: 1 }, { loteId: s2.id, cantidad: 1 }] })] }));
      expect([nc.status, nc.body.message]).toEqual([400, 'Los lotes de ART-1 suman 2 y el renglón 1']);
    });
  });
});
