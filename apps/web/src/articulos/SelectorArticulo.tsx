import { Select, type MantineSize } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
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

const FRESCO = 30_000;

/** Revisión E66: junta los ids pedidos en el mismo instante y los trae en un solo pedido (en tandas de 200). */
type Espera = { resolve: (a: ArticuloElegido | null) => void; reject: (e: unknown) => void };
const lotes = new WeakMap<QueryClient, Map<string, Espera[]>>();
function cargar(qc: QueryClient, id: string): Promise<ArticuloElegido | null> {
  return new Promise((resolve, reject) => {
    let pendientes = lotes.get(qc);
    if (!pendientes) {
      const nuevos = new Map<string, Espera[]>();
      pendientes = nuevos;
      lotes.set(qc, nuevos);
      setTimeout(async () => {
        lotes.delete(qc);
        const ids = [...nuevos.keys()];
        try {
          for (let i = 0; i < ids.length; i += TANDA) {
            const tanda = ids.slice(i, i + TANDA);
            const r = await api<{ items: ArticuloElegido[] }>('/articulos', { query: { ids: tanda.join(',') } });
            for (const x of tanda) for (const w of nuevos.get(x) ?? []) w.resolve(r.items.find((a) => a.id === x) ?? null);
          }
        } catch (e) {
          for (const x of ids) for (const w of nuevos.get(x) ?? []) w.reject(e);
        }
      }, 0);
    }
    pendientes.set(id, [...(pendientes.get(id) ?? []), { resolve, reject }]);
  });
}

const consultaId = (qc: QueryClient, id: string) => ({ queryKey: claveId(id), queryFn: () => cargar(qc, id), staleTime: FRESCO });

/** Trae por id los artículos (de la caché si están al día; si no, en un solo pedido por tandas de 200). */
export async function articulosPorId(qc: QueryClient, ids: string[]): Promise<Record<string, ArticuloElegido>> {
  const unicos = [...new Set(ids.filter(Boolean))];
  const datos = await Promise.all(unicos.map((id) => qc.fetchQuery(consultaId(qc, id))));
  return Object.fromEntries(datos.filter((a): a is ArticuloElegido => !!a).map((a) => [a.id, a]));
}

/** Artículos de los renglones de una pantalla, pedidos por id y compartidos con el selector (una consulta observada por id). */
export function useArticulosPorId(ids: (string | null | undefined)[]): Record<string, ArticuloElegido> {
  const qc = useQueryClient();
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  const res = useQueries({ queries: unicos.map((id) => consultaId(qc, id)) });
  const m: Record<string, ArticuloElegido> = {};
  for (const r of res) if (r.data) m[r.data.id] = r.data;
  return m;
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
