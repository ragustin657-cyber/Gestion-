import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, datosCompras, limpiarBase } from './helpers';
import { prepararPedidos } from './helpers-pedidos';
import { asignarParaEmitir } from '../src/stock/lotes/lotes';

describe('lotes y números de serie: salidas (E61)', () => {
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
      await e.inicial(a.id, 10, 10, { renglones: [{ articuloId: a.id, cantidad: 10, costoUnitario: 10, lotes: [{ codigo: 'MAR', vencimiento: '2027-03-01', cantidad: 5 }, { codigo: 'ENE', vencimiento: '2027-01-15', cantidad: 5 }] }] });
    else await e.inicial(a.id, 3, 100, { renglones: [{ articuloId: a.id, cantidad: 3, costoUnitario: 100, series: ['S1', 'S2', 'S3'] }] });
    const saldosLote = async () => {
      const ss = await prisma.saldoLote.findMany({ where: { articuloId: a.id } });
      const lotes = new Map((await prisma.lote.findMany({ where: { articuloId: a.id } })).map((l) => [l.id, l.codigo]));
      return Object.fromEntries(ss.filter((x) => !x.cantidad.isZero()).map((x) => [lotes.get(x.loteId), x.cantidad.toString()]));
    };
    const lote = (codigo: string) => prisma.lote.findFirstOrThrow({ where: { articuloId: a.id, codigo } });
    const renglonRemito = (cantidad: number, o: Record<string, unknown> = {}) => ({ articuloId: a.id, descripcion: 'Producto', cantidad, ...o });
    const renglonFactura = (cantidad: number, o: Record<string, unknown> = {}) => ({ articuloId: a.id, descripcion: 'Producto', cantidad, precioUnitario: 100, alicuota: 21, ...o });
    return { ...e, a, saldosLote, lote, renglonRemito, renglonFactura };
  };

  describe('remito de entrega', () => {
    it('sin lotes toma el que vence antes; con lotes, los indicados; anular restaura', async () => {
      const x = await escenario();
      const r = await x.remito([x.renglonRemito(3)]);
      expect(r.status).toBe(201);
      expect(await x.saldosLote()).toEqual({ ENE: '2', MAR: '5' });
      const mar = await x.lote('MAR');
      const r2 = await x.remito([x.renglonRemito(4, { lotes: [{ loteId: mar.id, cantidad: 4 }] })]);
      expect(r2.status).toBe(201);
      expect(await x.saldosLote()).toEqual({ ENE: '2', MAR: '1' });
      const falta = await x.remito([x.renglonRemito(5)]);
      expect([falta.status, falta.body.message]).toEqual([400, 'No hay lotes suficientes de ART-1 en Central: hay 3, se piden 5']);
      const suma = await x.remito([x.renglonRemito(2, { lotes: [{ loteId: mar.id, cantidad: 1 }] })]);
      expect([suma.status, suma.body.message]).toEqual([400, 'Los lotes de ART-1 suman 1 y el renglón 2']);
      expect((await x.http.post(`/api/ventas/remitos/${r2.body.id}/anular`, { motivo: 'X' })).status).toBe(201);
      expect(await x.saldosLote()).toEqual({ ENE: '2', MAR: '5' });
    });

    it('un renglón partido en dos lotes se factura con su costo', async () => {
      const x = await escenario();
      const r = await x.remito([x.renglonRemito(7)]);
      expect(await x.saldosLote()).toEqual({ MAR: '3' });
      const f = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ renglones: [{ origen: 'REMITO', remitoRenglonId: r.body.renglones[0].id, descripcion: 'Producto', cantidad: 7, precioUnitario: 100, alicuota: 21 }] }), emitir: true });
      expect(f.status).toBe(201);
      expect(f.body.estado).toBe('AUTORIZADO');
    });

    it('series: obligatorias en el remito', async () => {
      const x = await escenario('SERIE');
      const sin = await x.remito([x.renglonRemito(1)]);
      expect([sin.status, sin.body.message]).toEqual([400, 'Indique los números de serie de ART-1']);
      const ok = await x.remito([x.renglonRemito(2, { series: ['S3', 'S1'] })]);
      expect(ok.status).toBe(201);
      expect(await x.saldosLote()).toEqual({ S2: '1' });
    });
  });

  describe('factura de venta', () => {
    it('guarda los lotes al guardar y los saca al emitir', async () => {
      const x = await escenario();
      const b = await x.http.post('/api/ventas/comprobantes', x.datos({ renglones: [x.renglonFactura(3)] }));
      expect(b.status).toBe(201);
      const guardados = await prisma.comprobanteVentaRenglonLote.findMany({ where: { renglonId: b.body.renglones[0].id } });
      expect(guardados.map((g) => g.cantidad.toString())).toEqual(['3']);
      expect(await x.saldosLote()).toEqual({ ENE: '5', MAR: '5' });
      const em = await x.http.post(`/api/ventas/comprobantes/${b.body.id}/emitir`, {});
      expect(em.body.estado).toBe('AUTORIZADO');
      expect(await x.saldosLote()).toEqual({ ENE: '2', MAR: '5' });
    });

    it('si el lote guardado se consumió antes de emitir, toma otro y avisa', async () => {
      const x = await escenario();
      const b = await x.http.post('/api/ventas/comprobantes', x.datos({ renglones: [x.renglonFactura(3)] }));
      const ene = await x.lote('ENE');
      await x.salida(x.a.id, 4, { renglones: [{ articuloId: x.a.id, cantidad: 4, lotes: [{ loteId: ene.id, cantidad: 4 }] }] });
      const em = await x.http.post(`/api/ventas/comprobantes/${b.body.id}/emitir`, {});
      expect(em.body.estado).toBe('AUTORIZADO');
      expect(em.body.advertencias).toContain('Se cambió el lote de ART-1: ENE × 1, MAR × 2');
      expect(await x.saldosLote()).toEqual({ MAR: '3' });
    });

    it('sin lotes suficientes no se guarda; lotes elegidos se validan', async () => {
      const x = await escenario();
      const mucho = await x.http.post('/api/ventas/comprobantes', x.datos({ renglones: [x.renglonFactura(11)] }));
      expect(mucho.status).toBe(400);
      const mar = await x.lote('MAR');
      const ok = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ renglones: [x.renglonFactura(2, { lotes: [{ loteId: mar.id, cantidad: 2 }] })] }), emitir: true });
      expect(ok.body.estado).toBe('AUTORIZADO');
      expect(await x.saldosLote()).toEqual({ ENE: '5', MAR: '3' });
    });
  });

  describe('circuitos de la 61b', () => {
    it('rechazan artículos con lote o serie', async () => {
      const x = await escenario();
      // Nota de crédito con devolución de mercadería
      const f = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ renglones: [x.renglonFactura(1)] }), emitir: true });
      const nc = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: f.body.id, devuelveMercaderia: true, renglones: [x.renglonFactura(1)] }) });
      expect([nc.status, nc.body.message]).toEqual([400, 'El artículo ART-1 controla lote o serie: la nota de crédito con devolución con lote llega en la entrega 61b']);
      // Remito de devolución
      const r = await x.remito([x.renglonRemito(1)]);
      const dev = await x.http.post('/api/ventas/remitos/devoluciones', { terceroId: x.clienteRI.id, puntoVentaId: x.puntoVenta.id, fecha: '2026-11-04', renglones: [{ remitoRenglonOrigenId: r.body.renglones[0].id, cantidad: 1 }] });
      expect([dev.status, dev.body.message]).toEqual([400, 'El artículo ART-1 controla lote o serie: el remito de devolución con lote llega en la entrega 61b']);
      // Devolución al proveedor y casilla Devuelve mercadería de compras
      const d = await datosCompras(prisma, x.empresaId);
      const dp = await x.http.post('/api/compras/devoluciones', { terceroId: d.proveedorId, puntoVentaId: x.puntoVenta.id, depositoId: x.deposito.id, fecha: '2026-11-05', renglones: [{ articuloId: x.a.id, cantidad: 1 }] });
      expect([dp.status, dp.body.message]).toEqual([400, 'El artículo ART-1 controla lote o serie: la devolución al proveedor con lote llega en la entrega 61b']);
      const ncc = await x.http.post('/api/compras/comprobantes', {
        terceroId: d.proveedorId, tipo: 'NOTA_CREDITO', letra: 'A', puntoVenta: 9, numero: 1, fechaEmision: '2026-11-06', fechaContable: '2026-11-06', monedaCodigo: 'ARS', totalDeclarado: 121, aceptoDiferencias: true,
        devuelveMercaderia: true, depositoId: x.deposito.id, renglones: [{ origen: 'DIRECTO', articuloId: x.a.id, descripcion: 'X', cantidad: 1, precioUnitario: 100, alicuotaIva: 21 }],
      });
      expect([ncc.status, ncc.body.message]).toEqual([400, 'El artículo ART-1 controla lote o serie: la nota de crédito con devolución de mercadería con lote llega en la entrega 61b']);
    });
  });
  describe('revisión E61', () => {
    it('la propuesta tiene en cuenta lo que tomaron los renglones anteriores del mismo documento', async () => {
      const x = await escenario();
      const r = await x.remito([x.renglonRemito(4), x.renglonRemito(3)]);
      expect(r.status).toBe(201);
      expect(await x.saldosLote()).toEqual({ MAR: '3' });
      const b = await x.http.post('/api/ventas/comprobantes', x.datos({ renglones: [x.renglonFactura(2), x.renglonFactura(1)] }));
      expect(b.status).toBe(201);
      const s = await x.salida(x.a.id, 2, { renglones: [{ articuloId: x.a.id, cantidad: 1 }, { articuloId: x.a.id, cantidad: 1 }] });
      expect(s.status).toBe(201);
    });

    it('el borrador devuelve los lotes guardados de cada renglón (para editarlo sin perderlos)', async () => {
      const x = await escenario();
      const mar = await x.lote('MAR');
      const b = await x.http.post('/api/ventas/comprobantes', x.datos({ renglones: [x.renglonFactura(2, { lotes: [{ loteId: mar.id, cantidad: 2 }] })] }));
      const g = await x.http.get(`/api/ventas/comprobantes/${b.body.id}`);
      expect(g.body.renglones[0].lotes).toEqual([{ loteId: mar.id, codigo: 'MAR', cantidad: '2' }]);
    });

    it('serie: si después del CAE las series guardadas ya no están, cada una sale de a una unidad', async () => {
      const x = await escenario('SERIE');
      const b = await x.http.post('/api/ventas/comprobantes', x.datos({ renglones: [x.renglonFactura(2, { series: ['S1', 'S2'] })] }));
      expect(b.status).toBe(201);
      await x.remito([x.renglonRemito(3, { series: ['S1', 'S2', 'S3'] })]);
      const art = await prisma.articulo.findUniqueOrThrow({ where: { id: x.a.id } });
      const r = await asignarParaEmitir(prisma as never, art, x.deposito.id, new Date('2026-11-06T00:00:00Z'), b.body.renglones[0].id, new (await import('@prisma/client')).Prisma.Decimal(2), new Map());
      expect(r.lotes.map((l) => l.cantidad.toString())).toEqual(['1', '1']);
    });

    it('serie: las series también se pueden indicar como lotes de una unidad (borrador editado)', async () => {
      const x = await escenario('SERIE');
      const s2 = await x.lote('S2');
      const b = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ renglones: [x.renglonFactura(1, { lotes: [{ loteId: s2.id, cantidad: 1 }] })] }), emitir: true });
      expect(b.body.estado).toBe('AUTORIZADO');
      expect(await x.saldosLote()).toEqual({ S1: '1', S3: '1' });
    });

    it('serie con exige vencimiento: la serie vuelve a entrar', async () => {
      const x = await escenario('SERIE');
      await x.http.patch(`/api/articulos/${x.a.id}`, { exigeVencimiento: true });
      await x.salida(x.a.id, 1, { renglones: [{ articuloId: x.a.id, cantidad: 1, series: ['S1'] }] });
      const i = await x.inicial(x.a.id, 1, 100, { renglones: [{ articuloId: x.a.id, cantidad: 1, costoUnitario: 100, series: ['S1'] }] });
      expect(i.status).toBe(201);
    });
  });
});
