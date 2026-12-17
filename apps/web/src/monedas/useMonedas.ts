import { useQuery } from '@tanstack/react-query';
import { api } from '../api/cliente';
import { MONEDAS } from '../abm/opciones';
import type { Opcion } from '../abm/tipos';

export interface MonedaWeb { codigo: string; nombre: string; simbolo: string; codigoArca: string | null; habilitada: boolean }

/** E118: monedas habilitadas de la empresa (ARS y USD siempre) como opciones de un select. */
export function useMonedas(): Opcion[] {
  const { data } = useQuery({ queryKey: ['/monedas'], queryFn: () => api<MonedaWeb[]>('/monedas'), staleTime: 60_000 });
  return data ? data.map((m) => ({ value: m.codigo, label: `${m.codigo} - ${m.nombre}` })) : MONEDAS;
}

/** Revisión E118: el catálogo completo (cajas y cuentas: una moneda deshabilitada sigue visible al editar). */
export function useCatalogoMonedas(): Opcion[] {
  const { data } = useQuery({ queryKey: ['/monedas', 'todas'], queryFn: () => api<MonedaWeb[]>('/monedas', { query: { todas: 'true' } }), staleTime: 60_000 });
  return data ? data.map((m) => ({ value: m.codigo, label: `${m.codigo} - ${m.nombre}${m.habilitada ? '' : ' (deshabilitada)'}` })) : MONEDAS;
}

/** Solo los códigos (para selects angostos). */
export const useCodigosMoneda = (): string[] => useMonedas().map((o) => o.value);
