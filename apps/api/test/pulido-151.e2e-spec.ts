import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

/** E151: alcance de sucursal en la propuesta de costo financiero y liquidaciones con cupones de dos sucursales. */
describe('tarjetas: alcance de sucursal en propuesta y liquidaciones (E151)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const t = await prepararTesoreria(app, prisma, ['tesoreria.ver', 'tesoreria.operar', 'tesoreria.tarjetas']);
    const visa = (await t.http.post('/api/tesoreria/tarjetas', { nombre: 'Visa crédito', tipo: 'CREDITO', cuentaBancariaId: t.ars.id })).body as { id: string };
    expect((await t.http.put(`/api/tesoreria/tarjetas/${visa.id}`, { nombre: 'Visa crédito', tipo: 'CREDITO', cuentaBancariaId: t.ars.id, planesCuotas: [{ cuotas: 3, tasa: 5 }] })).status).toBe(200);
    const cobrar = async (http: typeof t.http, cajaId: string, numero: string) => {
      const r = await http.post('/api/tesoreria/ingresos', { fecha: '2026-11-05', cajaId, origen: 'CLIENTE', terceroId: t.clienteId, concepto: 'Cobranza', cupones: [{ tarjetaId: visa.id, numero, cuotas: 3, importe: 10000 }] });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      return (await prisma.cuponTarjeta.findFirstOrThrow({ where: { tarjetaId: visa.id, numero } })).id;
    };
    const cen = await cobrar(t.http, t.cajaCen.id, 'C1');
    const ros = await cobrar(t.rosario, t.cajaRos.id, 'R1');
    return { ...t, visa, cen, ros };
  };
  const PROP = '/api/tesoreria/liquidaciones-tarjeta/propuesta';

  it('la propuesta de costo financiero de un usuario de sucursal no incluye cupones de otra', async () => {
    const x = await escenario();
    const propio = await x.rosario.get(PROP).query({ cuponIds: x.ros });
    expect([propio.status, propio.body]).toEqual([200, { costoFinanciero: '500.00', ivaCostoFinanciero: '52.50' }]);
    const ajeno = await x.rosario.get(PROP).query({ cuponIds: [x.ros, x.cen].join(',') });
    expect([ajeno.status, ajeno.body.message]).toEqual([404, 'Cupón inexistente']);
    // Sin alcance de sucursal, suma los dos
    expect((await x.http.get(PROP).query({ cuponIds: [x.ros, x.cen].join(',') })).body).toEqual({ costoFinanciero: '1000.00', ivaCostoFinanciero: '105.00' });
  });

  it('un usuario sin alcance liquida cupones de dos sucursales; el de una sucursal no la ve ni puede armarla', async () => {
    const x = await escenario();
    const datos = { tarjetaId: x.visa.id, fecha: '2026-11-06', arancel: 0, ivaArancel: 0, impuestos: [], neto: 20000 };
    const no = await x.rosario.post('/api/tesoreria/liquidaciones-tarjeta', { ...datos, cuponIds: [x.ros, x.cen] });
    expect([no.status, no.body.message]).toEqual([400, 'El cupón C1 no pertenece a su sucursal']);
    const l = await x.http.post('/api/tesoreria/liquidaciones-tarjeta', { ...datos, cuponIds: [x.ros, x.cen] });
    expect(l.status).toBe(201);
    const ids = (r: { body: unknown }) => ((r.body as { items?: { id: string }[] }).items ?? (r.body as { id: string }[])).map((y) => y.id);
    expect(ids(await x.http.get('/api/tesoreria/liquidaciones-tarjeta'))).toContain(l.body.id);
    expect(ids(await x.rosario.get('/api/tesoreria/liquidaciones-tarjeta'))).not.toContain(l.body.id);
    expect((await x.rosario.get(`/api/tesoreria/liquidaciones-tarjeta/${l.body.id}`)).status).toBe(404);
    expect((await prisma.cuponTarjeta.findMany({ where: { id: { in: [x.ros, x.cen] } } })).map((c) => c.liquidacionId)).toEqual([l.body.id, l.body.id]);
  });
});
