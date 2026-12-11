import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, otroUsuario, sesionConPlan } from './helpers';

describe('notas a los estados contables (entrega 74)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const N = '/api/contabilidad/notas';
  async function preparar() {
    const s = await sesionConPlan(app, prisma);
    const ej1 = await prisma.ejercicio.findFirstOrThrow({ where: { empresaId: s.empresaId, numero: 1 } });
    const r = await s.http.post('/api/contabilidad/ejercicios/siguiente', {});
    if (r.status >= 300) throw new Error(JSON.stringify(r.body));
    const ej2 = await prisma.ejercicio.findFirstOrThrow({ where: { empresaId: s.empresaId, numero: 2 } });
    const titulos = async (ejercicioId: string) => (await s.http.get(`${N}?ejercicioId=${ejercicioId}`)).body.map((n: { titulo: string; orden: number }) => `${n.orden}:${n.titulo}`);
    return { s, ej1, ej2, titulos };
  }

  it('alta en orden, edición, mover con bordes y eliminar renumerando', async () => {
    const { s, ej1, titulos } = await preparar();
    const ids: string[] = [];
    for (const t of ['Bases de presentación', 'Criterios de valuación', 'Hechos posteriores']) {
      const r = await s.http.post(N, { ejercicioId: ej1.id, titulo: t, texto: `Texto de ${t}\ncon dos renglones` });
      expect(r.status).toBe(201);
      ids.push(r.body.id);
    }
    expect(await titulos(ej1.id)).toEqual(['1:Bases de presentación', '2:Criterios de valuación', '3:Hechos posteriores']);
    const e = await s.http.put(`${N}/${ids[1]}`, { titulo: 'Criterios de valuación y exposición', texto: 'Nuevo' });
    expect(e.status).toBe(200);
    expect(e.body.texto).toBe('Nuevo');
    expect((await s.http.post(`${N}/${ids[2]}/mover`, { direccion: 'ARRIBA' })).status).toBe(201);
    expect(await titulos(ej1.id)).toEqual(['1:Bases de presentación', '2:Hechos posteriores', '3:Criterios de valuación y exposición']);
    expect((await s.http.post(`${N}/${ids[0]}/mover`, { direccion: 'ARRIBA' })).status).toBe(201);
    expect((await s.http.post(`${N}/${ids[1]}/mover`, { direccion: 'ABAJO' })).status).toBe(201);
    expect(await titulos(ej1.id)).toEqual(['1:Bases de presentación', '2:Hechos posteriores', '3:Criterios de valuación y exposición']);
    expect((await s.http.delete(`${N}/${ids[0]}`)).status).toBe(200);
    expect(await titulos(ej1.id)).toEqual(['1:Hechos posteriores', '2:Criterios de valuación y exposición']);
    expect((await s.http.post(N, { ejercicioId: ej1.id, titulo: 'Otra', texto: 'x' })).body.orden).toBe(3);
  });

  it('copiar del ejercicio anterior, sus errores, permisos y ejercicio inexistente', async () => {
    const { s, ej1, ej2, titulos } = await preparar();
    const sinNotas = await s.http.post(`${N}/copiar`, { ejercicioId: ej2.id });
    expect(sinNotas.status).toBe(400);
    expect(sinNotas.body.message).toBe('El ejercicio anterior no tiene notas');
    await s.http.post(N, { ejercicioId: ej1.id, titulo: 'Bases', texto: 'a' });
    await s.http.post(N, { ejercicioId: ej1.id, titulo: 'Criterios', texto: 'b' });
    const c = await s.http.post(`${N}/copiar`, { ejercicioId: ej2.id });
    expect(c.status).toBe(201);
    expect(await titulos(ej2.id)).toEqual(['1:Bases', '2:Criterios']);
    const otra = await s.http.post(`${N}/copiar`, { ejercicioId: ej2.id });
    expect(otra.status).toBe(400);
    expect(otra.body.message).toBe('El ejercicio ya tiene notas');
    const lector = await otroUsuario(app, prisma, s.empresaId, ['plancuentas.ver']);
    expect((await lector.http.get(`${N}?ejercicioId=${ej1.id}`)).status).toBe(200);
    expect((await lector.http.post(N, { ejercicioId: ej1.id, titulo: 'x', texto: 'y' })).status).toBe(403);
    expect((await s.http.post(N, { ejercicioId: '00000000-0000-4000-8000-000000000000', titulo: 'x', texto: 'y' })).status).toBe(404);
    expect((await s.http.put(`${N}/00000000-0000-4000-8000-000000000000`, { titulo: 'x', texto: 'y' })).status).toBe(404);
    expect((await s.http.post(N, { ejercicioId: ej1.id, titulo: '', texto: 'y' })).status).toBe(400);
  });
});
