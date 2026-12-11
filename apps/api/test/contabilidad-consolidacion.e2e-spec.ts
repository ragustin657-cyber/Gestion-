import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { conToken, crearApp, limpiarBase, loginComo, otroUsuario, sesion } from './helpers';

describe('consolidación de empresas (entrega 75)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const G = '/api/contabilidad/consolidacion/grupos';

  /** Un superadmin con dos empresas con plan modelo: A (controlante) y B. */
  async function preparar(ventaA = 100000, compraB = 100000) {
    const s = await sesion(app, prisma, { superadmin: true });
    const empresa = async (razonSocial: string) => {
      const e = await s.http.post('/api/empresas', { razonSocial, cuit: '30-71234567-1', condicionIva: 'RESPONSABLE_INSCRIPTO' });
      if (e.status !== 201) throw new Error(JSON.stringify(e.body));
      const http = conToken(app, await loginComo(app, s.usuario.email, s.password, e.body.id));
      const cuenta = async (codigo: string) => (await prisma.cuentaContable.findFirstOrThrow({ where: { empresaId: e.body.id, codigo } })).id;
      const asiento = async (fecha: string, renglones: [string, number, number][]) => {
        const r = await http.post('/api/contabilidad/asientos', { fecha, descripcion: 'x', renglones: await Promise.all(renglones.map(async ([c, debe, haber]) => ({ cuentaContableId: await cuenta(c), debe: debe || undefined, haber: haber || undefined }))) });
        if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      };
      return { id: e.body.id as string, http, asiento, cuenta };
    };
    const A = await empresa('Grupo Controlante SA');
    const B = await empresa('Subsidiaria SRL');
    await A.asiento('2026-03-01', [['1.1.01.002', 500000, 0], ['3.1.01', 0, 500000]]);
    await B.asiento('2026-03-01', [['1.1.01.002', 200000, 0], ['3.1.01', 0, 200000]]);
    await A.asiento('2026-05-10', [['1.1.02.001', ventaA, 0], ['4.1.01', 0, ventaA]]);
    await B.asiento('2026-05-10', [['5.1.01', compraB, 0], ['2.1.01.001', 0, compraB]]);
    return { s, A, B };
  }
  type Fila = { codigo: string; importes: Record<string, string>; eliminacion: string; consolidado: string };
  const fila = (b: { filas: Fila[] }, codigo: string) => b.filas.find((f) => f.codigo === codigo)!;

  it('balance consolidado con columnas por empresa, eliminación de saldos recíprocos y control', async () => {
    const { A, B } = await preparar();
    const g = await A.http.post(G, { nombre: 'Grupo', empresas: [B.id], cuentasEliminacion: ['1.1.02.001', '2.1.01.001'] });
    expect(g.status).toBe(201);
    expect((await A.http.get(G)).body.map((x: { nombre: string }) => x.nombre)).toEqual(['Grupo']);
    const r = await A.http.get(`${G}/${g.body.id}/balance?fecha=2026-12-31&nivel=4`);
    expect(r.status).toBe(200);
    const b = r.body;
    expect(b.empresas.map((e: { razonSocial: string }) => e.razonSocial)).toEqual(['Grupo Controlante SA', 'Subsidiaria SRL']);
    expect(fila(b.bloques.activo, '1.1.01.002')).toMatchObject({ importes: { [A.id]: '500000', [B.id]: '200000' }, eliminacion: '0', consolidado: '700000' });
    expect(fila(b.bloques.activo, '1.1.02.001')).toMatchObject({ importes: { [A.id]: '100000', [B.id]: '0' }, eliminacion: '-100000', consolidado: '0' });
    expect(fila(b.bloques.pasivo, '2.1.01.001')).toMatchObject({ eliminacion: '-100000', consolidado: '0' });
    expect(b.bloques.activo.totales).toMatchObject({ [A.id]: '600000', [B.id]: '200000', eliminacion: '-100000', consolidado: '700000' });
    expect(b.bloques.patrimonioNeto.totales.consolidado).toBe('700000');
    expect(fila(b.bloques.resultadosPositivos, '4.1.01').consolidado).toBe('100000');
    expect(fila(b.bloques.resultadosNegativos, '5.1.01').consolidado).toBe('100000');
    expect(b.control).toBe('0');
    expect(b.avisos).toEqual([]);
    expect((await A.http.get(`${G}/${g.body.id}/balance?fecha=2026-12-31&formato=pdf`)).headers['content-type']).toContain('application/pdf');
  });

  it('saldos recíprocos que no coinciden dan aviso; empresa sin ejercicio en la fecha también', async () => {
    const { A, B } = await preparar(100000, 90000);
    const g = await A.http.post(G, { nombre: 'Grupo', empresas: [B.id], cuentasEliminacion: ['1.1.02', '2.1.01.001'] });
    const b = (await A.http.get(`${G}/${g.body.id}/balance?fecha=2026-12-31`)).body;
    expect(b.avisos).toContain('Las cuentas de eliminación no se compensan: diferencia 10000');
    expect(b.control).toBe('-10000');
    await prisma.ejercicio.deleteMany({ where: { empresaId: B.id, numero: { gt: 1 } } });
    const otro = (await A.http.get(`${G}/${g.body.id}/balance?fecha=2030-06-30`));
    expect(otro.status).toBe(200);
    expect(otro.body.avisos).toEqual(expect.arrayContaining(['Grupo Controlante SA no tiene ejercicio contable para la fecha', 'Subsidiaria SRL no tiene ejercicio contable para la fecha']));
  });

  it('validaciones y acceso: sin acceso a la otra empresa no se crea ni se consulta', async () => {
    const { s, A, B } = await preparar();
    expect((await A.http.post(G, { nombre: 'Solo', empresas: [], cuentasEliminacion: [] })).body.message).toBe('Agregue al menos otra empresa al grupo');
    expect((await A.http.post(G, { nombre: 'Propia', empresas: [A.id], cuentasEliminacion: [] })).status).toBe(400);
    expect((await A.http.post(G, { nombre: 'Repetida', empresas: [B.id, B.id], cuentasEliminacion: [] })).status).toBe(400);
    const g = await A.http.post(G, { nombre: 'Grupo', empresas: [B.id], cuentasEliminacion: [] });
    expect((await A.http.post(G, { nombre: 'Grupo', empresas: [B.id], cuentasEliminacion: [] })).body.message).toBe('Ya existe un grupo con ese nombre');
    // Un contador de A sin acceso a B
    const contador = await otroUsuario(app, prisma, A.id, ['plancuentas.ver', 'contabilidad.cerrar']);
    const sinAcceso = await contador.http.post(G, { nombre: 'Otro', empresas: [B.id], cuentasEliminacion: [] });
    expect(sinAcceso.status).toBe(403);
    expect(sinAcceso.body.message).toBe('No tiene acceso a la contabilidad de Subsidiaria SRL');
    const consulta = await contador.http.get(`${G}/${g.body.id}/balance?fecha=2026-12-31`);
    expect(consulta.status).toBe(403);
    // Con acceso a B pero sin permiso de ver el plan de cuentas allí
    const rol = await prisma.rol.create({ data: { empresaId: B.id, nombre: 'Ventas', permisos: ['ventas.ver'] } });
    await prisma.usuarioEmpresa.create({ data: { usuarioId: contador.usuario.id, empresaId: B.id, rolId: rol.id } });
    expect((await contador.http.get(`${G}/${g.body.id}/balance?fecha=2026-12-31`)).status).toBe(403);
    await prisma.rol.update({ where: { id: rol.id }, data: { permisos: ['plancuentas.ver'] } });
    expect((await contador.http.get(`${G}/${g.body.id}/balance?fecha=2026-12-31`)).status).toBe(200);
    expect((await contador.http.get('/api/contabilidad/consolidacion/empresas')).body.map((e: { razonSocial: string }) => e.razonSocial)).toEqual(['Subsidiaria SRL']);
    expect((await A.http.put(`${G}/${g.body.id}`, { nombre: 'Grupo 2', empresas: [B.id], cuentasEliminacion: ['1.1.02.001'] })).body.nombre).toBe('Grupo 2');
    expect((await A.http.delete(`${G}/${g.body.id}`)).status).toBe(200);
    expect((await A.http.get(G)).body).toEqual([]);
    void s;
  });

  it('revisión: planes con distinta apertura de cuentas no duplican totales y la refundición no cambia los resultados', async () => {
    const { A, B } = await preparar();
    // En B la cuenta 1.1.01.002 pasa a ser rubro con una subcuenta que tiene saldo
    const banco = await B.cuenta('1.1.01.002');
    await prisma.cuentaContable.update({ where: { id: banco }, data: { imputable: false } });
    const sub = await prisma.cuentaContable.create({ data: { empresaId: B.id, codigo: '1.1.01.002.01', nombre: 'Banco Nación', padreId: banco, imputable: true, tipo: 'ACTIVO' } });
    await prisma.asientoRenglon.updateMany({ where: { empresaId: B.id, cuentaContableId: banco }, data: { cuentaContableId: sub.id } });
    const g = await A.http.post(G, { nombre: 'Grupo', empresas: [B.id], cuentasEliminacion: ['1.1.02.001', '2.1.01.001'] });
    const b = (await A.http.get(`${G}/${g.body.id}/balance?fecha=2026-12-31&nivel=5`)).body;
    expect(b.bloques.activo.totales).toMatchObject({ [A.id]: '600000', [B.id]: '200000', consolidado: '700000' });
    expect(fila(b.bloques.activo, '1.1.01.002').consolidado).toBe('700000');
    expect(b.control).toBe('0');
    // Refundición registrada en B: los resultados del ejercicio siguen apareciendo como resultados
    const ej = await prisma.ejercicio.findFirstOrThrow({ where: { empresaId: B.id, numero: 1 } });
    const compras = await B.cuenta('5.1.01');
    const resultado = await B.cuenta('3.2.02');
    const ultimo = await prisma.asiento.findFirstOrThrow({ where: { empresaId: B.id }, orderBy: { numero: 'desc' } });
    await prisma.asiento.create({ data: {
      empresaId: B.id, numero: ultimo.numero + 1, fecha: new Date('2026-12-31T00:00:00Z'), descripcion: 'Refundición', tipo: 'REFUNDICION', ejercicioId: ej.id, origenTipo: 'CIERRE_EJERCICIO', origenId: ej.id, creadoPor: ultimo.creadoPor,
      renglones: { create: [{ empresaId: B.id, cuentaContableId: resultado, debe: 100000 }, { empresaId: B.id, cuentaContableId: compras, haber: 100000 }] },
    } });
    const r = (await A.http.get(`${G}/${g.body.id}/balance?fecha=2026-12-31&nivel=4`)).body;
    expect(fila(r.bloques.resultadosNegativos, '5.1.01')).toMatchObject({ importes: { [B.id]: '100000' } });
    expect(r.control).toBe('0');
  });
});
