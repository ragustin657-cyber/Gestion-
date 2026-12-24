import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararPedidos } from './helpers-pedidos';

describe('comisiones: vendedor en clientes, pedidos y comprobantes', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const e = await prepararPedidos(app, prisma);
    const vendedor = async (nombre: string, cuit: string, porcentaje: number) => {
      const p = await e.http.post('/api/terceros', { esProveedor: true, razonSocial: `${nombre} SRL`, cuit, condicionIva: 'RESPONSABLE_INSCRIPTO' });
      if (p.status !== 201) throw new Error(JSON.stringify(p.body));
      const v = await e.http.post('/api/ventas/vendedores', { nombre, tipo: 'EXTERNO', porcentaje, proveedorId: p.body.id });
      if (v.status !== 201) throw new Error(JSON.stringify(v.body));
      return v.body as { id: string };
    };
    const perez = await vendedor('Pérez', '30-71234567-1', 3);
    const ruiz = await vendedor('Ruiz', '30-70123456-8', 5);
    await e.http.patch(`/api/terceros/${e.clienteRI.id}`, { vendedorId: perez.id });
    const comprobante = async (o: Record<string, unknown> = {}) => {
      const r = await e.http.post('/api/ventas/comprobantes', { ...e.datos(o), emitir: true });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      return prisma.comprobanteVenta.findUniqueOrThrow({ where: { id: r.body.id } });
    };
    return { ...e, perez, ruiz, comprobante };
  };
  const pct = (c: { comisionPct: { toFixed: (n: number) => string } | null }) => c.comisionPct?.toFixed(2) ?? null;

  it('el cliente propone su vendedor', async () => {
    const x = await escenario();
    expect((await prisma.tercero.findUniqueOrThrow({ where: { id: x.clienteRI.id } })).vendedorId).toBe(x.perez.id);
    const f = await x.comprobante();
    expect([f.vendedorId, pct(f)]).toEqual([x.perez.id, '3.00']);
  });

  it('el porcentaje se copia al emitir', async () => {
    const x = await escenario();
    const f = await x.comprobante();
    const p = await prisma.tercero.findFirstOrThrow({ where: { razonSocial: 'Pérez SRL' } });
    expect((await x.http.put(`/api/ventas/vendedores/${x.perez.id}`, { nombre: 'Pérez', tipo: 'EXTERNO', porcentaje: 4, proveedorId: p.id })).status).toBe(200);
    expect(pct(await prisma.comprobanteVenta.findUniqueOrThrow({ where: { id: f.id } }))).toBe('3.00');
    expect(pct(await x.comprobante())).toBe('4.00');
  });

  it('vendedor explícito o ninguno', async () => {
    const x = await escenario();
    const r = await x.comprobante({ vendedorId: x.ruiz.id });
    expect([r.vendedorId, pct(r)]).toEqual([x.ruiz.id, '5.00']);
    const n = await x.comprobante({ vendedorId: null });
    expect([n.vendedorId, pct(n)]).toEqual([null, null]);
  });

  it('desde un pedido', async () => {
    const x = await escenario();
    const srv = await prisma.articulo.create({ data: { empresaId: x.empresaId, codigo: 'SRV', descripcion: 'Flete', alicuotaIva: 21, esServicio: true } });
    const p = await x.pedido([x.renglon(srv.id, 1, 5000)], { confirmar: true, vendedorId: x.ruiz.id });
    expect((await prisma.pedidoVenta.findUniqueOrThrow({ where: { id: p.id } })).vendedorId).toBe(x.ruiz.id);
    const f = await x.comprobante({ renglones: [{ origen: 'PEDIDO', pedidoRenglonId: p.renglones[0].id, descripcion: 'x', cantidad: 1, precioUnitario: 5000, alicuota: 21 }] });
    expect([f.vendedorId, pct(f)]).toEqual([x.ruiz.id, '5.00']);
  });

  it('pedidos de distinto vendedor: manda el del primer renglón, y pendientes dice el vendedor de cada pedido (E135)', async () => {
    const x = await escenario();
    const srv = await prisma.articulo.create({ data: { empresaId: x.empresaId, codigo: 'SRV', descripcion: 'Flete', alicuotaIva: 21, esServicio: true } });
    const pr = await x.pedido([x.renglon(srv.id, 3, 5000)], { confirmar: true, vendedorId: x.ruiz.id });
    const pp = await x.pedido([x.renglon(srv.id, 3, 5000)], { confirmar: true, vendedorId: x.perez.id });
    const pend = await x.http.get(`/api/ventas/pendientes-facturar?terceroId=${x.clienteRI.id}`);
    expect(Object.fromEntries(pend.body.pedidos.map((r: { pedidoId: string; vendedorPedido: string | null }) => [r.pedidoId, r.vendedorPedido]))).toEqual({ [pr.id]: x.ruiz.id, [pp.id]: x.perez.id });
    const ren = (p: { renglones: { id: string }[] }) => ({ origen: 'PEDIDO', pedidoRenglonId: p.renglones[0].id, descripcion: 'x', cantidad: 1, precioUnitario: 100, alicuota: 21 });
    for (const [orden, esperado] of [[[pp, pr], x.perez.id], [[pr, pp], x.ruiz.id], [[pp, pr], x.perez.id]] as const) {
      const f = await x.comprobante({ renglones: orden.map(ren) });
      expect(f.vendedorId).toBe(esperado);
    }
  });

  it('remitos: uno sin pedido no propone y uno con pedido propone el vendedor de su pedido (revisión E135)', async () => {
    const x = await escenario();
    const art = await x.articulo();
    expect((await x.inicial(art.id, 100, 10)).status).toBe(201);
    const pr = await x.pedido([x.renglon(art.id, 5, 1000)], { confirmar: true, vendedorId: x.ruiz.id });
    const conPedido = await x.remito([x.dePedido(pr.renglones[0].id, 5)]);
    const sinPedido = await x.remito([{ articuloId: art.id, descripcion: 'Producto', cantidad: 5 }]);
    expect([conPedido.status, sinPedido.status]).toEqual([201, 201]);
    const pend = await x.http.get(`/api/ventas/pendientes-facturar?terceroId=${x.clienteRI.id}`);
    const deRemito = Object.fromEntries(pend.body.remitos.map((r: { remitoRenglonId: string; vendedorPedido: string | null }) => [r.remitoRenglonId, r.vendedorPedido]));
    expect(deRemito).toEqual({ [conPedido.body.renglones[0].id]: x.ruiz.id, [sinPedido.body.renglones[0].id]: null });
    const ren = (id: string) => ({ origen: 'REMITO', remitoRenglonId: id, descripcion: 'x', cantidad: 1, precioUnitario: 1000, alicuota: 21 });
    // el remito sin pedido va primero, pero no propone: manda el pedido del segundo renglón (no el vendedor del cliente)
    const f = await x.comprobante({ renglones: [ren(sinPedido.body.renglones[0].id), ren(conPedido.body.renglones[0].id)] });
    expect(f.vendedorId).toBe(x.ruiz.id);
    // solo remitos sin pedido: el del cliente
    const g = await x.comprobante({ renglones: [ren(sinPedido.body.renglones[0].id)] });
    expect(g.vendedorId).toBe(x.perez.id);
  });

  it('pedido con vendedor inactivo y adicionales: el error dice que es el del pedido (E136)', async () => {
    const x = await escenario();
    const srv = await prisma.articulo.create({ data: { empresaId: x.empresaId, codigo: 'SRV', descripcion: 'Flete', alicuotaIva: 21, esServicio: true } });
    const p = await x.pedido([x.renglon(srv.id, 1, 5000)], { confirmar: true, vendedorId: x.ruiz.id });
    await prisma.vendedor.update({ where: { id: x.ruiz.id }, data: { activo: false } });
    const r = await x.http.post('/api/ventas/comprobantes', x.datos({ renglones: [{ origen: 'PEDIDO', pedidoRenglonId: p.renglones[0].id, descripcion: 'x', cantidad: 1, precioUnitario: 5000, alicuota: 21 }], vendedoresAdicionales: [{ vendedorId: x.perez.id, participacion: 30 }] }));
    expect([r.status, r.body.message]).toEqual([400, 'El vendedor del pedido Ruiz está inactivo: elija otro vendedor principal o quite los vendedores adicionales']);
  });

  it('el catálogo de monedas y los códigos de ARCA coinciden en los dos sentidos (E136/E137)', async () => {
    const { MONEDAS_ARCA } = await import('@gestion/shared');
    const catalogo = await prisma.moneda.findMany({ where: { codigoArca: { not: null } }, select: { codigo: true, codigoArca: true } });
    expect(Object.fromEntries(catalogo.map((m) => [m.codigo, m.codigoArca]))).toEqual(MONEDAS_ARCA);
  });

  it('la NC hereda', async () => {
    const x = await escenario();
    const f = await x.comprobante();
    const nc = await x.comprobante({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: f.id, vendedorId: x.ruiz.id, renglones: [{ descripcion: 'Devolución', cantidad: 1, precioUnitario: 500, alicuota: 21 }] });
    expect([nc.vendedorId, pct(nc)]).toEqual([x.perez.id, '3.00']);
  });

  it('vendedor inactivo', async () => {
    const x = await escenario();
    const p = await prisma.tercero.findFirstOrThrow({ where: { razonSocial: 'Ruiz SRL' } });
    await x.http.put(`/api/ventas/vendedores/${x.ruiz.id}`, { nombre: 'Ruiz', tipo: 'EXTERNO', porcentaje: 5, proveedorId: p.id, activo: false });
    const r = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ vendedorId: x.ruiz.id }), emitir: true });
    expect([r.status, r.body.message]).toEqual([400, 'El vendedor Ruiz está inactivo: elija otro o deje el vendedor vacío']);
    // E133: el mismo mensaje en la ficha del cliente y en el pedido
    const cli = await x.http.patch(`/api/terceros/${x.clienteRI.id}`, { vendedorId: x.ruiz.id });
    expect([cli.status, cli.body.message]).toEqual([400, 'El vendedor Ruiz está inactivo: elija otro o deje el vendedor vacío']);
    const ped = await x.http.post('/api/ventas/pedidos', { terceroId: x.clienteRI.id, fecha: '2026-11-02', monedaCodigo: 'ARS', renglones: [x.renglon(null, 1)], vendedorId: x.ruiz.id });
    expect([ped.status, ped.body.message]).toEqual([400, 'El vendedor Ruiz está inactivo: elija otro o deje el vendedor vacío']);
  });
});
