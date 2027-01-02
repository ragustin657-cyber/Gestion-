import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, datosCompras, limpiarBase } from './helpers';
import { prepararStock } from './helpers-stock';

/** E169: con costo por depósito, una baja de costo no deja ningún depósito con valor ni promedio negativo. */
describe('costo por depósito: baja de costo mayor que el valor de un depósito (E169)', () => {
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
    const d = await datosCompras(prisma, t.s.empresaId);
    await prisma.articulo.update({ where: { id: d.articuloId }, data: { controlaStock: true } });
    expect((await t.s.http.put('/api/stock/config', { costoPorDeposito: true })).status).toBe(200);
    // A: 10 u a $1 (valor 10); B: 10 u a $20 (valor 200)
    await t.inicial(d.articuloId, 10, 1);
    await t.inicial(d.articuloId, 10, 20, { depositoId: t.deposito2.id });
    let numero = 7000;
    const nc = (importe: number) => t.s.http.post('/api/compras/comprobantes', {
      terceroId: d.proveedorId, tipo: 'NOTA_CREDITO', letra: 'A', puntoVenta: 1, numero: ++numero, fechaEmision: '2026-11-05', fechaContable: '2026-11-05',
      monedaCodigo: 'ARS', totalDeclarado: Math.round(importe * 121) / 100, aceptoDiferencias: true,
      renglones: [{ origen: 'DIRECTO', articuloId: d.articuloId, descripcion: 'Bonificación', cantidad: 1, precioUnitario: importe, alicuotaIva: 21 }],
    });
    const valores = async () => {
      const ss = await prisma.saldoStock.findMany({ where: { articuloId: d.articuloId } });
      return Object.fromEntries(ss.map((x) => [x.depositoId === t.deposito.id ? 'A' : 'B', x.valor.toString()]));
    };
    const total = async () => (await prisma.articulo.findUniqueOrThrow({ where: { id: d.articuloId } })).stockValor.toString();
    return { ...t, ...d, nc, valores, total };
  };

  it('lo que excede el valor del depósito pasa a los otros depósitos', async () => {
    const x = await escenario();
    const r = await x.nc(100);
    expect(r.status).toBe(201);
    expect([await x.valores(), await x.total()]).toEqual([{ A: '0', B: '110' }, '110']);
    // La suma de movimientos por depósito sigue siendo su valor
    const porDep = await prisma.movimientoStock.groupBy({ by: ['depositoId'], where: { articuloId: x.articuloId, depositoId: { not: null } }, _sum: { importe: true } });
    expect(Object.fromEntries(porDep.map((p) => [p.depositoId === x.deposito.id ? 'A' : 'B', p._sum.importe!.toString()]))).toEqual({ A: '0', B: '110' });
  });

  it('una baja que entra en todos los depósitos se reparte por cantidad, como antes', async () => {
    const x = await escenario();
    expect((await x.nc(10)).status).toBe(201);
    expect(await x.valores()).toEqual({ A: '5', B: '195' });
  });

  it('una baja mayor que todo el valor deja los depósitos en cero y el resto va al costo de lo vendido', async () => {
    const x = await escenario();
    expect((await x.nc(500)).status).toBe(201);
    expect([await x.valores(), await x.total()]).toEqual([{ A: '0', B: '0' }, '0']);
  });
});
