import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { FORMATO_EJEMPLO } from '../src/pagos/lotes/formato-pago';
import { crearApp, facturaPendiente, fijarTramos, limpiarBase, otroUsuario } from './helpers';
import { prepararPagos } from './helpers-pagos';

describe('aprobación multinivel de órdenes de pago (E68)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  /** Tesorero y gerente con su rol; tramo de OP desde 0 con los dos niveles. */
  async function preparar() {
    const p = await prepararPagos(app, prisma);
    const u = {
      tesorero: await otroUsuario(app, prisma, p.empresaId, ['op.ver', 'op.aprobar']),
      gerente: await otroUsuario(app, prisma, p.empresaId, ['op.ver', 'op.aprobar']),
    };
    const rol = async (k: keyof typeof u) => (await prisma.usuarioEmpresa.findFirstOrThrow({ where: { usuarioId: u[k].usuario.id } })).rolId;
    await fijarTramos(prisma, p.empresaId, 'OP', [{ desde: 0, niveles: [{ nombre: 'Tesorero', rolIds: [await rol('tesorero')] }, { nombre: 'Gerente', rolIds: [await rol('gerente')] }] }]);
    const nueva = async () => {
      const f = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000 });
      const b = (await p.http.post('/api/pagos/ordenes', { terceroId: p.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: f.movimientoId, importe: 1210 }] })).body;
      return (await p.http.post(`/api/pagos/ordenes/${b.id}/confirmar`, { version: b.version })).body;
    };
    const firmar = (k: keyof typeof u, op: { id: string; version: number }) => u[k].http.post(`/api/pagos/ordenes/${op.id}/aprobar`, { version: op.version });
    return { ...p, u, nueva, firmar };
  }

  it('E68: OP con tramo de 2 niveles — firman en orden y queda APROBADA', async () => {
    const { nueva, firmar, u } = await preparar();
    const op = await nueva();
    expect(op).toMatchObject({ estado: 'PENDIENTE_APROBACION', nivelActual: 0 });
    const r1 = await firmar('tesorero', op);
    expect(r1.status).toBe(200);
    expect(r1.body).toMatchObject({ estado: 'PENDIENTE_APROBACION', nivelActual: 1 });
    expect((await firmar('tesorero', r1.body)).status).toBe(403);
    const r2 = await firmar('gerente', r1.body);
    expect(r2.body).toMatchObject({ estado: 'APROBADA', aprobadoPor: u.gerente.usuario.id, nivelActual: -1 });
  });

  it('E68: OP con firmas pendientes no entra en un lote de pago masivo', async () => {
    const p = await preparar();
    await p.http.put(`/api/tesoreria/formatos-pago/${p.ars.id}`, FORMATO_EJEMPLO);
    await prisma.tercero.update({ where: { id: p.proveedorId }, data: { cbu: '2850590940090418135201' } });
    const op = (await p.firmar('tesorero', await p.nueva())).body;
    const r = await p.http.post('/api/pagos/lotes', { cuentaBancariaId: p.ars.id, fechaPago: '2026-11-20', ordenes: [{ id: op.id, version: op.version }] });
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(/no está aprobada/);
  });

  it('E68: rechazar una OP en el nivel 2 vuelve a BORRADOR sin firmas', async () => {
    const { nueva, firmar, u } = await preparar();
    const op = (await firmar('tesorero', await nueva())).body;
    const r = await u.gerente.http.post(`/api/pagos/ordenes/${op.id}/rechazar`, { version: op.version, motivo: 'Esperar' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ estado: 'BORRADOR', motivoRechazo: 'Esperar', circuito: null });
  });

  it('E68: paraMi de OP', async () => {
    const { nueva, firmar, u } = await preparar();
    const a = await nueva();
    const b = await nueva();
    await firmar('tesorero', b);
    const t = (await u.tesorero.http.get('/api/pagos/ordenes?paraMi=true')).body;
    expect(t.items.map((x: { id: string }) => x.id)).toEqual([a.id]);
    expect(t.items[0].nivelActualNombre).toBe('Tesorero');
    const g = (await u.gerente.http.get('/api/pagos/ordenes?paraMi=true')).body;
    expect(g.items.map((x: { id: string }) => x.id)).toEqual([b.id]);
    expect((await u.gerente.http.get(`/api/pagos/ordenes/${b.id}`)).body.puedoFirmar).toBe(true);
  });

  it('E68b: paraMi de OP respeta los filtros de fechas', async () => {
    const { nueva, u } = await preparar();
    const a = await nueva();
    const ids = async (q: string) => (await u.tesorero.http.get(`/api/pagos/ordenes?paraMi=true&${q}`)).body.items.map((x: { id: string }) => x.id);
    expect(await ids('desde=2026-11-01&hasta=2026-11-30')).toEqual([a.id]);
    expect(await ids('hasta=2026-10-31')).toEqual([]);
  });
});
