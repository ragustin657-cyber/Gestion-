import { crearSelectorRemoto, type PropsSelectorRemoto } from '../abm/selector-remoto';
import type { ControlLote } from '../stock/lotes';

/** E66: datos de un artículo que usan los renglones (IVA, lote, stock). */
export interface ArticuloElegido {
  id: string;
  codigo: string;
  descripcion: string;
  alicuotaIva: string;
  controlLote?: ControlLote;
  controlaStock: boolean;
  unidad: string | null;
  activo: boolean;
}

export const etiquetaArticulo = (a: { codigo: string; descripcion: string }) => `${a.codigo} - ${a.descripcion}`;

const remoto = crearSelectorRemoto<ArticuloElegido>({ ruta: '/articulos', etiqueta: etiquetaArticulo });

/** Trae por id los artículos (de la caché si están al día; si no, en un solo pedido por tandas de 200). */
export const articulosPorId = remoto.porId;

/** Artículos de los renglones de una pantalla, pedidos por id y compartidos con el selector. */
export const useArticulosPorId = remoto.usePorId;

export interface PropsSelectorArticulo extends PropsSelectorRemoto {
  value: string | null;
  onChange: (a: ArticuloElegido | null) => void;
  /** Por defecto solo activos. */
  soloActivos?: boolean;
  controlaStock?: boolean;
}

/** E66: elige un artículo buscando en el servidor (hasta 20 por vez); el elegido se ve siempre. */
export function SelectorArticulo({ soloActivos = true, controlaStock, ...resto }: PropsSelectorArticulo) {
  return <remoto.Selector {...resto} filtros={{ activo: soloActivos ? 'true' : undefined, controlaStock: controlaStock ? 'true' : undefined }} />;
}
