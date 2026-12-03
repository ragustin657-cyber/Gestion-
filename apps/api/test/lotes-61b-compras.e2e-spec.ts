import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, datosCompras, limpiarBase } from './helpers';
import { prepararPedidos } from './helpers-pedidos';

describe('lotes 61b: devolución al proveedor y casilla Devuelve mercadería', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  let numero = 800;
  const escenario = async (control: 'LOTE' | 'SERIE' = 'LOTE') => {
    const e = await prepararPedidos(app, prisma);
    const d = await datosCompras(prisma, e.empresaId);
    const a = await e.articulo();
    await e.http.patch(`/api/articulos/${a.id}`, { controlLote: control });
    if (control === 'LOTE')
      await e.inicial(a.id, 10, 10, { renglones: [{ articuloId: a.id, cantidad: 10, costoUnitario: 10, lotes: [{ codigo: 'ENE', vencimiento: '2027-01-15', cantidad: 4 }, { codigo: 'MAR', vencimiento: '2027-03-01', cantidad: 6 }] }] });
    else await e.inicial(a.id, 2, 100, { renglones: [{ articuloId: a.id, cantidad: 2, costoUnitario: 100, series: ['S1', 'S2'] }] });
    const saldos = async () => {
      const ss = await prisma.saldoLote.findMany({ where: { articuloId: a.id } });
      const lotes = new Map((await prisma.lote.findMany({ where: { articuloId: a.id } })).map((l) => [l.id, l.codigo]));
      return Object.fromEntries(ss.filter((x) => !x.cantidad.isZero()).map((x) => [lotes.get(x.loteId), x.cantidad.toString()]));
    };
    const lote = (codigo: string) => prisma.lote.findFirstOrThrow({ where: { articuloId: a.id, codigo } });
    const devolver = (renglones: Record<string, unknown>[]) => e.http.post('/api/compras/devoluciones', { terceroId: d.proveedorId, puntoVentaId: e.puntoVenta.id, depositoId: e.deposito.id, fecha: '2026-11-05', renglones });
    const nc = (renglon: Record<string, unknown>) => e.http.post('/api/compras/comprobantes', {
      terceroId: d.proveedorId, tipo: 'NOTA_CREDITO', letra: 'A', puntoVenta: 9, numero: ++numero, fechaEmision: '2026-11-06', fechaContable: '2026-11-06', monedaCodigo: 'ARS',
      totalDeclarado: Math.round(Number(renglon.cantidad) * 100 * 121) / 100, aceptoDiferencias: true, devuelveMercaderia: true, depositoId: e.deposito.id,
      renglones: [{ origen: 'DIRECTO', articuloId: a.id, descripcion: 'X', precioUnitario: 100, alicuotaIva: 21, ...renglon }],
    });
    return { ...e, ...d, a, saldos, lote, devolver, nc };
  };

  it('devolución al proveedor: lotes elegidos o propuesta; anular restaura', async () => {
    const x = await escenario();
    const auto = await x.devolver([{ articuloId: x.a.id, cantidad: 5 }]);
    expect(auto.status).toBe(201);
    expect(await x.saldos()).toEqual({ MAR: '5' });
    const mar = await x.lote('MAR');
    const el = await x.devolver([{ articuloId: x.a.id, cantidad: 2, lotes: [{ loteId: mar.id, cantidad: 2 }] }]);
    expect(el.status).toBe(201);
    expect(await x.saldos()).toEqual({ MAR: '3' });
    expect((await x.http.post(`/api/compras/devoluciones/${auto.body.id}/anular`, { motivo: 'X' })).status).toBe(201);
    expect(await x.saldos()).toEqual({ ENE: '4', MAR: '4' });
  });

  it('casilla: lotes elegidos; con el lote corto en BLOQUEAR registra y avisa', async () => {
    const x = await escenario();
    await x.modo('BLOQUEAR');
    const ene = await x.lote('ENE');
    const ok = await x.nc({ cantidad: 2, lotes: [{ loteId: ene.id, cantidad: 2 }] });
    expect(ok.status).toBe(201);
    expect(await x.saldos()).toEqual({ ENE: '2', MAR: '6' });
    const corto = await x.nc({ cantidad: 3, lotes: [{ loteId: ene.id, cantidad: 3 }] });
    expect(corto.status).toBe(201);
    expect(corto.body.advertencias).toContain('El lote ENE de ART-1 quedó negativo: regularícelo con un inventario');
  });

  it('casilla con series: obligatorias; una serie fuera del depósito sale y avisa', async () => {
    const x = await escenario('SERIE');
    const sin = await x.nc({ cantidad: 1 });
    expect([sin.status, sin.body.message]).toEqual([400, 'Indique los números de serie de ART-1']);
    await x.salida(x.a.id, 1, { renglones: [{ articuloId: x.a.id, cantidad: 1, series: ['S1'] }] });
    const fuera = await x.nc({ cantidad: 1, series: ['S1'] });
    expect(fuera.status).toBe(201);
    expect(fuera.body.advertencias.join(' ')).toContain('El número de serie S1 de ART-1 quedó negativo');
  });
});
