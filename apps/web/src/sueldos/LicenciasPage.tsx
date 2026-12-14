import { Alert, Button, Group, Modal, NumberInput, Paper, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { formatoFecha, hoy } from '../compras/formato';
import { errorConsulta, useOperacion } from '../tesoreria/comun';
import { useEmpleados } from './comun';

export type TipoLicencia = 'NACIMIENTO' | 'MATRIMONIO' | 'FALLECIMIENTO' | 'FALLECIMIENTO_HERMANO' | 'EXAMEN' | 'SIN_GOCE';
export interface Licencia { id: string; empleadoId: string; legajo: number; nombre: string; tipo: TipoLicencia; desde: string; hasta: string; dias: number; observaciones: string | null }
export interface DatosLicencia { empleadoId: string; tipo: TipoLicencia; desde: string; hasta: string; observaciones?: string }

export const TIPOS_LICENCIA: Record<TipoLicencia, string> = {
  NACIMIENTO: 'Nacimiento de hijo', MATRIMONIO: 'Matrimonio', FALLECIMIENTO: 'Fallecimiento de cónyuge, hijo o padres', FALLECIMIENTO_HERMANO: 'Fallecimiento de hermano',
  EXAMEN: 'Examen', SIN_GOCE: 'Sin goce de haberes',
};

const diasEntre = (desde: string, hasta: string) => (desde && hasta && hasta >= desde ? Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000) + 1 : 0);

