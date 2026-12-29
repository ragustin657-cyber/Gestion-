import { PrismaClient } from '@prisma/client';

type ConRaw = Pick<PrismaClient, '$queryRaw'>;

/** PID de la sesión de Postgres de una transacción (la que tiene el bloqueo). */
export const pidDe = async (tx: ConRaw): Promise<number> =>
  (await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`)[0].pid;

/**
 * Sesiones que esperan, directa o encadenadamente, un bloqueo de la sesión `titular`:
 * no cuenta esperas ajenas a la prueba (E165).
 */
export async function bloqueadosPor(prisma: ConRaw, titular: number): Promise<number> {
  const [{ n }] = await prisma.$queryRaw<{ n: number }[]>`
    WITH RECURSIVE b AS (
      SELECT pid FROM pg_stat_activity WHERE ${titular}::int = ANY(pg_blocking_pids(pid))
      UNION
      SELECT a.pid FROM pg_stat_activity a JOIN b ON b.pid = ANY(pg_blocking_pids(a.pid))
    ) SELECT count(*)::int AS n FROM b`;
  return n;
}

/** Espera (cada 25 ms, hasta ~5 s) a que `n` sesiones queden detrás del bloqueo de `titular`. */
export async function esperarBloqueados(prisma: ConRaw, titular: number, n: number, mensaje: (vistos: number) => string): Promise<void> {
  for (let i = 0; ; i++) {
    const vistos = await bloqueadosPor(prisma, titular);
    if (vistos >= n) return;
    if (i > 200) throw new Error(mensaje(vistos));
    await new Promise((ok) => setTimeout(ok, 25));
  }
}

/**
 * Lanza un pedido que va a quedar esperando un bloqueo: lo marca como manejado para que un rechazo
 * mientras espera no sea un «rechazo sin manejar», y lo devuelve para esperarlo después (E167).
 */
export function enEspera<T>(p: PromiseLike<T>): Promise<T> {
  const q = Promise.resolve(p);
  q.catch(() => undefined);
  return q;
}
