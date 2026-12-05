import { useQuery } from '@tanstack/react-query';
import { api } from '../api/cliente';


/** Maestros que usan las pantallas de compras. */
export function useMaestrosCompras() {
  const centros = useQuery({ queryKey: ['/centros-costo', 'compras'], queryFn: () => api<{ id: string; codigo: string; nombre: string; activo: boolean }[]>('/centros-costo') });
  const depositos = useQuery({ queryKey: ['/depositos', 'compras'], queryFn: () => api<{ id: string; codigo: string; nombre: string }[]>('/depositos') });
  return {
    centros: (centros.data ?? []).filter((c) => c.activo),
    depositos: (depositos.data ?? []).map((d) => ({ value: d.id, label: `${d.codigo} - ${d.nombre}` })),
  };
}
