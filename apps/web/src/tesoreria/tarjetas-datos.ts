import { useQuery } from '@tanstack/react-query';
import { api } from '../api/cliente';

/** E124: separado de las pantallas para que la importación no dependa de ellas (había un import circular). */
export interface Tarjeta { id: string; nombre: string; tipo?: string; cuentaBancariaId?: string; cuentaContableId?: string; activa: boolean; planesCuotas?: { cuotas: number; tasa: number }[]; alicuotaIvaCostoFinanciero?: string }

export const useTarjetas = () => useQuery({ queryKey: ['/tesoreria/tarjetas'], queryFn: () => api<Tarjeta[]>('/tesoreria/tarjetas') }).data ?? [];
