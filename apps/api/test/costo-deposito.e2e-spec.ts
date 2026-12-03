import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, ocAprobada } from './helpers';
import { prepararStock } from './helpers-stock';

describe('costo por depósito (E62)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const t = await prepararStock(app, prisma);
    const a = await t.articulo();
    const encender = (si = true) => t.s.http.put('/api/stock/config', { costoPorDeposito: si });
    const valores = async () => {
      const ss = await prisma.saldoStock.findMany({ where: { articuloId: a.id } });
      return Object.fromEntries(ss.map((x) => [x.depositoId === t.deposito.id ? 'A' : 'B', x.valor.toString()]));
    };
    const sumaMovimientos = async (depositoId: string | null) =>
      (await prisma.movimientoStock.aggregate({ where: { articuloId: a.id, depositoId }, _sum: { importe: true } }))._sum.importe?.toString() ?? '0';
    const invariante = async () => {
      const art = await prisma.articulo.findUniqueOrThrow({ where: { id: a.id } });
      const ss = await prisma.saldoStock.findMany({ where: { articuloId: a.id } });
      expect(ss.reduce((s, x) => s + Number(x.valor), 0).toFixed(2)).toBe(Number(art.stockValor).toFixed(2));
    };
    return { ...t, a, encender, valores, sumaMovimientos, invariante };
  };

  describe('configuración', () => {
    it('apagada por defecto; al encender valúa cada depósito al promedio y reclasifica en cero', async () => {
      const x = await escenario();
      expect((await x.s.http.get('/api/stock/config')).body).toMatchObject({ costoPorDeposito: false });
      await x.inicial(x.a.id, 10, 10);
      await x.inicial(x.a.id, 5, 13, { depositoId: x.deposito2.id });
      // Promedio general: 165 / 15 = 11
      expect(await x.estado(x.a.id)).toMatchObject({ cantidad: '15', valor: '165', promedio: '11' });
      const r = await x.encender();
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ costoPorDeposito: true });
      expect(await x.valores()).toEqual({ A: '110', B: '55' });
      await x.invariante();
      // La suma de movimientos por depósito coincide con el valor del depósito; los sin depósito suman cero
      expect(await x.sumaMovimientos(x.deposito.id)).toBe('110');
      expect(await x.sumaMovimientos(x.deposito2.id)).toBe('55');
      expect(await x.sumaMovimientos(null)).toBe('0');
      expect(await prisma.asiento.count({ where: { origenTipo: 'COSTO_POR_DEPOSITO' } })).toBe(0);
    });

    it('el resto del redondeo va al depósito de mayor cantidad; apagar y volver a encender reinicializa', async () => {
      const x = await escenario();
      await x.inicial(x.a.id, 2, 10);
      await x.inicial(x.a.id, 1, 10.01, { depositoId: x.deposito2.id });
      // 3 unidades por 30,01: promedio 10,003333
      await x.encender();
      expect(await x.valores()).toEqual({ A: '20.01', B: '10' });
      await x.invariante();
      await x.encender(false);
      expect((await x.s.http.get('/api/stock/config')).body).toMatchObject({ costoPorDeposito: false });
      await x.encender();
      expect(await x.valores()).toEqual({ A: '20.01', B: '10' });
      expect(await x.sumaMovimientos(null)).toBe('0');
    });
  });
  describe('motor', () => {
    const conDosCostos = async () => {
      const x = await escenario();
      await x.encender();
      await x.inicial(x.a.id, 10, 10);
      await x.inicial(x.a.id, 10, 20, { depositoId: x.deposito2.id });
      return x;
    };
    const movs = (origenId: string) => prisma.movimientoStock.findMany({ where: { origenId }, orderBy: { creadoEn: 'asc' } });

    it('cada depósito sale a su promedio y el general es el total sobre la cantidad', async () => {
      const x = await conDosCostos();
      expect(await x.valores()).toEqual({ A: '100', B: '200' });
      expect(await x.estado(x.a.id)).toMatchObject({ cantidad: '20', valor: '300', promedio: '15' });
      const sa = await x.salida(x.a.id, 2);
      expect((await movs(sa.body.id))[0].importe.toString()).toBe('-20');
      const sb = await x.salida(x.a.id, 2, { depositoId: x.deposito2.id });
      expect((await movs(sb.body.id))[0].importe.toString()).toBe('-40');
      expect(await x.valores()).toEqual({ A: '80', B: '160' });
      await x.invariante();
    });

    it('la transferencia lleva el costo del origen y recalcula el destino', async () => {
      const x = await conDosCostos();
      await x.documento({ tipo: 'TRANSFERENCIA', depositoId: x.deposito2.id, depositoDestinoId: x.deposito.id, renglones: [{ articuloId: x.a.id, cantidad: 5 }] });
      expect(await x.valores()).toEqual({ A: '200', B: '100' });
      // A: 15 unidades por 200 → sale a 13,33
      const sa = await x.salida(x.a.id, 3);
      expect((await movs(sa.body.id))[0].importe.toString()).toBe('-40');
      await x.invariante();
    });

    it('la salida que agota el depósito lo deja en cero y la entrada que cubre un negativo lo regulariza', async () => {
      const x = await conDosCostos();
      await x.modo('AVISAR');
      await x.salida(x.a.id, 12);
      // A quedó en −2 con valor −20 (2 al promedio de A)
      expect(await x.valores()).toMatchObject({ A: '-20' });
      await x.inicial(x.a.id, 5, 30);
      // Cubre el negativo: A queda en 3 a 30 = 90
      expect(await x.valores()).toMatchObject({ A: '90' });
      await x.invariante();
      await x.salida(x.a.id, 3);
      expect(await x.valores()).toMatchObject({ A: '0' });
      await x.invariante();
    });

    it('la diferencia de precio de una compra se reparte entre los depósitos y su anulación la revierte', async () => {
      const x = await conDosCostos();
      const prov = await prisma.tercero.create({ data: { empresaId: x.s.empresaId, codigo: 77, razonSocial: 'Proveedor X', cuit: '30700123452', condicionIva: 'RESPONSABLE_INSCRIPTO', esProveedor: true, diasPago: 30 } });
      const d = { proveedorId: prov.id, articuloId: x.a.id };
      // A: 10 a 10 + 30 recibidas a 10 = 40 por 400; B: 10 por 200
      const oc = await ocAprobada(x.s.http, prisma, x.s.empresaId, d, 30, 10);
      const ir = await x.s.http.post('/api/compras/recepciones', { terceroId: d.proveedorId, fecha: '2026-11-05', depositoId: x.deposito.id, remitoNumero: '0001-00009999', renglones: [{ ordenCompraRenglonId: oc.renglones[0].id, cantidad: 30 }] });
      expect(ir.status).toBe(201);
      // Factura a 13: 90 de diferencia, repartida por cantidad (A 40, B 10 → 72 / 18)
      const f = await x.s.http.post('/api/compras/comprobantes', {
        terceroId: d.proveedorId, tipo: 'FACTURA', letra: 'A', puntoVenta: 1, numero: 4444, fechaEmision: '2026-11-05', fechaContable: '2026-11-05', monedaCodigo: 'ARS',
        totalDeclarado: 471.9, aceptoDiferencias: true, renglones: [{ origen: 'RECEPCION', informeRecepcionRenglonId: ir.body.renglones[0].id, descripcion: 'X', cantidad: 30, precioUnitario: 13, alicuotaIva: 21 }],
      });
      expect(f.status).toBe(201);
      const ajustes = await prisma.movimientoStock.findMany({ where: { origenId: f.body.id, tipo: 'AJUSTE_COSTO' } });
      expect(ajustes.map((m) => [m.depositoId === x.deposito.id ? 'A' : 'B', m.importe.toString()]).sort()).toEqual([['A', '72'], ['B', '18']]);
      const ss = await prisma.saldoStock.findMany({ where: { articuloId: d.articuloId } });
      expect(ss.map((s) => [s.depositoId === x.deposito.id ? 'A' : 'B', s.valor.toString()]).sort()).toEqual([['A', '472'], ['B', '218']]);
      await x.s.http.post(`/api/compras/comprobantes/${f.body.id}/anular`, { motivo: 'X' });
      const ss2 = await prisma.saldoStock.findMany({ where: { articuloId: d.articuloId } });
      expect(ss2.map((s) => [s.depositoId === x.deposito.id ? 'A' : 'B', s.valor.toString()]).sort()).toEqual([['A', '400'], ['B', '200']]);
    });

    it('el sobrante de inventario entra al promedio del depósito', async () => {
      const x = await conDosCostos();
      const inv = await x.documento({ tipo: 'INVENTARIO', depositoId: x.deposito2.id, renglones: [{ articuloId: x.a.id, cantidadContada: 11 }] });
      expect(inv.status).toBe(201);
      expect((await movs(inv.body.id))[0].importe.toString()).toBe('20');
      await x.invariante();
    });

    it('con la casilla apagada vuelve al promedio general', async () => {
      const x = await conDosCostos();
      await x.encender(false);
      const sa = await x.salida(x.a.id, 2);
      expect((await movs(sa.body.id))[0].importe.toString()).toBe('-30');
    });
  });
  describe('consultas', () => {
    it('existencias, kardex y valuación por depósito', async () => {
      const x = await escenario();
      await x.encender();
      await x.inicial(x.a.id, 10, 10);
      await x.inicial(x.a.id, 10, 20, { depositoId: x.deposito2.id });
      await x.salida(x.a.id, 2);
      const ex = await x.s.http.get(`/api/stock/existencias?articuloId=${x.a.id}`);
      const deps = ex.body.filas[0].depositos.map((d: { nombre: string; valor: string; costoPromedio: string }) => [d.nombre, d.valor, d.costoPromedio]);
      expect(deps).toEqual([['Central', '80.00', '10'], ['Sucursal', '200.00', '20']]);
      const exA = await x.s.http.get(`/api/stock/existencias?articuloId=${x.a.id}&depositoId=${x.deposito2.id}`);
      expect(exA.body.filas[0]).toMatchObject({ cantidad: '10', valor: '200.00', costoPromedio: '20' });
      const k = await x.s.http.get(`/api/stock/kardex?articuloId=${x.a.id}&depositoId=${x.deposito.id}`);
      expect(k.body.movimientos.map((m: { saldoValor: string | null }) => m.saldoValor)).toEqual(['100.00', '80.00']);
      const v = await x.s.http.get('/api/stock/valuacion?fecha=2026-11-30');
      expect(v.body.depositos).toEqual([{ depositoId: x.deposito.id, deposito: 'Central', valor: '80.00' }, { depositoId: x.deposito2.id, deposito: 'Sucursal', valor: '200.00' }]);
    });

    it('con la casilla apagada, existencias y kardex como hoy', async () => {
      const x = await escenario();
      await x.inicial(x.a.id, 10, 10);
      const k = await x.s.http.get(`/api/stock/kardex?articuloId=${x.a.id}&depositoId=${x.deposito.id}`);
      expect(k.body.movimientos[0].saldoValor).toBeNull();
      const ex = await x.s.http.get(`/api/stock/existencias?articuloId=${x.a.id}`);
      expect(ex.body.filas[0].depositos[0].valor).toBeNull();
    });

    it('E64 §12: la apertura por depósito de la valuación solo con la casilla encendida', async () => {
      const x = await escenario();
      await x.inicial(x.a.id, 10, 10);
      expect((await x.s.http.get('/api/stock/valuacion?fecha=2026-11-30')).body.depositos).toEqual([]);
      await x.encender();
      const v = (await x.s.http.get('/api/stock/valuacion?fecha=2026-11-30')).body;
      expect(v.depositos.map((d: { valor: string }) => d.valor)).toEqual(['100.00']);
    });
  });
  describe('revisión E62', () => {
    it('un ajuste que vuelve a un depósito sin stock va al costo de lo vendido (no queda valor sin cantidad)', async () => {
      const x = await escenario();
      await x.encender();
      const prov = await prisma.tercero.create({ data: { empresaId: x.s.empresaId, codigo: 78, razonSocial: 'Proveedor Y', cuit: '30700123452', condicionIva: 'RESPONSABLE_INSCRIPTO', esProveedor: true, diasPago: 30 } });
      const d = { proveedorId: prov.id, articuloId: x.a.id };
      const oc = await ocAprobada(x.s.http, prisma, x.s.empresaId, d, 10, 10);
      const ir = await x.s.http.post('/api/compras/recepciones', { terceroId: d.proveedorId, fecha: '2026-11-05', depositoId: x.deposito.id, remitoNumero: '0001-00008888', renglones: [{ ordenCompraRenglonId: oc.renglones[0].id, cantidad: 10 }] });
      const f = await x.s.http.post('/api/compras/comprobantes', {
        terceroId: d.proveedorId, tipo: 'FACTURA', letra: 'A', puntoVenta: 1, numero: 5555, fechaEmision: '2026-11-05', fechaContable: '2026-11-05', monedaCodigo: 'ARS',
        totalDeclarado: 157.3, aceptoDiferencias: true, renglones: [{ origen: 'RECEPCION', informeRecepcionRenglonId: ir.body.renglones[0].id, descripcion: 'X', cantidad: 10, precioUnitario: 13, alicuotaIva: 21 }],
      });
      expect(f.status).toBe(201);
      await x.salida(x.a.id, 10);
      expect(await x.valores()).toEqual({ A: '0' });
      await x.s.http.post(`/api/compras/comprobantes/${f.body.id}/anular`, { motivo: 'X' });
      expect(await x.valores()).toEqual({ A: '0' });
      expect(await x.estado(x.a.id)).toMatchObject({ cantidad: '0', valor: '0' });
    });

    it('encender con salidas simultáneas no descuadra la suma por depósito', async () => {
      const x = await escenario();
      await x.inicial(x.a.id, 50, 10);
      await x.inicial(x.a.id, 50, 20, { depositoId: x.deposito2.id });
      await Promise.all([x.encender(), ...Array.from({ length: 6 }, (_, i) => x.salida(x.a.id, 1, i % 2 ? { depositoId: x.deposito2.id } : {}))]);
      await x.invariante();
    });
  });
});