export function TablaLicencias({ licencias, onEditar, onEliminar }: { licencias: Licencia[]; onEditar?: (l: Licencia) => void; onEliminar?: (l: Licencia) => void }) {
  if (!licencias.length) return <Text size="sm" c="dimmed">No hay licencias cargadas en el año.</Text>;
  return (
    <Table withTableBorder striped>
      <Table.Thead><Table.Tr><Table.Th>Legajo</Table.Th><Table.Th>Empleado</Table.Th><Table.Th>Tipo</Table.Th><Table.Th>Desde</Table.Th><Table.Th>Hasta</Table.Th><Table.Th ta="right">Días</Table.Th><Table.Th>Observaciones</Table.Th><Table.Th /></Table.Tr></Table.Thead>
      <Table.Tbody>
        {licencias.map((l) => (
          <Table.Tr key={l.id}>
            <Table.Td>{l.legajo}</Table.Td><Table.Td>{l.nombre}</Table.Td><Table.Td>{TIPOS_LICENCIA[l.tipo]}</Table.Td>
            <Table.Td>{formatoFecha(l.desde)}</Table.Td><Table.Td>{formatoFecha(l.hasta)}</Table.Td><Table.Td ta="right">{l.dias}</Table.Td><Table.Td>{l.observaciones}</Table.Td>
            <Table.Td>
              <Group gap={4} wrap="nowrap">
                {onEditar && <Button size="compact-xs" variant="subtle" onClick={() => onEditar(l)}>Editar</Button>}
                {onEliminar && <Button size="compact-xs" variant="subtle" color="red" onClick={() => onEliminar(l)}>Eliminar</Button>}
              </Group>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

/** Alta o edición de una licencia (días corridos). */
export function DialogoLicencia({ empleados, inicial, avisos, onGuardar, enviando, editando }: {
  empleados: { id: string; legajo: number; apellido: string; nombre: string }[]; inicial?: Partial<DatosLicencia>; avisos?: string[]; onGuardar: (d: DatosLicencia) => void; enviando?: boolean; editando?: boolean;
}) {
  const [d, setD] = useState<Partial<DatosLicencia>>({ desde: '', hasta: '', ...inicial });
  const dias = diasEntre(d.desde ?? '', d.hasta ?? '');
  return (
    <Stack>
      <Select label="Empleado" searchable disabled={editando} value={d.empleadoId ?? null} onChange={(v) => setD({ ...d, empleadoId: v ?? undefined })}
        data={empleados.map((e) => ({ value: e.id, label: `${e.legajo} · ${e.apellido}, ${e.nombre}` }))} />
      <Select label="Tipo" value={d.tipo ?? null} onChange={(v) => setD({ ...d, tipo: (v ?? undefined) as TipoLicencia | undefined })}
        data={Object.entries(TIPOS_LICENCIA).map(([value, label]) => ({ value, label }))} />
      <Group grow>
        <TextInput type="date" label="Desde" value={d.desde} onChange={(e) => setD({ ...d, desde: e.currentTarget.value })} />
        <TextInput type="date" label="Hasta" value={d.hasta} onChange={(e) => setD({ ...d, hasta: e.currentTarget.value })} />
      </Group>
      <Text fw={600}>{dias} días</Text>
      <TextInput label="Observaciones" maxLength={200} value={d.observaciones ?? ''} onChange={(e) => setD({ ...d, observaciones: e.currentTarget.value })} />
      {avisos?.map((a) => <Alert key={a} color="yellow">{a}</Alert>)}
      <Group justify="flex-end">
        <Button disabled={!dias || !d.empleadoId || !d.tipo} loading={enviando}
          onClick={() => onGuardar({ empleadoId: d.empleadoId!, tipo: d.tipo!, desde: d.desde!, hasta: d.hasta!, observaciones: d.observaciones?.trim() || undefined })}>Guardar</Button>
      </Group>
    </Stack>
  );
}

export function LicenciasPage() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const op = useOperacion();
  const editable = puede('sueldos.liquidar');
  const [anio, setAnio] = useState(Number(hoy().slice(0, 4)));
  const q = useQuery({ queryKey: ['/sueldos/licencias', anio], queryFn: () => api<Licencia[]>('/sueldos/licencias', { query: { anio } }) });
  const empleados = useEmpleados();
  const [dialogo, setDialogo] = useState<{ id?: string; inicial?: Partial<DatosLicencia> } | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const refrescar = () => void qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('/sueldos') });
  const guardar = async (d: DatosLicencia) => {
    const r = await op.ejecutar(() => api<{ id: string; avisos: string[] }>(dialogo?.id ? `/sueldos/licencias/${dialogo.id}` : '/sueldos/licencias', { metodo: dialogo?.id ? 'PUT' : 'POST', body: d }), () => 'Licencia guardada');
    if (!r) return;
    refrescar();
    // Con avisos el diálogo queda abierto editando la licencia guardada
    if (r.avisos.length) { setAvisos(r.avisos); setDialogo({ id: r.id, inicial: d }); } else setDialogo(null);
  };
  const eliminar = async (l: Licencia) => {
    if (!window.confirm(`¿Eliminar la licencia de ${l.nombre} del ${formatoFecha(l.desde)} al ${formatoFecha(l.hasta)}?`)) return;
    if (await op.ejecutar(() => api(`/sueldos/licencias/${l.id}`, { metodo: 'DELETE' }), () => 'Licencia eliminada')) refrescar();
  };
  const activos = (empleados.data ?? []).filter((e) => e.activo || e.id === dialogo?.inicial?.empleadoId);
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Licencias</Title>
        <Group>
          <NumberInput aria-label="Año" value={anio} onChange={(v) => setAnio(Number(v) || anio)} w={110} />
          {editable && <Button onClick={() => { setAvisos([]); setDialogo({}); }}>Nueva licencia</Button>}
        </Group>
      </Group>
      <Text size="sm" c="dimmed" mb="xs">Licencias especiales del art. 158 LCT y licencias sin goce. Las sin goce descuentan sus días en la liquidación mensual, la final y el SAC.</Text>
      {errorConsulta(q.error)}
      <TablaLicencias licencias={q.data ?? []}
        onEditar={editable ? (l) => { setAvisos([]); setDialogo({ id: l.id, inicial: { empleadoId: l.empleadoId, tipo: l.tipo, desde: l.desde, hasta: l.hasta, observaciones: l.observaciones ?? undefined } }); } : undefined}
        onEliminar={editable ? eliminar : undefined} />
      {!dialogo && op.alerta}
      <Modal opened={!!dialogo} onClose={() => setDialogo(null)} title={dialogo?.id ? 'Editar licencia' : 'Nueva licencia'}>
        {dialogo && (
          <>
            <DialogoLicencia key={dialogo.id ?? 'nueva'} empleados={activos} inicial={dialogo.inicial} avisos={avisos} onGuardar={guardar} enviando={op.enviando} editando={!!dialogo.id} />
            {op.alerta}
            {avisos.length > 0 && <Text size="xs" c="dimmed" mt="xs">La licencia se guardó con avisos. Cierre esta ventana para continuar.</Text>}
          </>
        )}
      </Modal>
    </Paper>
  );
}
