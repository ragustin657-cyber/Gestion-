import { PrismaClient } from '@prisma/client';
import { bloqueadosPor, pidDe } from './helpers-bloqueos';

/** E165: el contador de esperas solo ve las sesiones detrás del bloqueo de la prueba. */
describe('esperas por bloqueo (helper de pruebas)', () => {
  const clientes = [0, 1, 2, 3, 4].map(() => new PrismaClient());
  const [raiz, a, b, w1, w2] = clientes;
  afterAll(() => Promise.all(clientes.map((c) => c.$disconnect())));

  it('cuenta las esperas directas y encadenadas del titular, y no las de otro bloqueo', async () => {
    await raiz.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "_prueba_bloqueo" (id int PRIMARY KEY)');
    await raiz.$executeRawUnsafe('INSERT INTO "_prueba_bloqueo" VALUES (1), (2) ON CONFLICT DO NOTHING');
    const pids: Record<string, number> = {};
    const soltar: (() => void)[] = [];
    const titulares: Promise<unknown>[] = [];
    // E166/E167: si un titular falla antes de avisar, la prueba falla con su error; si falla después, también (se espera su fin)
    const listo = (k: 'a' | 'b', tx: PrismaClient, sel: number) => new Promise<void>((ok, mal) => {
      titulares.push(tx.$transaction(async (t) => {
        await t.$queryRawUnsafe(`SELECT id FROM "_prueba_bloqueo" WHERE id = ${sel} FOR UPDATE`);
        pids[k] = await pidDe(t);
        await new Promise<void>((fin) => { soltar.push(fin); ok(); });
      }, { timeout: 20000 }).catch((e) => { mal(e); throw e; }));
    });
    let espera1: Promise<unknown> | undefined;
    let espera2: Promise<unknown> | undefined;
    try {
      await listo('a', a, 1);
      await listo('b', b, 2);
      espera1 = w1.$transaction((t) => t.$queryRawUnsafe('SELECT id FROM "_prueba_bloqueo" WHERE id = 1 FOR UPDATE'), { timeout: 20000 });
      espera2 = w2.$transaction((t) => t.$queryRawUnsafe('SELECT id FROM "_prueba_bloqueo" WHERE id = 1 FOR UPDATE'), { timeout: 20000 });
      for (let i = 0; (await bloqueadosPor(raiz, pids.a)) < 2; i++) {
        if (i > 200) throw new Error(`Solo ${await bloqueadosPor(raiz, pids.a)} de las 2 esperas quedaron detrás del titular`);
        await new Promise((ok) => setTimeout(ok, 25));
      }
      expect(await bloqueadosPor(raiz, pids.a)).toBe(2);
      expect(await bloqueadosPor(raiz, pids.b)).toBe(0);
    } finally {
      // Suelta a todos los titulares que llegaron a bloquear (aunque haya fallado otro) y espera a todos
      soltar.forEach((f) => f());
      await Promise.allSettled([espera1, espera2]);
    }
    await Promise.all(titulares);
    expect(await bloqueadosPor(raiz, pids.a)).toBe(0);
  });
});
