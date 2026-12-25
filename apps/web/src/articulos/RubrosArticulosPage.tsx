import { Button, Modal } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { estado, Maestro } from '../abm/Maestro';
import { api } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import type { CampoAbm } from '../abm/tipos';
import { EditorEscalas } from './EditorEscalas';

export interface RubroArticulo { id: string; nombre: string; activo: boolean; comisionPct?: string | null }

/** E107: porcentaje de comisión del artículo o del rubro (vacío = el del rubro o el del vendedor). */
export const CAMPO_COMISION: CampoAbm = {
  nombre: 'comisionPct', etiqueta: 'Comisión (%)', tipo: 'numero', ayuda: 'Prevalece sobre el del vendedor (el del artículo, sobre el del rubro). Vacío = usa el del rubro o el del vendedor',
  validar: (v) => (Number(v) < 0 || Number(v) > 100 ? 'El porcentaje debe estar entre 0 y 100' : null),
};

/** E138: la comisión propia en las tablas de artículos y rubros. */
export const columnaComision = (v: string | null | undefined) => (v == null ? '—' : `${Number(v).toLocaleString('es-AR')} %`);

/** E127: en el rubro la ayuda no menciona «el del rubro». */
export const CAMPO_COMISION_RUBRO: CampoAbm = { ...CAMPO_COMISION, ayuda: 'Prevalece sobre el del vendedor (salvo que el artículo tenga el suyo). Vacío = usa el del vendedor' };

/** Rubros activos para elegir en los artículos (E56). */
export const useRubrosArticulos = () =>
  useQuery({ queryKey: ['/rubros-articulos', { activos: '1' }], queryFn: () => api<RubroArticulo[]>('/rubros-articulos', { query: { activos: '1' } }) }).data ?? [];

/** E56: rubros de artículos, con sus escalas de descuento por cantidad. */
export function RubrosArticulosPage() {
  const { puede } = useAuth();
  const [escalas, setEscalas] = useState<RubroArticulo | null>(null);
  return (
    <>
      <Maestro<RubroArticulo>
        config={{
          titulo: 'Rubros de artículos',
          ruta: '/rubros-articulos',
          permisoEditar: 'articulo.editar',
          valoresNuevos: { activo: true },
          campos: [
            { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'texto', requerido: true },
            CAMPO_COMISION_RUBRO,
            { nombre: 'activo', etiqueta: 'Activo', tipo: 'booleano' },
          ],
          columnas: [
            { campo: 'nombre', titulo: 'Nombre' },
            { campo: 'comisionPct', titulo: 'Comisión', render: (r) => columnaComision(r.comisionPct) },
            { campo: 'activo', titulo: 'Estado', render: (r) => estado(r.activo) },
            ...(puede('articulo.editar') ? [{ campo: 'id' as const, titulo: 'Descuentos por cantidad', render: (r: RubroArticulo) => <Button size="compact-xs" variant="subtle" onClick={(e) => { e.stopPropagation(); setEscalas(r); }}>{`Escalas de ${r.nombre}`}</Button> }] : []),
          ],
        }}
      />
      <Modal opened={!!escalas} onClose={() => setEscalas(null)} title={`Descuentos por cantidad de ${escalas?.nombre ?? ''}`}>
        {escalas && (puede('articulo.editar') ? <EditorEscalas url={`/rubros-articulos/${escalas.id}/escalas`} /> : null)}
      </Modal>
    </>
  );
}
