import { Alert, Button, Group, Modal, NumberInput, Paper, SegmentedControl, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { formatoFecha, hoy } from '../compras/formato';
import { errorConsulta, useOperacion } from '../tesoreria/comun';
import { TIPOS_LICENCIA, TipoLicencia } from './LicenciasPage';

export type ClaseSolicitud = 'VACACIONES' | 'LICENCIA';
export type EstadoSolicitud = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA' | 'CANCELADA';
export interface Solicitud {
  id: string; empleadoId: string; legajo: number | null; nombre: string | null; clase: ClaseSolicitud; tipoLicencia: TipoLicencia | null; anio: number | null; desde: string; hasta: string; dias: number;
  observaciones: string | null; estado: EstadoSolicitud; solicitadoPor: string | null; solicitadoPorNombre: string | null; propia: boolean; motivoRechazo: string | null; resueltoPorNombre: string | null;
  vacacionPeriodoId: string | null; licenciaId: string | null;
}
export interface DatosSolicitud { empleadoId: string; clase: ClaseSolicitud; tipoLicencia?: TipoLicencia; anio?: number; desde: string; hasta: string; observaciones?: string }
type EmpleadoCorto = { id: string; legajo: number; apellido: string; nombre: string };

export const ESTADOS_SOLICITUD: Record<EstadoSolicitud, string> = { PENDIENTE: 'Pendiente', APROBADA: 'Aprobada', RECHAZADA: 'Rechazada', CANCELADA: 'Cancelada' };
const COLOR: Record<EstadoSolicitud, string> = { PENDIENTE: 'yellow', APROBADA: 'green', RECHAZADA: 'red', CANCELADA: 'dimmed' };

const diasEntre = (desde: string, hasta: string) => (desde && hasta && hasta >= desde ? Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000) + 1 : 0);
const queEs = (s: Solicitud) => (s.clase === 'VACACIONES' ? `Vacaciones ${s.anio}` : `Licencia: ${TIPOS_LICENCIA[s.tipoLicencia!]}`);

export function TablaSolicitudes({ solicitudes, puedeResolver, onAprobar, onRechazar, onCancelar }: {
  solicitudes: Solicitud[]; puedeResolver?: boolean; onAprobar: (s: Solicitud) => void; onRechazar: (s: Solicitud) => void; onCancelar: (s: Solicitud) => void;
}) {
  if (!solicitudes.length) return <Text size="sm" c="dimmed">No hay solicitudes.</Text>;
  return (
    <Table withTableBorder striped>
      <Table.Thead><Table.Tr><Table.Th>Legajo</Table.Th><Table.Th>Empleado</Table.Th><Table.Th>Pedido</Table.Th><Table.Th>Desde</Table.Th><Table.Th>Hasta</Table.Th><Table.Th ta="right">Días</Table.Th><Table.Th>Observaciones</Table.Th><Table.Th>Pidió</Table.Th><Table.Th>Estado</Table.Th><Table.Th /></Table.Tr></Table.Thead>
      <Table.Tbody>
        {solicitudes.map((s) => {
          const pendiente = s.estado === 'PENDIENTE';
          return (
            <Table.Tr key={s.id}>
              <Table.Td>{s.legajo}</Table.Td><Table.Td>{s.nombre}</Table.Td><Table.Td>{queEs(s)}</Table.Td>
              <Table.Td>{formatoFecha(s.desde)}</Table.Td><Table.Td>{formatoFecha(s.hasta)}</Table.Td><Table.Td ta="right">{s.dias}</Table.Td><Table.Td>{s.observaciones}</Table.Td>
              <Table.Td>{s.solicitadoPorNombre}</Table.Td>
              <Table.Td><Text size="sm" c={COLOR[s.estado]} title={s.resueltoPorNombre ? `Resolvió: ${s.resueltoPorNombre}` : undefined}>{ESTADOS_SOLICITUD[s.estado]}{s.motivoRechazo ? `: ${s.motivoRechazo}` : ''}</Text></Table.Td>
              <Table.Td>
                <Group gap={4} wrap="nowrap">
                  {pendiente && puedeResolver && !s.propia && <>
                    <Button size="compact-xs" variant="subtle" onClick={() => onAprobar(s)}>Aprobar</Button>
                    <Button size="compact-xs" variant="subtle" color="red" onClick={() => onRechazar(s)}>Rechazar</Button>
                  </>}
                  {pendiente && s.propia && <Button size="compact-xs" variant="subtle" color="gray" onClick={() => onCancelar(s)}>Cancelar</Button>}
                </Group>
              </Table.Td>
            </Table.Tr>
          );
        })}
      </Table.Tbody>
    </Table>
  );
}

