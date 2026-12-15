import { useQuery } from '@tanstack/react-query';
import { api } from '../api/cliente';
import { estado, Maestro } from '../abm/Maestro';

export interface Cobrador { id: string; nombre: string; activo: boolean }

export const useCobradores = () => useQuery({ queryKey: ['/ventas/cobradores'], queryFn: () => api<Cobrador[]>('/ventas/cobradores').catch(() => []) }).data ?? [];

/** Maestro de cobradores (E112): se asignan a los clientes y filtran la agenda de cobranzas. */
export function CobradoresPage() {
  return (
    <Maestro<Cobrador>
      config={{
        titulo: 'Cobradores',
        ruta: '/ventas/cobradores',
        permisoEditar: 'venta.maestros',
        valoresNuevos: { activo: true },
        campos: [
          { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'texto', requerido: true },
          { nombre: 'activo', etiqueta: 'Activo', tipo: 'booleano' },
        ],
        columnas: [
          { campo: 'nombre', titulo: 'Nombre' },
          { campo: 'activo', titulo: 'Estado', render: (r) => estado(r.activo) },
        ],
      }}
    />
  );
}
