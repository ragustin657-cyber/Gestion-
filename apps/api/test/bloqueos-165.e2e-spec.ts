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
    let soltarA!: () => void;
    let soltarB!: () => void;
    const pids: Record<string, number> = {};
    // E166: si el titular falla antes de avisar, la prueba falla con su error en vez de colgarse
    const listo = (k: 'a' | 'b', tx: PrismaClient, sel: number) => new Promise<void>((ok, mal) => {
      tx.$transaction(async (t) => {
        await t.$queryRawUnsafe(`SELECT id FROM "_prueba_bloqueo" WHERE id = ${sel} FOR UPDATE`);
        pids[k] = await pidDe(t);
        ok();
        await new Promise<void>((fin) => (k === 'a' ? (soltarA = fin) : (soltarB = fin)));
      }, { timeout: 20000 }).catch(mal);
    });
    await listo('a', a, 1);
    await listo('b', b, 2);
    const espera1 = w1.$transaction((t) => t.$queryRawUnsafe('SELECT id FROM "_prueba_bloqueo" WHERE id = 1 FOR UPDATE'), { timeout: 20000 });
    const espera2 = w2.$transaction((t) => t.$queryRawUnsafe('SELECT id FROM "_prueba_bloqueo" WHERE id = 1 FOR UPDATE'), { timeout: 20000 });
    try {
      for (let i = 0; (await bloqueadosPor(raiz, pids.a)) < 2; i++) {
        if (i > 200) throw new Error(`Solo ${await bloqueadosPor(raiz, pids.a)} de las 2 esperas quedaron detrás del titular`);
        await new Promise((ok) => setTimeout(ok, 25));
      }
      expect(await bloqueadosPor(raiz, pids.a)).toBe(2);
      expect(await bloqueadosPor(raiz, pids.b)).toBe(0);
    } finally {
      soltarA();
      soltarB();
      await Promise.allSettled([espera1, espera2]);
    }
    expect(await bloqueadosPor(raiz, pids.a)).toBe(0);
  });
});
