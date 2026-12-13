import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, otroUsuario } from './helpers';
import { escenarioInformes } from './helpers-informes';

describe('E81: tableros configurables', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const tarjetas = [{ tipo: 'ventas' }, { tipo: 'disponibilidades' }];

  it('alta, predeterminado único, validaciones y tableros de cada usuario', async () => {
    const e = await escenarioInformes(app, prisma);
    const a = (await e.http.post('/api/informes/tableros', { nombre: 'Caja', predeterminado: true, componentes: tarjetas })).body;
    expect(a).toMatchObject({ nombre: 'Caja', predeterminado: true, componentes: tarjetas });
    const b = (await e.http.post('/api/informes/tableros', { nombre: 'Comercial', predeterminado: true, componentes: [{ tipo: 'topClientes' }] })).body;
    const lista = (await e.http.get('/api/informes/tableros')).body as { id: string; predeterminado: boolean }[];
    expect(lista.find((t) => t.id === a.id)!.predeterminado).toBe(false);
    expect(lista.find((t) => t.id === b.id)!.predeterminado).toBe(true);
    const vacio = await e.http.post('/api/informes/tableros', { nombre: 'X', componentes: [] });
    expect(JSON.stringify(vacio.body)).toContain('Elija entre 1 y 20 componentes');
    const malo = await e.http.post('/api/informes/tableros', { nombre: 'X', componentes: [{ tipo: 'clima' }] });
    expect(JSON.stringify(malo.body)).toContain('Componente inválido');
    const sinCuenta = await e.http.post('/api/informes/tableros', { nombre: 'X', componentes: [{ tipo: 'saldoCuenta' }] });
    expect(JSON.stringify(sinCuenta.body)).toContain('Elija la cuenta contable');
    const cuentaAjena = await e.http.post('/api/informes/tableros', { nombre: 'X', componentes: [{ tipo: 'saldoCuenta', cuentaContableId: '00000000-0000-4000-8000-000000000000' }] });
    expect(cuentaAjena.body.message).toBe('Cuenta contable inexistente');
    for (let i = 0; i < 8; i++) await e.http.post('/api/informes/tableros', { nombre: `T${i}`, componentes: tarjetas });
    const once = await e.http.post('/api/informes/tableros', { nombre: 'Once', componentes: tarjetas });
    expect([once.status, once.body.message]).toEqual([400, 'Puede tener hasta 10 tableros']);
    // Otro usuario no ve ni edita los tableros ajenos
    const otro = await otroUsuario(app, prisma, e.empresaId, ['informes.ver']);
    expect((await otro.http.get('/api/informes/tableros')).body).toHaveLength(0);
    expect((await otro.http.put(`/api/informes/tableros/${a.id}`, { nombre: 'Mío', componentes: tarjetas })).status).toBe(404);
    expect((await otro.http.delete(`/api/informes/tableros/${a.id}`)).status).toBe(404);
    expect((await e.http.delete(`/api/informes/tableros/${a.id}`)).status).toBe(200);
  });

  it('indicadores: disponibilidades y saldo de un rubro, con permisos y en dólares', async () => {
    const e = await escenarioInformes(app, prisma);
    await e.cobro(1000, '2026-11-05');
    const ventas = await prisma.cuentaContable.findFirstOrThrow({ where: { empresaId: e.empresaId, codigo: '4' } });
    const r = (await e.http.get(`/api/informes/indicadores?hasta=2026-11-30&disponibilidades=true&cuentas=${ventas.id}`)).body;
    expect(r.moneda).toBe('ARS');
    expect(Number(r.disponibilidades)).toBeGreaterThanOrEqual(1000);
    // Saldo del rubro 4 (resultados positivos): haber − debe de sus subcuentas en el ejercicio
    const filas = await prisma.$queryRaw<{ s: string }[]>`
      SELECT COALESCE(SUM(r."haber" - r."debe"), 0)::text AS s FROM "AsientoRenglon" r
      JOIN "Asiento" a ON a."id" = r."asientoId" JOIN "CuentaContable" c ON c."id" = r."cuentaContableId"
      WHERE a."empresaId" = ${e.empresaId}::uuid AND a."fecha" <= '2026-11-30' AND (c."codigo" = '4' OR c."codigo" LIKE '4.%')`;
    expect(r.cuentas).toEqual([{ id: ventas.id, codigo: '4', nombre: ventas.nombre, saldo: Number(filas[0].s).toFixed(2) }]);
    expect(Number(r.cuentas[0].saldo)).toBeGreaterThan(0);
    await e.cotizacionUsd('2026-11-01', 100);
    const usd = (await e.http.get(`/api/informes/indicadores?hasta=2026-11-30&disponibilidades=true&cuentas=${ventas.id}&moneda=USD`)).body;
    expect(usd.disponibilidades).toBe((Number(r.disponibilidades) / 100).toFixed(2));
    expect(usd.cuentas[0].saldo).toBe((Number(r.cuentas[0].saldo) / 100).toFixed(2));
    // Sin permisos de tesorería ni de plan de cuentas: null
    const lector = await otroUsuario(app, prisma, e.empresaId, ['informes.ver']);
    const l = (await lector.http.get(`/api/informes/indicadores?hasta=2026-11-30&disponibilidades=true&cuentas=${ventas.id}`)).body;
    expect([l.disponibilidades, l.cuentas]).toEqual([null, null]);
    // Sin ejercicio que contenga la fecha: saldo null
    const lejos = (await e.http.get(`/api/informes/indicadores?hasta=2030-01-31&cuentas=${ventas.id}`)).body;
    expect(lejos.cuentas[0].saldo).toBeNull();
  });

  it('revisión E81: el saldo de cuenta excluye los asientos de cierre y un id inválido da 400', async () => {
    const e = await escenarioInformes(app, prisma);
    const rubro = await prisma.cuentaContable.findFirstOrThrow({ where: { empresaId: e.empresaId, codigo: '4' } });
    const antes = (await e.http.get(`/api/informes/indicadores?hasta=2026-11-30&cuentas=${rubro.id}`)).body.cuentas[0].saldo;
    expect(Number(antes)).toBeGreaterThan(0);
    // Un asiento de cierre que cancela una cuenta del rubro no cambia el saldo mostrado
    const imputable = await prisma.cuentaContable.findFirstOrThrow({ where: { empresaId: e.empresaId, codigo: { startsWith: '4.' }, imputable: true } });
    const ej = await prisma.ejercicio.findFirstOrThrow({ where: { empresaId: e.empresaId, desde: { lte: new Date('2026-11-30T00:00:00Z') }, hasta: { gte: new Date('2026-11-30T00:00:00Z') } } });
    const ultimo = await prisma.asiento.aggregate({ where: { empresaId: e.empresaId }, _max: { numero: true } });
    await prisma.asiento.create({ data: {
      empresaId: e.empresaId, numero: (ultimo._max.numero ?? 0) + 1, fecha: new Date('2026-11-30T00:00:00Z'), descripcion: 'Cierre', origenTipo: 'CIERRE', origenId: ej.id, creadoPor: 'test', tipo: 'CIERRE', ejercicioId: ej.id,
      renglones: { create: [{ empresaId: e.empresaId, cuentaContableId: imputable.id, debe: 12345 }, { empresaId: e.empresaId, cuentaContableId: imputable.id, haber: 0 }] },
    } });
    expect((await e.http.get(`/api/informes/indicadores?hasta=2026-11-30&cuentas=${rubro.id}`)).body.cuentas[0].saldo).toBe(antes);
    const mal = await e.http.get('/api/informes/indicadores?hasta=2026-11-30&cuentas=no-es-uuid');
    expect([mal.status, mal.body.message]).toEqual([400, 'Cuenta contable inexistente']);
  });
});
