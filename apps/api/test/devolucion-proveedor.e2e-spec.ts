import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, datosCompras, limpiarBase } from './helpers';
import { prepararPedidos } from './helpers-pedidos';

describe('devolución al proveedor (E60)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  let numeroNc = 700;
  const escenario = async () => {
    const e = await prepararPedidos(app, prisma);
    const d = await datosCompras(prisma, e.empresaId);
    const art = await e.articulo();
    await e.inicial(art.id, 10, 100);
    const devolver = (renglones: { articuloId: string; cantidad: number }[], o: Record<string, unknown> = {}) =>
      e.http.post('/api/compras/devoluciones', { terceroId: d.proveedorId, puntoVentaId: e.puntoVenta.id, depositoId: e.deposito.id, fecha: '2026-11-05', renglones, ...o });
    const asiento = async (origenTipo: string, origenId: string) => {
      const a = await prisma.asiento.findFirst({ where: { origenTipo, origenId, anulaAId: null }, orderBy: { creadoEn: 'desc' } });
      return a ? e.renglonesAsiento(a.id) : null;
    };
    /** Nota de crédito de compra (A, 21 %). */
    const nc = (renglones: Record<string, unknown>[], o: Record<string, unknown> = {}) => {
      const neto = renglones.reduce((s, r) => s + Number(r.cantidad) * Number(r.precioUnitario), 0);
      return e.http.post('/api/compras/comprobantes', {
        terceroId: d.proveedorId, tipo: 'NOTA_CREDITO', letra: 'A', puntoVenta: 3, numero: ++numeroNc, fechaEmision: '2026-11-06', fechaContable: '2026-11-06',
        monedaCodigo: 'ARS', totalDeclarado: Math.round(neto * 121) / 100, aceptoDiferencias: true,
        renglones: renglones.map((r) => ({ descripcion: 'Devolución', alicuotaIva: 21, ...r })), ...o,
      });
    };
    const saldoCuenta = async (codigo: string) => {
      const c = await prisma.cuentaContable.findFirstOrThrow({ where: { empresaId: e.empresaId, codigo } });
      const rs = await prisma.asientoRenglon.findMany({ where: { cuentaContableId: c.id } });
      return rs.reduce((s, r) => s + Number(r.debe) - Number(r.haber), 0).toFixed(2);
    };
    return { ...e, ...d, art, devolver, asiento, nc, saldoCuenta };
  };

  describe('remito de devolución', () => {
    it('sale del stock al costo promedio con el asiento de tránsito y queda pendiente de nota de crédito', async () => {
      const x = await escenario();
      const r = await x.devolver([{ articuloId: x.art.id, cantidad: 3 }]);
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ tipo: 'DEVOLUCION_PROVEEDOR', numeroTexto: 'R 0001-00000001', estado: 'CONFIRMADO', situacion: 'PENDIENTE' });
      expect(r.body.renglones[0]).toMatchObject({ cantidad: '3', cantidadAAcreditar: '3', costoUnitario: '100', importe: '300' });
      expect(await x.estado(x.art.id)).toMatchObject({ cantidad: '7', valor: '700' });
      const mov = await prisma.movimientoStock.findFirstOrThrow({ where: { origenId: r.body.id } });
      expect([mov.tipo, mov.cantidad.toString(), mov.costoUnitario.toString()]).toEqual(['DEVOLUCION_COMPRA', '-3', '100']);
      expect(await x.asiento('DEVOLUCION_PROVEEDOR', r.body.id)).toEqual([['1.1.04.002', 'D 300.00'], ['1.1.05.001', 'H 300.00']]);
      const p = await x.http.get(`/api/compras/devoluciones/pendientes-acreditar?terceroId=${x.proveedorId}`);
      expect(p.body).toEqual([expect.objectContaining({ remitoRenglonId: r.body.renglones[0].id, numero: 'R 0001-00000001', pendiente: '3', costoUnitario: '100', articuloId: x.art.id })]);
      // Su propia serie, aparte de los remitos de entrega
      const otra = await x.devolver([{ articuloId: x.art.id, cantidad: 1 }]);
      expect(otra.body.numeroTexto).toBe('R 0001-00000002');
      const lista = await x.http.get(`/api/compras/devoluciones?terceroId=${x.proveedorId}`);
      expect(lista.body.map((y: { numeroTexto: string; proveedor: string }) => [y.numeroTexto, y.proveedor])).toEqual([['R 0001-00000002', 'Proveedor 3'], ['R 0001-00000001', 'Proveedor 3']]);
    });

    it('rechaza artículos sin control de stock y proveedores inexistentes', async () => {
      const x = await escenario();
      const sin = await x.articulo(false);
      const r = await x.devolver([{ articuloId: sin.id, cantidad: 1 }]);
      expect([r.status, r.body.message]).toEqual([400, `El artículo ${sin.codigo} no controla stock: acredítelo con la nota de crédito`]);
      const c = await x.devolver([{ articuloId: x.art.id, cantidad: 1 }], { terceroId: x.clienteRI.id });
      expect([c.status, c.body.message]).toEqual([400, 'Proveedor inexistente o inactivo']);
    });

    it('respeta el modo de stock: bloquea en BLOQUEAR y avisa en AVISAR', async () => {
      const x = await escenario();
      await x.modo('BLOQUEAR');
      const b = await x.devolver([{ articuloId: x.art.id, cantidad: 11 }]);
      expect(b.status).toBe(400);
      await x.modo('AVISAR');
      const a = await x.devolver([{ articuloId: x.art.id, cantidad: 11 }]);
      expect(a.status).toBe(201);
      expect(a.body.advertencias[0]).toContain('Stock insuficiente');
    });

    it('anular revierte el stock y el asiento', async () => {
      const x = await escenario();
      const r = await x.devolver([{ articuloId: x.art.id, cantidad: 3 }]);
      const an = await x.http.post(`/api/compras/devoluciones/${r.body.id}/anular`, { motivo: 'Error' });
      expect(an.status).toBe(201);
      expect(an.body).toMatchObject({ estado: 'ANULADO', situacion: 'ANULADA' });
      expect(await x.estado(x.art.id)).toMatchObject({ cantidad: '10', valor: '1000' });
      expect(await x.saldoCuenta('1.1.04.002')).toBe('0.00');
      expect((await x.http.get(`/api/compras/devoluciones/pendientes-acreditar?terceroId=${x.proveedorId}`)).body).toEqual([]);
    });

    it('cerrar el pendiente lo pasa al costo de lo vendido y ya no se puede anular ni acreditar', async () => {
      const x = await escenario();
      const r = await x.devolver([{ articuloId: x.art.id, cantidad: 2 }]);
      const c = await x.http.post(`/api/compras/devoluciones/${r.body.id}/cerrar`, { motivo: 'El proveedor repuso la mercadería' });
      expect(c.status).toBe(201);
      expect(c.body).toMatchObject({ estado: 'CERRADO', situacion: 'CERRADA' });
      expect(await x.asiento('DEVOLUCION_PROVEEDOR_CIERRE', r.body.id)).toEqual([['1.1.04.002', 'H 200.00'], ['5.1.01', 'D 200.00']]);
      expect(await x.saldoCuenta('1.1.04.002')).toBe('0.00');
      expect((await x.http.get(`/api/compras/devoluciones/pendientes-acreditar?terceroId=${x.proveedorId}`)).body).toEqual([]);
      const an = await x.http.post(`/api/compras/devoluciones/${r.body.id}/anular`, { motivo: 'X' });
      expect([an.status, an.body.message]).toEqual([400, 'La devolución está cerrada']);
      const otra = await x.http.post(`/api/compras/devoluciones/${r.body.id}/cerrar`, { motivo: 'X' });
      expect(otra.status).toBe(400);
    });

    it('ventas no ve las devoluciones al proveedor', async () => {
      const x = await escenario();
      // El proveedor también es cliente: sus remitos de ventas no muestran la devolución
      await prisma.tercero.update({ where: { id: x.proveedorId }, data: { esCliente: true } });
      const r = await x.devolver([{ articuloId: x.art.id, cantidad: 3 }]);
      expect((await x.http.get('/api/ventas/remitos')).body).toEqual([]);
      expect((await x.http.get(`/api/ventas/remitos?terceroId=${x.proveedorId}`)).body).toEqual([]);
      expect((await x.http.get(`/api/ventas/remitos/pendientes-facturar?terceroId=${x.proveedorId}`)).body).toEqual([]);
      expect((await x.http.get(`/api/ventas/remitos/devolvibles?terceroId=${x.proveedorId}`)).body).toEqual([]);
      const f = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ terceroId: x.proveedorId }), renglones: [{ origen: 'REMITO', remitoRenglonId: r.body.renglones[0].id, descripcion: 'x', cantidad: 1, precioUnitario: 100, alicuota: 21 }] });
      expect([f.status, f.body.message]).toEqual([404, 'Renglón de remito no encontrado']);
      // Revisión E60: las rutas de ventas por id no la ven (anular desde ventas no devolvía el stock)
      const id = r.body.id;
      expect((await x.http.get(`/api/ventas/remitos/${id}`)).status).toBe(404);
      expect((await x.http.get(`/api/ventas/remitos/${id}/pdf`)).status).toBe(404);
      expect((await x.http.post(`/api/ventas/remitos/${id}/anular`, { motivo: 'X' })).status).toBe(404);
      expect((await x.http.post(`/api/ventas/remitos/${id}/cot`, {})).status).toBe(404);
      expect((await x.http.get(`/api/ventas/remitos/${id}/cot/archivo`)).status).toBe(404);
      expect((await x.http.put(`/api/ventas/remitos/${id}/cot`, { cot: '1234567890123456' })).status).toBe(404);
      expect((await x.http.put(`/api/ventas/remitos/${id}/traslado`, { patente: 'AB123CD' })).status).toBe(404);
      expect(await x.estado(x.art.id)).toMatchObject({ cantidad: '7' });
      expect((await prisma.remito.findUniqueOrThrow({ where: { id } })).estado).toBe('CONFIRMADO');
    });

    it('el PDF es el remito de devolución al proveedor y el COT se pide con el proveedor como destinatario', async () => {
      const x = await escenario();
      await x.http.put('/api/ventas/cot/config', { activo: true, ambiente: 'SIMULADO', usuario: '30712345671', clave: 'secreta', pedirAlConfirmar: false });
      await x.http.patch(`/api/depositos/${x.deposito.id}`, { calle: 'Av. Mitre', numero: '100', codigoPostal: '1870', localidad: 'Avellaneda', provincia: 'B', plantaArba: 1, puertaArba: 2 });
      await x.http.patch(`/api/terceros/${x.proveedorId}`, { entregaCalle: 'San Martín', entregaNumero: '50', entregaCodigoPostal: '1900', entregaLocalidad: 'La Plata', entregaProvincia: 'B' });
      await x.http.patch(`/api/articulos/${x.art.id}`, { codigoNomencladorArba: '123456', unidadMedidaArba: '7' });
      const r = await x.devolver([{ articuloId: x.art.id, cantidad: 3 }], { traslado: { patente: 'AB123CD' } });
      expect(r.body).toMatchObject({ cotEstado: 'SIN_PEDIR', trasladoCalle: 'San Martín', trasladoProvincia: 'B', importeDeclarado: '300' });
      const a = await x.http.get(`/api/compras/devoluciones/${r.body.id}/cot/archivo`);
      expect(a.status).toBe(200);
      expect(a.text).toContain('30711223343');
      const p = await x.http.post(`/api/compras/devoluciones/${r.body.id}/cot`, {});
      expect(p.status).toBe(201);
      expect(p.body.cotEstado).toBe('OTORGADO');
      const pdf = await x.pdfTexto(`/api/compras/devoluciones/${r.body.id}/pdf`);
      expect(pdf.status).toBe(200);
      const texto = pdf.texto + [...pdf.texto.matchAll(/<([0-9a-f]+)>/g)].map((m) => Buffer.from(m[1], 'hex').toString('latin1')).join('');
      expect(texto).toContain('Devolución al proveedor');
      expect(texto).toContain('Proveedor: Proveedor 3');
      expect(texto).toContain(`COT N° ${p.body.cot}`);
    });
  });
  describe('nota de crédito desde devoluciones', () => {
    const deDev = (remitoRenglonId: string, cantidad: number, precioUnitario: number) => ({ origen: 'DEVOLUCION', remitoRenglonId, cantidad, precioUnitario });

    it('acredita lo pendiente, deja en cero la cuenta de tránsito y reparte la diferencia', async () => {
      const x = await escenario();
      const r = await x.devolver([{ articuloId: x.art.id, cantidad: 3 }]);
      const rr = r.body.renglones[0].id;
      const n = await x.nc([deDev(rr, 3, 120)]);
      expect(n.status).toBe(201);
      expect(n.body.renglones[0]).toMatchObject({ origen: 'DEVOLUCION', remitoRenglonId: rr, articuloId: x.art.id });
      expect((await prisma.remitoRenglon.findUniqueOrThrow({ where: { id: rr } })).cantidadAcreditada.toString()).toBe('3');
      expect(await x.saldoCuenta('1.1.04.002')).toBe('0.00');
      // Se acreditaron 360 por lo que salió a 300: el costo del stock que queda (7 de 7) baja 60
      expect(await x.estado(x.art.id)).toMatchObject({ cantidad: '7', valor: '640' });
      expect(await x.saldoCuenta('1.1.05.001')).toBe('640.00');
      expect((await x.http.get(`/api/compras/devoluciones/${r.body.id}`)).body.situacion).toBe('ACREDITADA');
      expect((await x.http.get(`/api/compras/devoluciones/pendientes-acreditar?terceroId=${x.proveedorId}`)).body).toEqual([]);
      // Ya acreditada: no se puede anular ni cerrar
      expect((await x.http.post(`/api/compras/devoluciones/${r.body.id}/anular`, { motivo: 'X' })).body.message).toBe('La devolución tiene notas de crédito: anúlelas primero');
      expect((await x.http.post(`/api/compras/devoluciones/${r.body.id}/cerrar`, { motivo: 'X' })).status).toBe(400);
    });

    it('con parte del stock ya vendido, la diferencia va en parte al costo de lo vendido', async () => {
      const x = await escenario();
      const r = await x.devolver([{ articuloId: x.art.id, cantidad: 3 }]);
      await x.salida(x.art.id, 5);
      // Quedan 2 de las 3 unidades acreditadas: 2/3 de la diferencia al stock, el resto al costo
      const n = await x.nc([deDev(r.body.renglones[0].id, 3, 120)]);
      expect(n.status).toBe(201);
      expect(await x.saldoCuenta('1.1.04.002')).toBe('0.00');
      expect(await x.estado(x.art.id)).toMatchObject({ cantidad: '2', valor: '160' });
      expect(await x.asiento('STOCK_COMPRA', n.body.id)).toEqual([['1.1.04.002', 'D 60.00'], ['1.1.05.001', 'H 40.00'], ['5.1.01', 'H 20.00']]);
    });

    it('acredita en partes: la última toma el resto exacto; cerrar lo que queda', async () => {
      const x = await escenario();
      await x.inicial(x.art.id, 2, 101);
      // 12 unidades a 100,1666…: la salida de 3 vale 300,50
      const r = await x.devolver([{ articuloId: x.art.id, cantidad: 3 }]);
      expect(r.body.renglones[0].importe).toBe('300.5');
      const rr = r.body.renglones[0].id;
      expect((await x.nc([deDev(rr, 1, 100)])).status).toBe(201);
      const p = await x.http.post(`/api/compras/devoluciones/${r.body.id}/cerrar`, { motivo: 'El resto lo repone' });
      expect(p.status).toBe(201);
      expect(await x.saldoCuenta('1.1.04.002')).toBe('0.00');
    });

    it('valida el tope, el proveedor y la combinación con la casilla', async () => {
      const x = await escenario();
      const r = await x.devolver([{ articuloId: x.art.id, cantidad: 3 }]);
      const rr = r.body.renglones[0].id;
      const tope = await x.nc([deDev(rr, 2, 100), deDev(rr, 2, 100)]);
      expect([tope.status, tope.body.message]).toEqual([400, 'La cantidad a acreditar (4) supera lo pendiente de la devolución (3)']);
      const otro = await prisma.tercero.create({ data: { empresaId: x.empresaId, codigo: 99, razonSocial: 'Otro proveedor', cuit: '30700123452', condicionIva: 'RESPONSABLE_INSCRIPTO', esProveedor: true, diasPago: 30 } });
      const o = await x.nc([deDev(rr, 1, 100)], { terceroId: otro.id });
      expect([o.status, o.body.message]).toEqual([400, 'La devolución es de otro proveedor']);
      const fa = await x.nc([deDev(rr, 1, 100)], { tipo: 'FACTURA' });
      expect(fa.status).toBe(400);
      const casilla = await x.nc([deDev(rr, 1, 100)], { devuelveMercaderia: true, depositoId: x.deposito.id });
      expect([casilla.status, casilla.body.message]).toEqual([400, 'La mercadería ya salió con la devolución al proveedor']);
    });

    it('anular la nota de crédito vuelve lo pendiente y revierte el asiento', async () => {
      const x = await escenario();
      const r = await x.devolver([{ articuloId: x.art.id, cantidad: 3 }]);
      const rr = r.body.renglones[0].id;
      const n = await x.nc([deDev(rr, 3, 120)]);
      const a = await x.http.post(`/api/compras/comprobantes/${n.body.id}/anular`, { motivo: 'Error' });
      expect(a.status).toBe(200);
      expect((await prisma.remitoRenglon.findUniqueOrThrow({ where: { id: rr } })).cantidadAcreditada.toString()).toBe('0');
      expect(await x.saldoCuenta('1.1.04.002')).toBe('300.00');
      expect(await x.estado(x.art.id)).toMatchObject({ cantidad: '7', valor: '700' });
      expect((await x.http.get(`/api/compras/devoluciones/pendientes-acreditar?terceroId=${x.proveedorId}`)).body[0].pendiente).toBe('3');
    });

    it('no se anula la nota de crédito de una devolución cerrada', async () => {
      const x = await escenario();
      const r = await x.devolver([{ articuloId: x.art.id, cantidad: 3 }]);
      const n = await x.nc([deDev(r.body.renglones[0].id, 1, 100)]);
      await x.http.post(`/api/compras/devoluciones/${r.body.id}/cerrar`, { motivo: 'Repone' });
      const a = await x.http.post(`/api/compras/comprobantes/${n.body.id}/anular`, { motivo: 'Error' });
      expect([a.status, a.body.message]).toEqual([400, 'La devolución al proveedor está cerrada: no se puede anular la nota de crédito']);
    });
  });

  describe('casilla Devuelve mercadería', () => {
    it('sale del depósito al costo promedio y reparte la diferencia con lo acreditado', async () => {
      const x = await escenario();
      const n = await x.nc([{ origen: 'DIRECTO', articuloId: x.art.id, cantidad: 2, precioUnitario: 90 }], { devuelveMercaderia: true, depositoId: x.deposito.id });
      expect(n.status).toBe(201);
      expect(n.body.devuelveMercaderia).toBe(true);
      const mov = await prisma.movimientoStock.findFirstOrThrow({ where: { origenId: n.body.id, tipo: 'DEVOLUCION_COMPRA' } });
      expect([mov.cantidad.toString(), mov.costoUnitario.toString()]).toEqual(['-2', '100']);
      // Salió a 200 y se acreditó 180: el costo del stock que queda sube 20
      expect(await x.estado(x.art.id)).toMatchObject({ cantidad: '8', valor: '820' });
      expect(await x.saldoCuenta('1.1.05.001')).toBe('820.00');
      const a = await x.http.post(`/api/compras/comprobantes/${n.body.id}/anular`, { motivo: 'Error' });
      expect(a.status).toBe(200);
      expect(await x.estado(x.art.id)).toMatchObject({ cantidad: '10', valor: '1000' });
      expect(await x.saldoCuenta('1.1.05.001')).toBe('1000.00');
    });

    it('pide el depósito, es solo de notas de crédito y no bloquea por stock', async () => {
      const x = await escenario();
      const sin = await x.nc([{ origen: 'DIRECTO', articuloId: x.art.id, cantidad: 2, precioUnitario: 90 }], { devuelveMercaderia: true });
      expect([sin.status, sin.body.message]).toEqual([400, 'Indique el depósito']);
      const fa = await x.nc([{ origen: 'DIRECTO', articuloId: x.art.id, cantidad: 2, precioUnitario: 90 }], { devuelveMercaderia: true, depositoId: x.deposito.id, tipo: 'FACTURA' });
      expect([fa.status, fa.body.message]).toEqual([400, 'Solo las notas de crédito devuelven mercadería']);
      await x.modo('BLOQUEAR');
      const n = await x.nc([{ origen: 'DIRECTO', articuloId: x.art.id, cantidad: 12, precioUnitario: 100 }], { devuelveMercaderia: true, depositoId: x.deposito.id });
      expect(n.status).toBe(201);
      expect(n.body.advertencias[0]).toContain('Stock insuficiente');
    });
  });
});
