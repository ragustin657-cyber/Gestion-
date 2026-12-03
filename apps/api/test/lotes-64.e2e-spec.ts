import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, datosCompras, limpiarBase, ocAprobada, otroUsuario } from './helpers';
import { prepararPedidos } from './helpers-pedidos';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-/;

describe('pulido de lotes (E64)', () => {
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
    const renglonFactura = (cantidad: number, o: Record<string, unknown> = {}) => ({ articuloId: a.id, descripcion: 'Producto', cantidad, precioUnitario: 100, alicuota: 21, ...o });
    return { ...e, a, saldos, lote, renglonFactura };
  };

  it('§1 anular un documento anterior al control de lote da un mensaje claro', async () => {
    const x = await escenario();
    const b = await x.articulo(true, 'ART-B');
    await x.inicial(b.id, 5, 10);
    const s = await x.salida(b.id, 5);
    expect(s.status).toBe(201);
    expect((await x.http.patch(`/api/articulos/${b.id}`, { controlLote: 'LOTE' })).status).toBe(200);
    const an = await x.http.post(`/api/stock/documentos/${s.body.id}/anular`, { motivo: 'X' });
    expect([an.status, an.body.message]).toEqual([400, 'El documento es anterior al control de lote de ART-B: no se puede anular. Regularice con un inventario.']);
    // Control: una salida con lote se anula igual que siempre
    const mar = await x.lote('MAR');
    const s2 = await x.salida(x.a.id, 2, { renglones: [{ articuloId: x.a.id, cantidad: 2, lotes: [{ loteId: mar.id, cantidad: 2 }] }] });
    expect((await x.http.post(`/api/stock/documentos/${s2.body.id}/anular`, { motivo: 'X' })).status).toBe(201);
  });

  it('§2 eliminar un borrador borra sus lotes guardados', async () => {
    const x = await escenario();
    const mar = await x.lote('MAR');
    const b = await x.http.post('/api/ventas/comprobantes', x.datos({ renglones: [x.renglonFactura(2, { lotes: [{ loteId: mar.id, cantidad: 2 }] })] }));
    expect(b.status).toBe(201);
    const renglonId = b.body.renglones[0].id;
    expect(await prisma.comprobanteVentaRenglonLote.count({ where: { renglonId } })).toBe(1);
    expect((await x.http.delete(`/api/ventas/comprobantes/${b.body.id}`)).status).toBe(200);
    expect(await prisma.comprobanteVentaRenglonLote.count({ where: { renglonId } })).toBe(0);
  });

  it('§4 el mismo lote guardado dos veces no da aviso al emitir', async () => {
    const x = await escenario();
    const mar = await x.lote('MAR');
    const b = await x.http.post('/api/ventas/comprobantes', x.datos({ renglones: [x.renglonFactura(3, { lotes: [{ loteId: mar.id, cantidad: 2 }, { loteId: mar.id, cantidad: 1 }] })] }));
    expect(b.status).toBe(201);
    const em = await x.http.post(`/api/ventas/comprobantes/${b.body.id}/emitir`, {});
    expect(em.body.estado).toBe('AUTORIZADO');
    expect((em.body.advertencias ?? []).filter((a: string) => a.startsWith('Se cambió el lote'))).toEqual([]);
    expect(await x.saldos()).toEqual({ ENE: '4', MAR: '3' });
  });

  it('§5 la propuesta de lotes se puede pedir con permiso de ventas', async () => {
    const x = await escenario();
    const url = `/api/stock/lotes/propuesta?articuloId=${x.a.id}&depositoId=${x.deposito.id}&cantidad=2`;
    const ventas = await otroUsuario(app, prisma, x.empresaId, ['venta.emitir']);
    expect((await ventas.http.get(url)).status).toBe(200);
    const nada = await otroUsuario(app, prisma, x.empresaId, ['tercero.ver']);
    expect((await nada.http.get(url)).status).toBe(403);
  });

  it('§6 los mensajes de saldo de una serie dicen número de serie', async () => {
    const x = await escenario('SERIE');
    await x.salida(x.a.id, 1, { renglones: [{ articuloId: x.a.id, cantidad: 1, series: ['S1'] }] });
    const r = await x.salida(x.a.id, 1, { renglones: [{ articuloId: x.a.id, cantidad: 1, series: ['S1'] }] });
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(/^El número de serie S1 de ART-1 tiene 0/);
  });

  it('§8 NC de compra con un lote vacío da 400', async () => {
    const x = await escenario();
    const d = await datosCompras(prisma, x.empresaId);
    const nc = await x.http.post('/api/compras/comprobantes', {
      terceroId: d.proveedorId, tipo: 'NOTA_CREDITO', letra: 'A', puntoVenta: 9, numero: 801, fechaEmision: '2026-11-06', fechaContable: '2026-11-06', monedaCodigo: 'ARS',
      totalDeclarado: 121, aceptoDiferencias: true, devuelveMercaderia: true, depositoId: x.deposito.id,
      renglones: [{ origen: 'DIRECTO', articuloId: x.a.id, descripcion: 'X', precioUnitario: 100, alicuotaIva: 21, cantidad: 1, lotes: [{ cantidad: 1 }] }],
    });
    expect([nc.status, nc.body.message]).toEqual([400, 'Indique el lote de ART-1']);
  });

  it('§9 §10 inventario de series mandado como lotes, y cantidad contada contra lotes', async () => {
    const y = await escenario('SERIE');
    const s1 = await y.lote('S1');
    const inv = await y.documento({ tipo: 'INVENTARIO', renglones: [{ articuloId: y.a.id, cantidadContada: 2, lotes: [{ loteId: s1.id, cantidadContada: 1 }, { codigo: 'S2', cantidadContada: 1 }] }] });
    expect(inv.status).toBe(201);
    expect(await y.saldos()).toEqual({ S1: '1', S2: '1' });
    const x = await escenario();
    const mar = await x.lote('MAR');
    const mal = await x.documento({ tipo: 'INVENTARIO', renglones: [{ articuloId: x.a.id, cantidadContada: 9, lotes: [{ loteId: mar.id, cantidadContada: 4 }, { codigo: 'ENE', cantidadContada: 4 }] }] });
    expect([mal.status, mal.body.message]).toEqual([400, 'Los lotes de ART-1 suman 8 y el renglón 9']);
    const sinTotal = await x.documento({ tipo: 'INVENTARIO', renglones: [{ articuloId: x.a.id, cantidadContada: 10, lotes: [{ loteId: mar.id, cantidadContada: 6 }, { codigo: 'ENE', cantidadContada: 4 }] }] });
    expect(sinTotal.status).toBe(201);
  });

  it('§11 serie o lote inexistente se nombran por código', async () => {
    const x = await escenario('SERIE');
    const r = await x.remito([{ articuloId: x.a.id, descripcion: 'Producto', cantidad: 1, series: ['NO-EXISTE'] }]);
    expect([r.status, r.body.message]).toEqual([400, 'El número de serie NO-EXISTE de ART-1 no existe']);
    const otro = await x.articulo(true, 'ART-O');
    await x.http.patch(`/api/articulos/${otro.id}`, { controlLote: 'LOTE' });
    await x.inicial(otro.id, 1, 10, { renglones: [{ articuloId: otro.id, cantidad: 1, costoUnitario: 10, lotes: [{ codigo: 'O1', cantidad: 1 }] }] });
    const o1 = await prisma.lote.findFirstOrThrow({ where: { codigo: 'O1' } });
    const inv = await x.documento({ tipo: 'INVENTARIO', renglones: [{ articuloId: x.a.id, cantidadContada: 1, lotes: [{ loteId: o1.id, cantidadContada: 1 }] }] });
    expect(inv.status).toBe(400);
    expect(inv.body.message).not.toMatch(UUID);
    const rs = await x.remito([{ articuloId: x.a.id, descripcion: 'Producto', cantidad: 1, series: ['S1'] }]);
    const dev = await x.http.post('/api/ventas/remitos/devoluciones', { terceroId: x.clienteRI.id, puntoVentaId: x.puntoVenta.id, fecha: '2026-11-05', renglones: [{ remitoRenglonOrigenId: rs.body.renglones[0].id, cantidad: 1, lotes: [{ loteId: o1.id, cantidad: 1 }] }] });
    expect(dev.status).toBe(400);
    expect(dev.body.message).not.toMatch(UUID);
  });

  it('§7 un renglón de remito partido en dos lotes toma el costo ponderado en el informe de ventas', async () => {
    const x = await escenario();
    const b = await x.articulo(true, 'ART-P');
    await x.http.patch(`/api/articulos/${b.id}`, { controlLote: 'LOTE' });
    await x.inicial(b.id, 1, 10, { renglones: [{ articuloId: b.id, cantidad: 1, costoUnitario: 10, lotes: [{ codigo: 'P1', vencimiento: '2027-01-01', cantidad: 1 }] }] });
    await x.inicial(b.id, 2, 10.5, { renglones: [{ articuloId: b.id, cantidad: 2, costoUnitario: 10.5, lotes: [{ codigo: 'P2', vencimiento: '2027-02-01', cantidad: 2 }] }] });
    const r = await x.remito([{ articuloId: b.id, descripcion: 'Producto', cantidad: 3 }]);
    const movs = await prisma.movimientoStock.findMany({ where: { origenId: r.body.id } });
    const real = movs.reduce((t, m) => t - Number(m.importe), 0).toFixed(2);
    const f = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ renglones: [{ origen: 'REMITO', remitoRenglonId: r.body.renglones[0].id, descripcion: 'Producto', cantidad: 3, precioUnitario: 100, alicuota: 21 }] }), emitir: true });
    expect(f.body.estado).toBe('AUTORIZADO');
    const i = (await x.http.get('/api/informes/ventas?desde=2026-01-01&hasta=2027-12-31&agrupar=articulo')).body;
    expect(i.filas.find((y: { clave: string }) => y.clave === b.id).costo).toBe(real);
  });

  it('§3 los pendientes de facturar dicen si la recepción movió stock', async () => {
    const x = await escenario();
    const d = await datosCompras(prisma, x.empresaId);
    const recibir = async (remito: string) => {
      const oc = await ocAprobada(x.http, prisma, x.empresaId, d, 2, 10);
      return x.http.post('/api/compras/recepciones', { terceroId: d.proveedorId, fecha: '2026-11-05', depositoId: x.deposito.id, remitoNumero: remito, renglones: [{ ordenCompraRenglonId: oc.renglones[0].id, cantidad: 2 }] });
    };
    await prisma.articulo.update({ where: { id: d.articuloId }, data: { controlaStock: false } });
    const sin = await recibir('0001-00000901');
    expect(sin.status).toBe(201);
    await prisma.articulo.update({ where: { id: d.articuloId }, data: { controlaStock: true } });
    const con = await recibir('0001-00000902');
    expect(con.status).toBe(201);
    const p = (await x.http.get(`/api/compras/recepciones/pendientes-facturar?terceroId=${d.proveedorId}`)).body as { informeRecepcionId: string; movioStock: boolean }[];
    expect(p.find((f) => f.informeRecepcionId === sin.body.id)?.movioStock).toBe(false);
    expect(p.find((f) => f.informeRecepcionId === con.body.id)?.movioStock).toBe(true);
  });
});

