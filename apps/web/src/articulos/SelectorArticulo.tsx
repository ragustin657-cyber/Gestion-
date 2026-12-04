import { Select, type MantineSize } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/cliente';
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

const POR_PAGINA = 20;
const TANDA = 200;
const MAS = '__mas';
const claveId = (id: string) => ['/articulos', 'id', id] as const;

/** Trae por id los artículos que no están en la caché (en tandas de 200) y devuelve el mapa de los pedidos. */
export async function articulosPorId(qc: QueryClient, ids: string[]): Promise<Record<string, ArticuloElegido>> {
  const unicos = [...new Set(ids.filter(Boolean))];
  const faltantes = unicos.filter((id) => !qc.getQueryData(claveId(id)));
  for (let i = 0; i < faltantes.length; i += TANDA) {
    const r = await api<{ items: ArticuloElegido[] }>('/articulos', { query: { ids: faltantes.slice(i, i + TANDA).join(',') } });
    for (const a of r.items) qc.setQueryData(claveId(a.id), a);
  }
  return desdeCache(qc, unicos);
}

function desdeCache(qc: QueryClient, ids: string[]): Record<string, ArticuloElegido> {
  const m: Record<string, ArticuloElegido> = {};
  for (const id of ids) {
    const a = qc.getQueryData<ArticuloElegido>(claveId(id));
    if (a) m[id] = a;
  }
  return m;
}

/** Artículos de los renglones de una pantalla, pedidos por id y compartidos con el selector. */
export function useArticulosPorId(ids: (string | null | undefined)[]): Record<string, ArticuloElegido> {
  const qc = useQueryClient();
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  const faltantes = unicos.filter((id) => !qc.getQueryData(claveId(id))).sort();
  useQuery({
    queryKey: ['/articulos', 'ids', faltantes.join(',')],
    queryFn: async () => { await articulosPorId(qc, faltantes); return true; },
    enabled: faltantes.length > 0,
  });
  return desdeCache(qc, unicos);
}

export interface PropsSelectorArticulo {
  value: string | null;
  onChange: (a: ArticuloElegido | null) => void;
  label?: string;
  'aria-label'?: string;
  /** Por defecto solo activos. */
  soloActivos?: boolean;
  controlaStock?: boolean;
  clearable?: boolean;
  placeholder?: string;
  disabled?: boolean;
  size?: MantineSize;
  w?: number;
}

/** E66: elige un artículo buscando en el servidor (hasta 20 por vez); el elegido se ve siempre. */
export function SelectorArticulo({ value, onChange, soloActivos = true, controlaStock, ...resto }: PropsSelectorArticulo) {
  const qc = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const elegido = useArticulosPorId([value])[value ?? ''];
  // Con el elegido a la vista, el texto es su etiqueta: no se busca eso, se muestran los primeros
  const texto = elegido && busqueda === etiquetaArticulo(elegido) ? '' : busqueda.trim();
  const [q] = useDebouncedValue(texto, 300);
  const resultados = useQuery({
    queryKey: ['/articulos', 'buscar', { q, soloActivos, controlaStock: !!controlaStock }],
    queryFn: () => api<{ items: ArticuloElegido[]; total: number }>('/articulos', {
      query: { q, porPagina: POR_PAGINA, activo: soloActivos ? 'true' : undefined, controlaStock: controlaStock ? 'true' : undefined },
    }),
    enabled: abierto,
  }).data;
  const items = resultados?.items ?? [];
  const opciones: { value: string; label: string; disabled?: boolean }[] = items.map((a) => ({ value: a.id, label: etiquetaArticulo(a) }));
  if (elegido && !items.some((a) => a.id === elegido.id)) opciones.unshift({ value: elegido.id, label: etiquetaArticulo(elegido) });
  if (resultados && resultados.total > items.length) opciones.push({ value: MAS, label: 'Hay más resultados: siga escribiendo', disabled: true });

  return (
    <Select
      {...resto}
      searchable
      data={opciones}
      value={elegido ? value : null}
      searchValue={busqueda}
      onSearchChange={setBusqueda}
      filter={({ options }) => options}
      onDropdownOpen={() => setAbierto(true)}
      onDropdownClose={() => setAbierto(false)}
      onChange={(id) => {
        const a = items.find((x) => x.id === id) ?? (elegido?.id === id ? elegido : undefined);
        if (a) qc.setQueryData(claveId(a.id), a);
        onChange(a ?? null);
      }}
    />
  );
}