/** Pedido de vacaciones (con año) o licencia (con tipo), en días corridos. */
export function DialogoSolicitud({ empleados, inicial, avisos, onGuardar, enviando }: {
  empleados: EmpleadoCorto[]; inicial?: Partial<DatosSolicitud>; avisos?: string[]; onGuardar: (d: DatosSolicitud) => void; enviando?: boolean;
}) {
  const [d, setD] = useState<Partial<DatosSolicitud>>({ clase: 'VACACIONES', desde: '', hasta: '', ...inicial });
  const dias = diasEntre(d.desde ?? '', d.hasta ?? '');
  const completo = !!dias && !!d.empleadoId && (d.clase === 'VACACIONES' ? !!d.anio : !!d.tipoLicencia);
  return (
    <Stack>
      <Select label="Empleado" searchable value={d.empleadoId ?? null} onChange={(v) => setD({ ...d, empleadoId: v ?? undefined })}
        data={empleados.map((e) => ({ value: e.id, label: `${e.legajo} · ${e.apellido}, ${e.nombre}` }))} />
      <SegmentedControl value={d.clase} onChange={(v) => setD({ ...d, clase: v as ClaseSolicitud })} data={[{ value: 'VACACIONES', label: 'Vacaciones' }, { value: 'LICENCIA', label: 'Licencia' }]} />
      {d.clase === 'VACACIONES'
        ? <NumberInput label="Año de las vacaciones" value={d.anio ?? ''} onChange={(v) => setD({ ...d, anio: Number(v) || undefined })} />
        : <Select label="Tipo de licencia" value={d.tipoLicencia ?? null} onChange={(v) => setD({ ...d, tipoLicencia: (v ?? undefined) as TipoLicencia | undefined })}
            data={Object.entries(TIPOS_LICENCIA).map(([value, label]) => ({ value, label }))} />}
      <Group grow>
        <TextInput type="date" label="Desde" value={d.desde} onChange={(e) => setD({ ...d, desde: e.currentTarget.value })} />
        <TextInput type="date" label="Hasta" value={d.hasta} onChange={(e) => setD({ ...d, hasta: e.currentTarget.value })} />
      </Group>
      <Text fw={600}>{dias} días</Text>
      <TextInput label="Observaciones" maxLength={200} value={d.observaciones ?? ''} onChange={(e) => setD({ ...d, observaciones: e.currentTarget.value })} />
      {avisos?.map((a) => <Alert key={a} color="yellow">{a}</Alert>)}
      <Group justify="flex-end">
        <Button disabled={!completo} loading={enviando}
          onClick={() => onGuardar({ empleadoId: d.empleadoId!, clase: d.clase!, ...(d.clase === 'VACACIONES' ? { anio: d.anio } : { tipoLicencia: d.tipoLicencia }), desde: d.desde!, hasta: d.hasta!, observaciones: d.observaciones?.trim() || undefined })}>Pedir</Button>
      </Group>
    </Stack>
  );
}

export function DialogoRechazo({ onRechazar, enviando }: { onRechazar: (motivo: string) => void; enviando?: boolean }) {
  const [motivo, setMotivo] = useState('');
  return (
    <Stack>
      <TextInput label="Motivo" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.currentTarget.value)} />
      <Group justify="flex-end"><Button color="red" disabled={!motivo.trim()} loading={enviando} onClick={() => onRechazar(motivo.trim())}>Rechazar</Button></Group>
    </Stack>
  );
}

