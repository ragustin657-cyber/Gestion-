import type { CondicionIva } from '@gestion/shared';
import { crearSelectorRemoto, type PropsSelectorRemoto } from '../abm/selector-remoto';

/** E67: datos de un cliente o proveedor que usan las pantallas (letra, vencimiento, exportación, vendedor). */
export interface TerceroElegido {
  id: string;
  razonSocial: string;
  cuit: string;
  condicionIva: CondicionIva;
  tipoDocumento: string;
  diasPago: number;
  vendedorId?: string | null;
  cobradorId?: string | null;
  residenteExterior?: boolean;
  activo: boolean;
}

const remoto = crearSelectorRemoto<TerceroElegido>({ ruta: '/terceros', etiqueta: (t) => t.razonSocial });

/** Trae por id los terceros (de la caché si están al día; si no, en un solo pedido por tandas de 200). */
export const tercerosPorId = remoto.porId;

/** Terceros elegidos en una pantalla, pedidos por id y compartidos con el selector. */
export const useTercerosPorId = remoto.usePorId;

interface Filtro { tipo: 'cliente' | 'proveedor'; /** Por defecto todos (activos e inactivos). */ soloActivos?: boolean }
const filtros = ({ tipo, soloActivos }: Filtro) => ({ tipo, activo: soloActivos ? 'true' : undefined });

/** E67: elige un cliente o proveedor buscando en el servidor (hasta 20 por vez); el elegido se ve siempre. */
export function SelectorTercero({ tipo, soloActivos, ...resto }: PropsSelectorRemoto & Filtro & { value: string | null; onChange: (t: TerceroElegido | null) => void }) {
  return <remoto.Selector {...resto} filtros={filtros({ tipo, soloActivos })} />;
}

/** E67: elige varios clientes o proveedores con la misma búsqueda (facturación por lotes). */
export function SelectorTerceros({ tipo, soloActivos, ...resto }: PropsSelectorRemoto & Filtro & { value: string[]; onChange: (ids: string[]) => void }) {
  return <remoto.SelectorVarios {...resto} filtros={filtros({ tipo, soloActivos })} />;
}
