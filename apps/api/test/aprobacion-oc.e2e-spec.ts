import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, datosCompras, fijarTramos, limpiarBase, otroUsuario, sesion } from './helpers';

describe('aprobación multinivel de órdenes de compra (E68)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  /** Creador + jefe, gerente y director (cada uno con su rol) y un tramo desde 0 con los tres niveles. */
  async function preparar(niveles = ['jefe', 'gerente', 'director'] as const) {
    const s = await sesion(app, prisma, { permisos: ['oc.ver', 'oc.crear', 'oc.aprobar'] });
    const d = await datosCompras(prisma, s.empresa.id);
    const u = {
      jefe: await otroUsuario(app, prisma, s.empresa.id, ['oc.ver', 'oc.aprobar']),
      gerente: await otroUsuario(app, prisma, s.empresa.id, ['oc.ver', 'oc.aprobar']),
      director: await otroUsuario(app, prisma, s.empresa.id, ['oc.ver', 'oc.aprobar']),
    };
    const rol = async (k: keyof typeof u) => (await prisma.usuarioEmpresa.findFirstOrThrow({ where: { usuarioId: u[k].usuario.id } })).rolId;
    const nombres = { jefe: 'Jefe', gerente: 'Gerente', director: 'Director' };
    await fijarTramos(prisma, s.empresa.id, 'OC', [{ desde: 0, niveles: await Promise.all(niveles.map(async (k) => ({ nombre: nombres[k], rolIds: [await rol(k)] }))) }]);
    const nueva = async () => {
      const b = (await s.http.post('/api/compras/ordenes', {
        terceroId: d.proveedorId, fecha: '2026-11-05', monedaCodigo: 'ARS',
        renglones: [{ articuloId: d.articuloId, descripcion: 'Tornillos', cantidad: 2, precioUnitario: 1000, alicuotaIva: 21 }],
      })).body;
      return (await s.http.post(`/api/compras/ordenes/${b.id}/confirmar`, { version: b.version })).body;
    };
    const firmar = (k: keyof typeof u, oc: { id: string; version: number }) => u[k].http.post(`/api/compras/ordenes/${oc.id}/aprobar`, { version: oc.version });
    return { ...s, ...d, u, rol, nueva, firmar };
  }

  it('E68: tramo de 3 niveles por rol — firman en orden y queda APROBADA con aprobadoPor = última firma', async () => {
    const { nueva, firmar, u } = await preparar();
    let oc = await nueva();
    expect(oc).toMatchObject({ estado: 'PENDIENTE_APROBACION', nivelActual: 0 });
    for (const k of ['jefe', 'gerente', 'director'] as const) {
      const r = await firmar(k, oc);
      expect(r.status).toBe(200);
      oc = r.body;
    }
    expect(oc).toMatchObject({ estado: 'APROBADA', aprobadoPor: u.director.usuario.id, nivelActual: -1 });
    expect(oc.circuito.map((n: { firmadoPor: string }) => n.firmadoPor)).toEqual([u.jefe.usuario.id, u.gerente.usuario.id, u.director.usuario.id]);
    expect(oc.circuito[0].firmadoPorNombre).toBe(u.jefe.usuario.nombre);
  });

  it('E68: después de la firma 1 sigue PENDIENTE_APROBACION con nivelActual 1', async () => {
    const { nueva, firmar } = await preparar();
    const r = await firmar('jefe', await nueva());
    expect(r.body).toMatchObject({ estado: 'PENDIENTE_APROBACION', nivelActual: 1, aprobadoPor: null });
  });

  it('E68: un usuario sin el rol del nivel actual → 403 "No le corresponde firmar este nivel"', async () => {
    const { nueva, firmar } = await preparar();
    const r = await firmar('gerente', await nueva());
    expect(r.status).toBe(403);
    expect(r.body.message).toBe('No le corresponde firmar este nivel');
  });

  it('E68: quien firmó el nivel 1 no firma el 2 si hay otro candidato → 403', async () => {
    const { nueva, firmar, empresa, rol } = await preparar(['jefe', 'jefe'] as never);
    // Otro usuario con el rol de jefe: el nivel 2 tiene a quién más
    await otroUsuarioDelRol(empresa.id, await rol('jefe'));
    const oc = (await firmar('jefe', await nueva())).body;
    const r = await firmar('jefe', oc);
    expect(r.status).toBe(403);
    expect(r.body.message).toBe('Ya firmó otro nivel de esta orden');
  });

  it('E68: rechazar en el nivel 2 vuelve a BORRADOR sin firmas; al confirmar arranca de cero', async () => {
    const { nueva, firmar, u, http } = await preparar();
    const oc = (await firmar('jefe', await nueva())).body;
    const r = await u.gerente.http.post(`/api/compras/ordenes/${oc.id}/rechazar`, { version: oc.version, motivo: 'Caro' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ estado: 'BORRADOR', motivoRechazo: 'Caro', circuito: null });
    const c = (await http.post(`/api/compras/ordenes/${oc.id}/confirmar`, { version: r.body.version })).body;
    expect(c).toMatchObject({ estado: 'PENDIENTE_APROBACION', nivelActual: 0 });
    expect(c.circuito.every((n: { firmadoPor?: string }) => !n.firmadoPor)).toBe(true);
  });

  it('E68: rechazar exige poder firmar el nivel actual', async () => {
    const { nueva, u } = await preparar();
    const oc = await nueva();
    const r = await u.director.http.post(`/api/compras/ordenes/${oc.id}/rechazar`, { version: oc.version, motivo: 'No' });
    expect(r.status).toBe(403);
  });

  it('E68: editar los tramos no cambia el circuito de una orden pendiente', async () => {
    const { nueva, firmar, empresa } = await preparar();
    const oc = await nueva();
    await fijarTramos(prisma, empresa.id, 'OC', [{ desde: 0, niveles: [{ nombre: 'Único', rolIds: [] }] }]);
    const r = await firmar('jefe', oc);
    expect(r.body).toMatchObject({ estado: 'PENDIENTE_APROBACION', nivelActual: 1 });
    expect(r.body.circuito.map((n: { nombre: string }) => n.nombre)).toEqual(['Jefe', 'Gerente', 'Director']);
  });

  it('E68: dos firmas con la misma versión → la segunda da el error de versión', async () => {
    const { nueva, empresa, rol } = await preparar(['jefe'] as never);
    const a = await otroUsuarioDelRol(empresa.id, await rol('jefe'));
    const b = await otroUsuarioDelRol(empresa.id, await rol('jefe'));
    const oc = await nueva();
    const rs = await Promise.all([
      a.http.post(`/api/compras/ordenes/${oc.id}/aprobar`, { version: oc.version }),
      b.http.post(`/api/compras/ordenes/${oc.id}/aprobar`, { version: oc.version }),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  async function otroUsuarioDelRol(empresaId: string, rolId: string) {
    const x = await otroUsuario(app, prisma, empresaId, ['oc.ver', 'oc.aprobar']);
    await prisma.usuarioEmpresa.update({ where: { usuarioId_empresaId: { usuarioId: x.usuario.id, empresaId } }, data: { rolId } });
    return x;
  }

  it('E68: total debajo del primer tramo → APROBADA al confirmar, sin circuito', async () => {
    const { nueva, empresa } = await preparar();
    await fijarTramos(prisma, empresa.id, 'OC', [{ desde: 1000000, niveles: [{ nombre: 'A', rolIds: [] }] }]);
    expect(await nueva()).toMatchObject({ estado: 'APROBADA', circuito: null });
  });

  it('E68: paraMi trae solo las que le toca firmar, con nivelActualNombre', async () => {
    const { nueva, firmar, u } = await preparar();
    const a = await nueva();
    const b = await nueva();
    await firmar('jefe', b);
    const jefe = (await u.jefe.http.get('/api/compras/ordenes?paraMi=true')).body;
    expect(jefe.items.map((x: { id: string }) => x.id)).toEqual([a.id]);
    expect(jefe.items[0].nivelActualNombre).toBe('Jefe');
    const gerente = (await u.gerente.http.get('/api/compras/ordenes?paraMi=true')).body;
    expect(gerente.items.map((x: { id: string }) => x.id)).toEqual([b.id]);
    expect(gerente.total).toBe(1);
    expect((await u.director.http.get('/api/compras/ordenes?paraMi=true')).body.items).toEqual([]);
  });

  it('E68b: paraMi respeta los filtros de proveedor y fechas', async () => {
    const { nueva, u, proveedorId } = await preparar();
    const a = await nueva();
    const ids = async (q: string) => (await u.jefe.http.get(`/api/compras/ordenes?paraMi=true&${q}`)).body.items.map((x: { id: string }) => x.id);
    expect(await ids('desde=2026-11-01&hasta=2026-11-30')).toEqual([a.id]);
    expect(await ids('desde=2026-12-01')).toEqual([]);
    expect(await ids(`terceroId=${proveedorId}`)).toEqual([a.id]);
    expect(await ids('terceroId=00000000-0000-4000-8000-000000000000')).toEqual([]);
  });

  it('E68: obtener devuelve puedoFirmar según el usuario', async () => {
    const { nueva, u } = await preparar();
    const oc = await nueva();
    expect((await u.jefe.http.get(`/api/compras/ordenes/${oc.id}`)).body.puedoFirmar).toBe(true);
    expect((await u.gerente.http.get(`/api/compras/ordenes/${oc.id}`)).body.puedoFirmar).toBe(false);
  });

  it('E68: cada firma queda en la auditoría con el nivel', async () => {
    const { nueva, firmar } = await preparar();
    const oc = await nueva();
    await firmar('jefe', oc);
    const aud = await prisma.auditoria.findFirst({ where: { entidadId: oc.id, accion: 'APROBAR' } });
    expect(aud!.datos).toMatchObject({ nivel: 'Jefe' });
  });
});