export function SolicitudesPage() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const op = useOperacion();
  const verTodas = puede('sueldos.ver');
  const resolver = puede('sueldos.liquidar');
  const pedir = puede('sueldos.solicitar');
  const [estado, setEstado] = useState<EstadoSolicitud | 'TODAS'>('PENDIENTE');
  const q = useQuery({
    queryKey: ['/sueldos/solicitudes', verTodas, estado],
    queryFn: () => (verTodas ? api<Solicitud[]>('/sueldos/solicitudes', { query: estado === 'TODAS' ? {} : { estado } }) : api<Solicitud[]>('/sueldos/solicitudes/mias')),
  });
  const empleados = useQuery({ queryKey: ['/sueldos/solicitudes/empleados'], queryFn: () => api<EmpleadoCorto[]>('/sueldos/solicitudes/empleados'), enabled: pedir });
  const [nueva, setNueva] = useState(false);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [rechazando, setRechazando] = useState<Solicitud | null>(null);
  const refrescar = () => void qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('/sueldos') });
  const guardar = async (d: DatosSolicitud) => {
    const r = await op.ejecutar(() => api<{ id: string; avisos: string[] }>('/sueldos/solicitudes', { metodo: 'POST', body: d }), () => 'Solicitud enviada');
    if (!r) return;
    refrescar();
    if (r.avisos.length) setAvisos(r.avisos); else setNueva(false);
  };
  const aprobar = async (s: Solicitud) => {
    if (!window.confirm(`¿Aprobar ${queEs(s).toLowerCase()} de ${s.nombre} del ${formatoFecha(s.desde)} al ${formatoFecha(s.hasta)}?`)) return;
    const r = await op.ejecutar(() => api<{ avisos: string[] }>(`/sueldos/solicitudes/${s.id}/aprobar`, { metodo: 'POST' }), (x) => (x.avisos.length ? `Solicitud aprobada. ${x.avisos.join('. ')}` : 'Solicitud aprobada'));
    if (r) refrescar();
  };
  const rechazar = async (motivo: string) => {
    if (await op.ejecutar(() => api(`/sueldos/solicitudes/${rechazando!.id}/rechazar`, { metodo: 'POST', body: { motivo } }), () => 'Solicitud rechazada')) { setRechazando(null); refrescar(); }
  };
  const cancelar = async (s: Solicitud) => {
    if (!window.confirm('¿Cancelar la solicitud?')) return;
    if (await op.ejecutar(() => api(`/sueldos/solicitudes/${s.id}/cancelar`, { metodo: 'POST' }), () => 'Solicitud cancelada')) refrescar();
  };
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Solicitudes</Title>
        <Group>
          {verTodas && <Select aria-label="Estado" w={150} value={estado} onChange={(v) => setEstado((v ?? 'PENDIENTE') as EstadoSolicitud | 'TODAS')}
            data={[...Object.entries(ESTADOS_SOLICITUD).map(([value, label]) => ({ value, label })), { value: 'TODAS', label: 'Todas' }]} />}
          {pedir && <Button onClick={() => { setAvisos([]); setNueva(true); }}>Nueva solicitud</Button>}
        </Group>
      </Group>
      <Text size="sm" c="dimmed" mb="xs">Pedidos de vacaciones y licencias. Al aprobarse se cargan como período de vacaciones o licencia del empleado; nadie aprueba sus propias solicitudes.</Text>
      {errorConsulta(q.error)}
      <TablaSolicitudes solicitudes={q.data ?? []} puedeResolver={resolver} onAprobar={aprobar} onRechazar={(s) => setRechazando(s)} onCancelar={cancelar} />
      {!nueva && !rechazando && op.alerta}
      <Modal opened={nueva} onClose={() => setNueva(false)} title="Nueva solicitud">
        {nueva && (
          <>
            <DialogoSolicitud empleados={empleados.data ?? []} inicial={{ anio: Number(hoy().slice(0, 4)) }} avisos={avisos} onGuardar={guardar} enviando={op.enviando} />
            {op.alerta}
            {avisos.length > 0 && <Text size="xs" c="dimmed" mt="xs">La solicitud se envió con avisos. Cierre esta ventana para continuar.</Text>}
          </>
        )}
      </Modal>
      <Modal opened={!!rechazando} onClose={() => setRechazando(null)} title="Rechazar solicitud">
        {rechazando && <><DialogoRechazo onRechazar={rechazar} enviando={op.enviando} />{op.alerta}</>}
      </Modal>
    </Paper>
  );
}
