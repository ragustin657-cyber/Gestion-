export type Frecuencia = 'DIARIA' | 'SEMANAL' | 'MENSUAL';
export type PeriodoEnvio = 'MES_ANTERIOR' | 'MES_ACTUAL' | 'ULTIMOS_7' | 'ULTIMOS_30';

const DIA = 86400000;
const fecha = (s: string) => new Date(`${s}T00:00:00Z`);
const texto = (d: Date) => d.toISOString().slice(0, 10);

/** Primer día programado estrictamente posterior a `despues` (AAAA-MM-DD). Semanal: 1 = lunes … 7 = domingo; mensual: 1 a 28. */
export function proximoEnvio(despues: string, frecuencia: Frecuencia, dia: number | null): string {
  let d = new Date(fecha(despues).getTime() + DIA);
  if (frecuencia === 'DIARIA') return texto(d);
  for (let i = 0; i < 31; i++, d = new Date(d.getTime() + DIA)) {
    if (frecuencia === 'SEMANAL' && (d.getUTCDay() || 7) === dia) return texto(d);
    if (frecuencia === 'MENSUAL' && d.getUTCDate() === dia) return texto(d);
  }
  throw new Error('Día de envío inválido');
}

/** Primer envío: hoy si hoy es un día programado; si no, el siguiente. */
export const primerEnvio = (hoy: string, frecuencia: Frecuencia, dia: number | null) => proximoEnvio(texto(new Date(fecha(hoy).getTime() - DIA)), frecuencia, dia);

/** Período del informe relativo al día del envío, en días completos: termina ayer (el envío sale apenas empieza el día). */
export function periodoDe(periodo: PeriodoEnvio, hoy: string): { desde: string; hasta: string } {
  const h = fecha(hoy);
  const ayer = texto(new Date(h.getTime() - DIA));
  if (periodo === 'MES_ANTERIOR') {
    const desde = new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth() - 1, 1));
    return { desde: texto(desde), hasta: texto(new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth(), 0))) };
  }
  if (periodo === 'MES_ACTUAL') return { desde: `${ayer.slice(0, 7)}-01`, hasta: ayer };
  const dias = periodo === 'ULTIMOS_7' ? 7 : 30;
  return { desde: texto(new Date(h.getTime() - dias * DIA)), hasta: ayer };
}
