import { MultiSelect, Select, type MantineSize } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api/cliente';

/** Props de Mantine que usan las pantallas con un selector remoto. */
export interface PropsSelectorRemoto {
  label?: string;
  'aria-label'?: string;
  clearable?: boolean;
  placeholder?: string;
  disabled?: boolean;
  withAsterisk?: boolean;
  size?: MantineSize;
  w?: number;
  mb?: string;
}

type Filtros = Record<string, string | undefined>;
type Opcion = { value: string; label: string; disabled?: boolean };

const POR_PAGINA = 20;
const TANDA = 200;
const FRESCO = 30_000;
const MAS = '__mas';
const AVISO_MAS = 'Hay más resultados: siga escribiendo';

type Espera = { resolve: (a: unknown) => void; reject: (e: unknown) => void };
/** Pedidos por id pendientes, por cliente de consultas y por ruta: se juntan los del mismo instante (E66). */
const lotes = new WeakMap<QueryClient, Map<string, Map<string, Espera[]>>>();

/**
 * E66/E67: selector que busca en el servidor (20 por vez, pausa de 300 ms), muestra siempre el elegido
 * pidiéndolo por id y comparte una caché por id con los datos de las pantallas.
 */
export function crearSelectorRemoto<T extends { id: string }>(cfg: { ruta: string; etiqueta: (t: T) => string }) {
  const claveId = (id: string) => [cfg.ruta, 'id', id] as const;

  function cargar(qc: QueryClient, id: string): Promise<T | null> {
    return new Promise((resolve, reject) => {
      let porRuta = lotes.get(qc);
      if (!porRuta) { porRuta = new Map(); lotes.set(qc, porRuta); }
      let pendientes = porRuta.get(cfg.ruta);
      if (!pendientes) {
        const nuevos = new Map<string, Espera[]>();
        pendientes = nuevos;
        porRuta.set(cfg.ruta, nuevos);
        setTimeout(async () => {
          porRuta!.delete(cfg.ruta);
          const ids = [...nuevos.keys()];
          try {
            for (let i = 0; i < ids.length; i += TANDA) {
              const tanda = ids.slice(i, i + TANDA);
              const r = await api<{ items: T[] }>(cfg.ruta, { query: { ids: tanda.join(',') } });
              for (const x of tanda) for (const w of nuevos.get(x) ?? []) w.resolve(r.items.find((a) => a.id === x) ?? null);
            }
          } catch (e) {
            for (const x of ids) for (const w of nuevos.get(x) ?? []) w.reject(e);
          }
        }, 0);
      }
      pendientes.set(id, [...(pendientes.get(id) ?? []), { resolve: resolve as (a: unknown) => void, reject }]);
    });
  }

  const consultaId = (qc: QueryClient, id: string) => ({ queryKey: claveId(id), queryFn: () => cargar(qc, id), staleTime: FRESCO });

  /** Trae por id (de la caché si están al día; si no, en un solo pedido por tandas de 200). */
  async function porId(qc: QueryClient, ids: string[]): Promise<Record<string, T>> {
    const unicos = [...new Set(ids.filter(Boolean))];
    const datos = (await Promise.all(unicos.map((id) => qc.fetchQuery(consultaId(qc, id))))) as (T | null)[];
    const m: Record<string, T> = {};
    for (const a of datos) if (a) m[a.id] = a;
    return m;
  }

  /** Datos de los elegidos de una pantalla: una consulta observada por id. */
  function usePorId(ids: (string | null | undefined)[]): Record<string, T> {
    return usePorIdConFaltantes(ids).datos;
  }

  /** Igual que usePorId, y además los ids que el servidor dijo que no existen (E67c). */
  function usePorIdConFaltantes(ids: (string | null | undefined)[]) {
    const qc = useQueryClient();
    const unicos = [...new Set(ids.filter((x): x is string => !!x))];
    const res = useQueries({ queries: unicos.map((id) => consultaId(qc, id)) });
    const datos: Record<string, T> = {};
    const faltan: string[] = [];
    res.forEach((r, i) => {
      if (r.data) datos[r.data.id] = r.data;
      else if (r.isSuccess) faltan.push(unicos[i]);
    });
    return { datos, faltan };
  }

  /** Búsqueda en el servidor; con `ignorar` a la vista (la etiqueta del elegido), se muestran los primeros. */
  function useBusqueda(busqueda: string, ignorar: string[], filtros: Filtros, abierto: boolean) {
    const texto = ignorar.includes(busqueda) ? '' : busqueda.trim();
    const [q] = useDebouncedValue(texto, 300);
    const datos = useQuery({
      queryKey: [cfg.ruta, 'buscar', { q, ...filtros }],
      queryFn: () => api<{ items: T[]; total: number }>(cfg.ruta, { query: { q, porPagina: POR_PAGINA, ...filtros } }),
      enabled: abierto,
    }).data;
    const items = datos?.items ?? [];
    return { items, hayMas: !!datos && datos.total > items.length };
  }

  const opcionesDe = (items: T[], elegidos: T[], hayMas: boolean): Opcion[] => {
    const opciones: Opcion[] = items.map((t) => ({ value: t.id, label: cfg.etiqueta(t) }));
    for (const e of [...elegidos].reverse()) if (!items.some((t) => t.id === e.id)) opciones.unshift({ value: e.id, label: cfg.etiqueta(e) });
    if (hayMas) opciones.push({ value: MAS, label: AVISO_MAS, disabled: true });
    return opciones;
  };

  function Selector({ value, onChange, filtros = {}, ...resto }: PropsSelectorRemoto & { value: string | null; onChange: (t: T | null) => void; filtros?: Filtros }) {
    const qc = useQueryClient();
    const [abierto, setAbierto] = useState(false);
    const [busqueda, setBusqueda] = useState('');
    const elegido = usePorId([value])[value ?? ''];
    const { items, hayMas } = useBusqueda(busqueda, elegido ? [cfg.etiqueta(elegido)] : [], filtros, abierto);
    return (
      <Select
        {...resto}
        searchable
        data={opcionesDe(items, elegido ? [elegido] : [], hayMas)}
        value={elegido ? value : null}
        searchValue={busqueda}
        onSearchChange={setBusqueda}
        filter={({ options }) => options}
        onDropdownOpen={() => setAbierto(true)}
        onDropdownClose={() => setAbierto(false)}
        onChange={(id) => {
          const t = items.find((x) => x.id === id) ?? (elegido?.id === id ? elegido : undefined);
          if (t) qc.setQueryData(claveId(t.id), t);
          onChange(t ?? null);
        }}
      />
    );
  }

  function SelectorVarios({ value, onChange, filtros = {}, ...resto }: PropsSelectorRemoto & { value: string[]; onChange: (ids: string[]) => void; filtros?: Filtros }) {
    const qc = useQueryClient();
    const [abierto, setAbierto] = useState(false);
    const [busqueda, setBusqueda] = useState('');
    const { datos: porIdMap, faltan } = usePorIdConFaltantes(value);
    // Un elegido que ya no existe (borrado, otra empresa) sale de la lista: si no, filtraría sin verse (E67c)
    const claveFaltan = faltan.join(',');
    useEffect(() => {
      if (claveFaltan) onChange(value.filter((id) => !faltan.includes(id)));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [claveFaltan]);
    const elegidos = value.map((id) => porIdMap[id]).filter((t): t is T => !!t);
    const { items, hayMas } = useBusqueda(busqueda, [], filtros, abierto);
    return (
      <MultiSelect
        {...resto}
        searchable
        data={opcionesDe(items, elegidos, hayMas)}
        value={value.filter((id) => porIdMap[id])}
        searchValue={busqueda}
        onSearchChange={setBusqueda}
        filter={({ options }) => options}
        onDropdownOpen={() => setAbierto(true)}
        onDropdownClose={() => setAbierto(false)}
        onChange={(ids) => {
          for (const t of items) if (ids.includes(t.id)) qc.setQueryData(claveId(t.id), t);
          onChange(ids.filter((id) => id !== MAS));
        }}
      />
    );
  }

  return { porId, usePorId, Selector, SelectorVarios, claveId };
}
