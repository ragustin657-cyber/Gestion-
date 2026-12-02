import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararPedidos } from './helpers-pedidos';

describe('producción: terminación en partes (E63)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  /** Producto: 2 de A (a 10) y 1 de B (a 30) por unidad, conversión 5 por unidad. */
  const escenario = async (controlProducto: 'NINGUNO' | 'LOTE' = 'NINGUNO') => {
    const e = await prepararPedidos(app, prisma);
    await e.http.patch(`/api/empresas/actual/puntos-venta/${e.puntoVenta.id}`, { depositoId: e.deposito.id });
    const producto = await e.articulo(true, 'PROD');
    if (controlProducto !== 'NINGUNO') await e.http.patch(`/api/articulos/${producto.id}`, { controlLote: controlProducto });
    const a = await e.articulo(true, 'INS-A');
    const b = await e.articulo(true, 'INS-B');
    await e.inicial(a.id, 100, 10);
    await e.inicial(b.id, 50, 30);
    const cuenta = await e.cuenta('5.2.01');
    await e.http.post('/api/produccion/formulas', { articuloId: producto.id, costoConversion: 5, cuentaConversionId: cuenta, renglones: [{ articuloId: a.id, cantidad: 2 }, { articuloId: b.id, cantidad: 1 }] });
    const orden = (await e.http.post('/api/produccion/ordenes', { articuloId: producto.id, cantidad: 10, fecha: '2026-11-05', depositoInsumosId: e.deposito.id })).body;
    const terminar = (cantidad: number, o: Record<string, unknown> = {}, id = orden.id) => e.http.post(`/api/produccion/ordenes/${id}/terminar`, { fecha: '2026-11-06', cantidad, ...o });
    const ver = async () => (await e.http.get(`/api/produccion/ordenes/${orden.id}`)).body;
    return { ...e, producto, a, b, cuenta, orden, terminar, ver };
  };

  it('consume los insumos al costo, da de alta el producto con la conversión y genera el asiento', async () => {
    const x = await escenario();
    const p = await x.terminar(4);
    expect(p.status).toBe(201);
    const parte = p.body.partes[0];
    expect(parte).toMatchObject({ numero: 1, cantidad: '4', costoInsumos: '200', costoConversion: '20', estado: 'VIGENTE' });
    const movs = await prisma.movimientoStock.findMany({ where: { origenId: parte.id } });
    const de = (id: string) => movs.find((m) => m.articuloId === id)!;
    expect([de(x.a.id).tipo, de(x.a.id).importe.toString()]).toEqual(['PRODUCCION_CONSUMO', '-80']);
    expect(de(x.b.id).importe.toString()).toBe('-120');
    expect([de(x.producto.id).tipo, de(x.producto.id).cantidad.toString(), de(x.producto.id).importe.toString()]).toEqual(['PRODUCCION_ALTA', '4', '220']);
    expect(await x.estado(x.producto.id)).toMatchObject({ cantidad: '4', valor: '220', promedio: '55' });
    expect(await x.renglonesAsiento(parte.asientoId)).toEqual([['1.1.05.001', 'D 20.00'], ['5.2.01', 'H 20.00']]);
    expect(p.body).toMatchObject({ estado: 'EN_CURSO', cantidadTerminada: '4' });
    expect(p.body.renglones.map((r: { cantidadConsumida: string }) => r.cantidadConsumida)).toEqual(['8', '4']);
    // Kardex con el rótulo de la producción
    const k = await x.http.get(`/api/stock/kardex?articuloId=${x.producto.id}`);
    expect(k.body.movimientos[0].documento).toBe('Producción N° 1-1');
  });

  it('consumo real distinto del teórico', async () => {
    const x = await escenario();
    const p = await x.terminar(1, { insumos: [{ articuloId: x.a.id, cantidad: 2.5 }] });
    expect(p.body.renglones.map((r: { cantidadConsumida: string }) => r.cantidadConsumida)).toEqual(['2.5', '1']);
    expect(p.body.partes[0].costoInsumos).toBe('55');
  });

  it('estados: terminada, de más con aviso, cerrada no termina; anular la orden con partes vigentes', async () => {
    const x = await escenario();
    const t = await x.terminar(10);
    expect(t.body.estado).toBe('TERMINADA');
    const mas = await x.terminar(2);
    expect(mas.status).toBe(201);
    expect(mas.body.advertencias).toContain('Se terminaron 12 de 10 planificadas');
    const an = await x.http.post(`/api/produccion/ordenes/${x.orden.id}/anular`, { motivo: 'X' });
    expect([an.status, an.body.message]).toEqual([400, 'La orden tiene partes terminadas: anúlelas primero']);
    const otra = (await x.http.post('/api/produccion/ordenes', { articuloId: x.producto.id, cantidad: 5, fecha: '2026-11-05', depositoInsumosId: x.deposito.id })).body;
    await x.http.post(`/api/produccion/ordenes/${otra.id}/cerrar`, { motivo: 'X' });
    const c = await x.terminar(1, {}, otra.id);
    expect([c.status, c.body.message]).toEqual([400, 'La orden está cerrada']);
  });

  it('anular una parte restaura stock, asiento, cantidades y estado; en una orden cerrada sigue cerrada', async () => {
    const x = await escenario();
    const p1 = await x.terminar(4);
    await x.terminar(2);
    const an = await x.http.post(`/api/produccion/ordenes/${x.orden.id}/partes/${p1.body.partes[0].id}/anular`, { motivo: 'Error' });
    expect(an.status).toBe(201);
    expect(an.body).toMatchObject({ cantidadTerminada: '2', estado: 'EN_CURSO' });
    expect(an.body.renglones.map((r: { cantidadConsumida: string }) => r.cantidadConsumida)).toEqual(['4', '2']);
    expect(await x.estado(x.a.id)).toMatchObject({ cantidad: '96' });
    expect(await x.estado(x.producto.id)).toMatchObject({ cantidad: '2' });
    const asiento = await prisma.asiento.findFirst({ where: { anulaAId: p1.body.partes[0].asientoId } });
    expect(asiento).not.toBeNull();
    await x.http.post(`/api/produccion/ordenes/${x.orden.id}/cerrar`, { motivo: 'Fin' });
    const p2 = an.body.partes.find((p: { estado: string }) => p.estado === 'VIGENTE');
    const an2 = await x.http.post(`/api/produccion/ordenes/${x.orden.id}/partes/${p2.id}/anular`, { motivo: 'Error' });
    expect(an2.body).toMatchObject({ estado: 'CERRADA', cantidadTerminada: '0' });
  });

  it('producto con lote: obligatorio, trazabilidad hacia los insumos, y no se anula la parte si el lote se vendió', async () => {
    const x = await escenario('LOTE');
    const sin = await x.terminar(4);
    expect([sin.status, sin.body.message]).toEqual([400, 'Indique el lote de PROD']);
    const p = await x.terminar(4, { lotes: [{ codigo: 'P-01', vencimiento: '2027-06-30', cantidad: 4 }] });
    expect(p.status).toBe(201);
    const lote = await prisma.lote.findFirstOrThrow({ where: { articuloId: x.producto.id, codigo: 'P-01' } });
    const t = await x.http.get(`/api/stock/lotes/${lote.id}/trazabilidad`);
    expect(t.body.movimientos[0].documento).toBe('Producción N° 1-1');
    expect(t.body.insumos.map((i: { articulo: string; cantidad: string }) => [i.articulo, i.cantidad])).toEqual([['INS-A', '8'], ['INS-B', '4']]);
    // Se vende el lote producido: la parte ya no se anula
    await x.remito([{ articuloId: x.producto.id, descripcion: 'Producto', cantidad: 1 }]);
    const an = await x.http.post(`/api/produccion/ordenes/${x.orden.id}/partes/${p.body.partes[0].id}/anular`, { motivo: 'X' });
    expect([an.status, an.body.message]).toEqual([400, 'El lote P-01 de PROD ya tiene salidas: anúlelas primero']);
  });

  it('insumo con número de serie: la cantidad tiene que ser entera', async () => {
    const x = await escenario();
    const s = await x.articulo(true, 'INS-S');
    await x.http.patch(`/api/articulos/${s.id}`, { controlLote: 'SERIE' });
    await x.inicial(s.id, 2, 100, { renglones: [{ articuloId: s.id, cantidad: 2, costoUnitario: 100, series: ['S1', 'S2'] }] });
    const o = (await x.http.post('/api/produccion/ordenes', { articuloId: x.producto.id, cantidad: 2, fecha: '2026-11-05', depositoInsumosId: x.deposito.id, renglones: [{ articuloId: s.id, cantidadPorUnidad: 0.5 }] })).body;
    const r = await x.terminar(1, {}, o.id);
    expect([r.status, r.body.message]).toEqual([400, 'El insumo INS-S lleva número de serie: indique una cantidad entera']);
    const ok = await x.terminar(1, { insumos: [{ articuloId: s.id, cantidad: 1, series: ['S2'] }] }, o.id);
    expect(ok.status).toBe(201);
  });
  it('con el costo por depósito, los insumos salen al costo de su depósito', async () => {
    const x = await escenario();
    await x.http.put('/api/stock/config', { costoPorDeposito: true });
    await x.inicial(x.a.id, 20, 40, { depositoId: x.deposito2.id });
    await x.inicial(x.b.id, 10, 30, { depositoId: x.deposito2.id });
    const o = (await x.http.post('/api/produccion/ordenes', { articuloId: x.producto.id, cantidad: 1, fecha: '2026-11-05', depositoInsumosId: x.deposito2.id })).body;
    const p = await x.terminar(1, {}, o.id);
    // A: 2 a 40 (depósito 2, no el promedio general) + B: 1 a 30
    expect(p.body.partes[0].costoInsumos).toBe('110');
  });
  describe('revisión E63', () => {
    it('terminar no se traba con otro documento que mueve los mismos artículos (bloqueo en orden de id)', async () => {
      const e = await prepararPedidos(app, prisma);
      const [p, ins] = [await e.articulo(true, 'R-1'), await e.articulo(true, 'R-2')].sort((x, y) => x.id.localeCompare(y.id));
      await e.inicial(ins.id, 1000, 10);
      await e.inicial(p.id, 1000, 10);
      await e.http.post('/api/produccion/formulas', { articuloId: p.id, renglones: [{ articuloId: ins.id, cantidad: 1 }] });
      const o = (await e.http.post('/api/produccion/ordenes', { articuloId: p.id, cantidad: 100, fecha: '2026-11-05', depositoInsumosId: e.deposito.id })).body;
      const terminar = () => e.http.post(`/api/produccion/ordenes/${o.id}/terminar`, { fecha: '2026-11-06', cantidad: 1 });
      const salida = () => e.salida(p.id, 1, { renglones: [{ articuloId: p.id, cantidad: 1 }, { articuloId: ins.id, cantidad: 1 }] });
      const res = await Promise.all(Array.from({ length: 16 }, (_, i) => (i % 2 ? salida() : terminar())));
      expect(res.map((r) => r.status).filter((s) => s >= 500)).toEqual([]);
    });

    it('el detalle muestra los lotes consumidos y producidos de cada parte', async () => {
      const x = await escenario('LOTE');
      const l = await x.articulo(true, 'INS-L');
      await x.http.patch(`/api/articulos/${l.id}`, { controlLote: 'LOTE' });
      await x.inicial(l.id, 10, 10, { renglones: [{ articuloId: l.id, cantidad: 10, costoUnitario: 10, lotes: [{ codigo: 'A-1', cantidad: 10 }] }] });
      const o = (await x.http.post('/api/produccion/ordenes', { articuloId: x.producto.id, cantidad: 2, fecha: '2026-11-05', depositoInsumosId: x.deposito.id, renglones: [{ articuloId: l.id, cantidadPorUnidad: 2 }] })).body;
      const p = await x.terminar(2, { lotes: [{ codigo: 'P-01', cantidad: 2 }] }, o.id);
      expect(p.status).toBe(201);
      expect(p.body.partes[0].lotes).toEqual([
        { tipo: 'CONSUMIDO', articulo: 'INS-L', lote: 'A-1', cantidad: '4' },
        { tipo: 'PRODUCIDO', articulo: 'PROD', lote: 'P-01', cantidad: '2' },
      ]);
    });

    it('un insumo repetido en la orden manual da error', async () => {
      const x = await escenario();
      const r = await x.http.post('/api/produccion/ordenes', { articuloId: x.producto.id, cantidad: 1, fecha: '2026-11-05', depositoInsumosId: x.deposito.id, renglones: [{ articuloId: x.a.id, cantidadPorUnidad: 1 }, { articuloId: x.a.id, cantidadPorUnidad: 2 }] });
      expect([r.status, r.body.message]).toEqual([400, 'El insumo INS-A está repetido']);
    });

    it('la trazabilidad no muestra los insumos de una parte anulada', async () => {
      const x = await escenario('LOTE');
      const p = await x.terminar(4, { lotes: [{ codigo: 'P-01', cantidad: 4 }] });
      await x.http.post(`/api/produccion/ordenes/${x.orden.id}/partes/${p.body.partes[0].id}/anular`, { motivo: 'X' });
      const lote = await prisma.lote.findFirstOrThrow({ where: { articuloId: x.producto.id, codigo: 'P-01' } });
      const t = await x.http.get(`/api/stock/lotes/${lote.id}/trazabilidad`);
      expect(t.body.insumos).toEqual([]);
    });
  });
});
