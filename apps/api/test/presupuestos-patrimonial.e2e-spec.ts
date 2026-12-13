import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, otroUsuario } from './helpers';
import { prepararPresupuestos } from './helpers-presupuestos';

describe('presupuesto patrimonial, financiero y aprobación (entrega 77)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('líneas patrimoniales con variaciones negativas; las de resultados no admiten negativos', async () => {
    const e = await prepararPresupuestos(app, prisma);
    const p = await e.crear('Integral');
    const banco = await e.linea(p.id, '1.1.01.002', { '2026-01': 1000000, '2026-04': -1200000 });
    expect(banco.status).toBe(200);
    const fila = banco.body.lineas.find((l: { codigo: string }) => l.codigo === '1.1.01.002');
    expect(fila).toMatchObject({ tipo: 'ACTIVO', total: '-200000.00' });
    expect(banco.body.totales.resultado).toBe('0.00');
    const neg = await e.linea(p.id, '4.1.01', { '2026-02': -5 });
    expect(neg.status).toBe(400);
    expect(neg.body.message).toBe('La cuenta 4.1.01 no admite importes negativos');
  });

  it('balance presupuestado: saldos, real, resultado y control', async () => {
    const e = await prepararPresupuestos(app, prisma);
    const p = await e.crear('Integral');
    await e.linea(p.id, '1.1.01.002', { '2026-01': 1000000 });
    await e.linea(p.id, '3.1.01', { '2026-01': 1000000 });
    await e.linea(p.id, '4.1.01', { '2026-02': 300000 });
    await e.linea(p.id, '1.1.02.001', { '2026-02': 300000 });
    await e.asiento('2026-01-10', [['1.1.01.002', 900000, 0], ['3.1.01', 0, 900000]]);
    const b = await e.http.get(`/api/presupuestos/${p.id}/balance?mes=2026-03`);
    expect(b.status).toBe(200);
    expect(b.body.mes).toBe('2026-03');
    const banco = b.body.activo.filas.find((f: { codigo: string }) => f.codigo === '1.1.01.002');
    expect(banco).toMatchObject({ inicial: '0.00', variacion: '1000000.00', presupuestado: '1000000.00', real: '900000.00', desvio: '-100000.00' });
    expect(b.body.activo.total).toMatchObject({ presupuestado: '1300000.00', real: '900000.00' });
    expect(b.body.patrimonioNeto.total.presupuestado).toBe('1000000.00');
    expect(b.body.resultado).toBe('300000.00');
    expect(b.body.control).toBe('0.00');
    // Un gasto sin contrapartida patrimonial descuadra el balance
    await e.linea(p.id, '5.2.01', { '2026-03': 50000 });
    const d = (await e.http.get(`/api/presupuestos/${p.id}/balance?mes=2026-03`)).body;
    expect(d.control).toBe('50000.00');
    expect(d.avisos).toEqual(['El presupuesto patrimonial no cierra con el de resultados: diferencia 50000.00']);
    expect((await e.http.get(`/api/presupuestos/${p.id}/balance?mes=2027-03`)).status).toBe(400);
  });

  it('presupuesto financiero: saldo de disponibilidades por mes y aviso de saldo negativo', async () => {
    const e = await prepararPresupuestos(app, prisma);
    const p = await e.crear('Integral');
    await e.linea(p.id, '1.1.01.002', { '2026-01': 1000000, '2026-04': -1200000 });
    await e.linea(p.id, '1.1.01.001', { '2026-02': 50000 });
    await e.asiento('2026-01-10', [['1.1.01.002', 900000, 0], ['3.1.01', 0, 900000]]);
    const f = await e.http.get(`/api/presupuestos/${p.id}/financiero`);
    expect(f.status).toBe(200);
    expect(f.body.meses).toHaveLength(12);
    expect(f.body.meses[0]).toMatchObject({ mes: '2026-01', inicial: '0.00', variacion: '1000000.00', final: '1000000.00', real: '900000.00', desvio: '-100000.00' });
    expect(f.body.meses[1]).toMatchObject({ mes: '2026-02', inicial: '1000000.00', final: '1050000.00' });
    expect(f.body.meses[3]).toMatchObject({ mes: '2026-04', final: '-150000.00' });
    expect(f.body.avisos).toContain('Saldo presupuestado negativo en 04/2026');
    expect((await e.http.get(`/api/presupuestos/${p.id}/financiero?rubroEfectivo=9.9`)).body.message).toBe('Rubro de efectivo inexistente');
  });

  it('circuito de aprobación con segregación, bloqueo de edición y vigente solo aprobado', async () => {
    const e = await prepararPresupuestos(app, prisma);
    const p = await e.crear('Anual');
    await e.linea(p.id, '4.1.01', { '2026-01': 1000 });
    expect((await e.http.post(`/api/presupuestos/${p.id}/vigente`)).body.message).toBe('Solo un presupuesto aprobado puede ser vigente');
    expect((await e.http.post(`/api/presupuestos/${p.id}/aprobar`)).body.message).toBe('El presupuesto no está presentado');
    const pres = await e.http.post(`/api/presupuestos/${p.id}/presentar`);
    expect(pres.status).toBe(200);
    expect(pres.body.estado).toBe('PRESENTADO');
    expect((await e.linea(p.id, '4.1.01', { '2026-01': 2000 })).body.message).toBe('Solo se modifican presupuestos en borrador');
    expect((await e.http.delete(`/api/presupuestos/${p.id}`)).body.message).toBe('Solo se eliminan presupuestos en borrador');
    expect((await e.http.post(`/api/presupuestos/${p.id}/aprobar`)).body.message).toBe('No puede aprobar un presupuesto que presentó');
    const aprobador = await otroUsuario(app, prisma, e.empresaId, ['presupuesto.ver', 'presupuesto.aprobar']);
    const editor = await otroUsuario(app, prisma, e.empresaId, ['presupuesto.ver', 'presupuesto.editar']);
    expect((await editor.http.post(`/api/presupuestos/${p.id}/aprobar`)).status).toBe(403);
    const rech = await aprobador.http.post(`/api/presupuestos/${p.id}/rechazar`, { motivo: 'Ventas muy optimistas' });
    expect(rech.body).toMatchObject({ estado: 'RECHAZADO', motivoRechazo: 'Ventas muy optimistas' });
    expect((await e.linea(p.id, '4.1.01', { '2026-01': 800 })).status).toBe(200);
    await e.http.post(`/api/presupuestos/${p.id}/presentar`);
    const apr = await aprobador.http.post(`/api/presupuestos/${p.id}/aprobar`);
    expect(apr.body).toMatchObject({ estado: 'APROBADO', motivoRechazo: null });
    expect((await e.http.post(`/api/presupuestos/${p.id}/vigente`)).status).toBe(201);
    expect((await e.linea(p.id, '4.1.01', { '2026-01': 900 })).status).toBe(400);
    const lista = (await e.http.get('/api/presupuestos')).body;
    expect(lista[0]).toMatchObject({ estado: 'APROBADO', vigente: true });
    const re = await aprobador.http.post(`/api/presupuestos/${p.id}/reabrir`, { motivo: 'Cambio de precios' });
    expect(re.body).toMatchObject({ estado: 'BORRADOR', vigente: false });
    expect(await prisma.auditoria.count({ where: { entidad: 'Presupuesto', entidadId: p.id } })).toBeGreaterThanOrEqual(5);
  });
});
