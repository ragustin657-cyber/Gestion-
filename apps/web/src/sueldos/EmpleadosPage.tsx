import { Badge, Button, Checkbox, Group, Modal, NumberInput, Paper, Radio, Select, SimpleGrid, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { GananciasEmpleado, ImportarF572 } from './GananciasPages';
import { formatoFecha, formatoMoneda, hoy } from '../compras/formato';
import { useCentrosCosto } from '../contabilidad/comun';
import { errorConsulta, useOperacion } from '../tesoreria/comun';
import { Empleado, formatoCuil, useConvenios, useEmpleados } from './comun';
import { DatosBaja, DialogoBaja } from './DialogoBaja';
import { useNavigate } from 'react-router-dom';

type Form = {
  id?: string; apellido: string; nombre: string; cuil: string; domicilio: string; fechaIngreso: string; fechaEgreso: string; categoriaId: string | null; centroCostoId: string | null;
  afiliadoSindicato: boolean; obraSocial: string; formaPago: 'EFECTIVO' | 'TRANSFERENCIA'; cbu: string; activo: boolean;
  codigoSituacion: number; codigoCondicion: number; codigoActividad: number; codigoModalidad: number; codigoZona: number | null; codigoObraSocial: string;
  conyuge: boolean; cantidadHijos: number; adherentesObraSocial: number; trabajadorConvencionado: boolean; pagoQuincenal: boolean;
};
const vacio: Form = { apellido: '', nombre: '', cuil: '', domicilio: '', fechaIngreso: '', fechaEgreso: '', categoriaId: null, centroCostoId: null, afiliadoSindicato: true, obraSocial: '', formaPago: 'TRANSFERENCIA', cbu: '', activo: true,
  codigoSituacion: 1, codigoCondicion: 1, codigoActividad: 49, codigoModalidad: 8, codigoZona: null, codigoObraSocial: '000000', conyuge: false, cantidadHijos: 0, adherentesObraSocial: 0, trabajadorConvencionado: true, pagoQuincenal: false };

type PeriodoFicha = { anio: number; desde: string; hasta: string; dias: number; diasSaldo: number; liquidado: boolean };
/** Período en la ficha, con los días hábiles que descuenta si difieren de los corridos (E94). */
export const textoPeriodoEmpleado = (p: PeriodoFicha) =>
  `${formatoFecha(p.desde)} al ${formatoFecha(p.hasta)} · ${p.dias} días${p.diasSaldo !== p.dias ? ` (${p.diasSaldo} hábiles)` : ''} (${p.anio})${p.liquidado ? ' · pagado' : ''}`;

/** Saldos por año y períodos de vacaciones del empleado (ficha). */
function VacacionesEmpleado({ empleadoId }: { empleadoId: string }) {
  const q = useQuery({ queryKey: ['/sueldos/empleados/vacaciones', empleadoId], queryFn: () => api<{ saldos: { anio: number; corresponden: number; tomados: number; pendientes: number }[]; periodos: (PeriodoFicha & { id: string })[] }>(`/sueldos/empleados/${empleadoId}/vacaciones`) });
  if (!q.data) return null;
  return (
    <Stack gap={4}>
      <Title order={5}>Vacaciones</Title>
      {q.data.saldos.map((x) => <Text key={x.anio} size="sm">{x.anio}: corresponden {x.corresponden} · tomados {x.tomados} · pendientes <Text span c={x.pendientes < 0 ? 'red' : undefined} fw={600}>{x.pendientes}</Text></Text>)}
      {q.data.periodos.map((p) => <Text key={p.id} size="xs" c="dimmed">{textoPeriodoEmpleado(p)}</Text>)}
    </Stack>
  );
}

export interface EmbargoFila { id: string; tipo: 'COMUN' | 'ALIMENTOS'; juzgado: string; expediente: string; fechaOficio: string; desde: string; montoTotal: string | null; porcentaje: string | null; importeMensual: string | null; fechaLevantamiento: string | null; retenido: string; saldo: string | null; estado: 'VIGENTE' | 'CANCELADO' | 'LEVANTADO' }
export interface DatosEmbargo { tipo: 'COMUN' | 'ALIMENTOS'; juzgado: string; expediente: string; fechaOficio: string; desde: string; montoTotal: number | null; porcentaje: number | null; importeMensual: number | null }
const ESTADOS_EMBARGO: Record<EmbargoFila['estado'], [string, string]> = { VIGENTE: ['Vigente', 'blue'], CANCELADO: ['Cancelado', 'green'], LEVANTADO: ['Levantado', 'gray'] };
const tipoEmbargo = (f: EmbargoFila) => f.tipo === 'COMUN' ? 'Común' : `Alimentos · ${f.porcentaje ? `${f.porcentaje.replace('.', ',')} %` : formatoMoneda(f.importeMensual ?? '0')}`;

/** Embargos del empleado: retenido, saldo y estado (E88). */
export function TablaEmbargos({ filas, onLevantar, onEliminar }: { filas: EmbargoFila[]; onLevantar?: (f: EmbargoFila) => void; onEliminar?: (f: EmbargoFila) => void }) {
  return (
    <Table withTableBorder striped>
      <Table.Thead><Table.Tr><Table.Th>Expediente</Table.Th><Table.Th>Juzgado</Table.Th><Table.Th>Tipo</Table.Th><Table.Th>Oficio</Table.Th><Table.Th ta="right">Monto</Table.Th><Table.Th ta="right">Retenido</Table.Th><Table.Th ta="right">Saldo</Table.Th><Table.Th>Estado</Table.Th><Table.Th /></Table.Tr></Table.Thead>
      <Table.Tbody>
        {filas.map((f) => (
          <Table.Tr key={f.id}>
            <Table.Td>{f.expediente}</Table.Td><Table.Td>{f.juzgado}</Table.Td><Table.Td>{tipoEmbargo(f)}</Table.Td><Table.Td>{formatoFecha(f.fechaOficio)}</Table.Td>
            <Table.Td ta="right">{f.montoTotal ? formatoMoneda(f.montoTotal) : '—'}</Table.Td><Table.Td ta="right">{formatoMoneda(f.retenido)}</Table.Td><Table.Td ta="right">{f.saldo ? formatoMoneda(f.saldo) : '—'}</Table.Td>
            <Table.Td><Badge variant="light" color={ESTADOS_EMBARGO[f.estado][1]}>{ESTADOS_EMBARGO[f.estado][0]}</Badge></Table.Td>
            <Table.Td>
              <Group gap={4} wrap="nowrap">
                {onEliminar && Number(f.retenido) === 0 && f.estado === 'VIGENTE' && <Button size="compact-xs" variant="subtle" color="red" onClick={() => onEliminar(f)}>Eliminar</Button>}
                {onLevantar && f.estado === 'VIGENTE' && <Button size="compact-xs" variant="subtle" onClick={() => onLevantar(f)}>Levantar</Button>}
              </Group>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

/** Alta de un embargo: común con monto total, o cuota alimentaria por porcentaje o importe mensual. */
export function FormEmbargo({ onGuardar, enviando }: { onGuardar: (d: DatosEmbargo) => void; enviando?: boolean }) {
  const [d, setD] = useState<{ tipo: 'COMUN' | 'ALIMENTOS'; juzgado: string; expediente: string; fechaOficio: string; desde: string; montoTotal: number | ''; porcentaje: number | ''; importeMensual: number | '' }>(
    { tipo: 'COMUN', juzgado: '', expediente: '', fechaOficio: '', desde: hoy().slice(0, 7), montoTotal: '', porcentaje: '', importeMensual: '' });
  const n = (v: number | '') => (v === '' ? null : v);
  const comun = d.tipo === 'COMUN';
  return (
    <Stack>
      <Radio.Group label="Tipo" value={d.tipo} onChange={(v) => setD({ ...d, tipo: v as 'COMUN' | 'ALIMENTOS' })}>
        <Group mt={4}><Radio value="COMUN" label="Común" /><Radio value="ALIMENTOS" label="Cuota alimentaria" /></Group>
      </Radio.Group>
      <TextInput label="Juzgado" value={d.juzgado} onChange={(e) => setD({ ...d, juzgado: e.currentTarget.value })} />
      <TextInput label="Expediente" value={d.expediente} onChange={(e) => setD({ ...d, expediente: e.currentTarget.value })} />
      <Group grow>
        <TextInput type="date" label="Fecha del oficio" value={d.fechaOficio} onChange={(e) => setD({ ...d, fechaOficio: e.currentTarget.value })} />
        <TextInput type="month" label="Retener desde" value={d.desde} onChange={(e) => setD({ ...d, desde: e.currentTarget.value })} />
      </Group>
      {comun
        ? <NumberInput label="Monto total" value={d.montoTotal} onChange={(v) => setD({ ...d, montoTotal: v === '' ? '' : Number(v) })} decimalSeparator="," thousandSeparator="." decimalScale={2} min={0} description="Se retiene hasta el límite legal (Decreto 484/87) cada mes hasta cubrirlo" />
        : <Group grow>
          <NumberInput label="Porcentaje" value={d.porcentaje} onChange={(v) => setD({ ...d, porcentaje: v === '' ? '' : Number(v), importeMensual: '' })} decimalSeparator="," decimalScale={4} min={0} max={100} suffix=" %" />
          <NumberInput label="Importe mensual" value={d.importeMensual} onChange={(v) => setD({ ...d, importeMensual: v === '' ? '' : Number(v), porcentaje: '' })} decimalSeparator="," thousandSeparator="." decimalScale={2} min={0} />
        </Group>}
      <Button loading={enviando} onClick={() => onGuardar({ tipo: d.tipo, juzgado: d.juzgado, expediente: d.expediente, fechaOficio: d.fechaOficio, desde: d.desde,
        montoTotal: comun ? n(d.montoTotal) : null, porcentaje: comun ? null : n(d.porcentaje), importeMensual: comun ? null : n(d.importeMensual) })}>Guardar embargo</Button>
    </Stack>
  );
}

function EmbargosEmpleado({ empleadoId, editable }: { empleadoId: string; editable: boolean }) {
  const op = useOperacion();
  const qc = useQueryClient();
  const clave = ['/sueldos/empleados/embargos', empleadoId];
  const q = useQuery({ queryKey: clave, queryFn: () => api<EmbargoFila[]>(`/sueldos/empleados/${empleadoId}/embargos`) });
  const [alta, setAlta] = useState(false);
  const [levantar, setLevantar] = useState<{ fila: EmbargoFila; fecha: string } | null>(null);
  const refrescar = () => void qc.invalidateQueries({ queryKey: clave });
  return (
    <Stack gap={4}>
      <Group justify="space-between"><Title order={5}>Embargos</Title>{editable && <Button size="compact-xs" variant="light" onClick={() => setAlta(true)}>Nuevo embargo</Button>}</Group>
      {errorConsulta(q.error)}
      {op.alerta}
      {q.data && q.data.length > 0 && <TablaEmbargos filas={q.data} onLevantar={editable ? (f) => setLevantar({ fila: f, fecha: hoy() }) : undefined}
        onEliminar={editable ? async (f) => { if (await op.ejecutar(() => api(`/sueldos/embargos/${f.id}`, { metodo: 'DELETE' }), () => 'Embargo eliminado')) refrescar(); } : undefined} />}
      <Modal opened={alta} onClose={() => setAlta(false)} title="Nuevo embargo">
        {op.alerta}
        <FormEmbargo enviando={op.enviando} onGuardar={async (d) => { if (await op.ejecutar(() => api(`/sueldos/empleados/${empleadoId}/embargos`, { metodo: 'POST', body: d }), () => 'Embargo guardado')) { setAlta(false); refrescar(); } }} />
      </Modal>
      <Modal opened={!!levantar} onClose={() => setLevantar(null)} title={levantar ? `Levantar embargo Expte. ${levantar.fila.expediente}` : ''}>
        {levantar && (
          <Stack>
            <TextInput type="date" label="Fecha de levantamiento" value={levantar.fecha} onChange={(e) => setLevantar({ ...levantar, fecha: e.currentTarget.value })} />
            <Text size="xs" c="dimmed">Las liquidaciones con fecha de pago posterior ya no retienen este embargo.</Text>
            {op.alerta}
            <Button loading={op.enviando} onClick={async () => { if (await op.ejecutar(() => api(`/sueldos/embargos/${levantar.fila.id}/levantar`, { metodo: 'POST', body: { fecha: levantar.fecha } }), () => 'Embargo levantado')) { setLevantar(null); refrescar(); } }}>Levantar</Button>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}

export interface ReduccionFila { id: string; empleadoId: string; regimen: string; porcentaje: string; desde: string; hasta: string | null }
export interface DatosReduccion { regimen: string; porcentaje: number | null; desde: string; hasta: string | null }
const mesAnio = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;

/** Reducciones de contribuciones de seguridad social por regímenes promocionales (E90). */
export function TablaReducciones({ filas, onEliminar }: { filas: ReduccionFila[]; onEliminar?: (f: ReduccionFila) => void }) {
  return (
    <Table withTableBorder striped>
      <Table.Thead><Table.Tr><Table.Th>Régimen</Table.Th><Table.Th ta="right">Reducción</Table.Th><Table.Th>Desde</Table.Th><Table.Th>Hasta</Table.Th><Table.Th /></Table.Tr></Table.Thead>
      <Table.Tbody>
        {filas.map((f) => (
          <Table.Tr key={f.id}>
            <Table.Td>{f.regimen}</Table.Td><Table.Td ta="right">{`${f.porcentaje.replace('.', ',')} %`}</Table.Td><Table.Td>{mesAnio(f.desde)}</Table.Td><Table.Td>{f.hasta ? mesAnio(f.hasta) : 'Sin fin'}</Table.Td>
            <Table.Td>{onEliminar && <Button size="compact-xs" variant="subtle" color="red" onClick={() => onEliminar(f)}>Eliminar</Button>}</Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

/** Alta de una reducción: el porcentaje lo fija el régimen; sin mes hasta, sigue vigente. */
export function FormReduccion({ onGuardar, enviando }: { onGuardar: (d: DatosReduccion) => void; enviando?: boolean }) {
  const [d, setD] = useState<{ regimen: string; porcentaje: number | ''; desde: string; hasta: string }>({ regimen: '', porcentaje: '', desde: hoy().slice(0, 7), hasta: '' });
  return (
    <Stack>
      <TextInput label="Régimen" description="Por ejemplo, Ley 26.940 art. 24" value={d.regimen} onChange={(e) => setD({ ...d, regimen: e.currentTarget.value })} />
      <NumberInput label="Porcentaje de reducción" description="Se aplica a las contribuciones de seguridad social" value={d.porcentaje} onChange={(v) => setD({ ...d, porcentaje: v === '' ? '' : Number(v) })} decimalSeparator="," decimalScale={4} min={0} max={100} suffix=" %" />
      <Group grow>
        <TextInput type="month" label="Desde" value={d.desde} onChange={(e) => setD({ ...d, desde: e.currentTarget.value })} />
        <TextInput type="month" label="Hasta" description="Vacío: sin fin" value={d.hasta} onChange={(e) => setD({ ...d, hasta: e.currentTarget.value })} />
      </Group>
      <Button loading={enviando} onClick={() => onGuardar({ regimen: d.regimen, porcentaje: d.porcentaje === '' ? null : d.porcentaje, desde: d.desde, hasta: d.hasta || null })}>Guardar reducción</Button>
    </Stack>
  );
}

export interface EventualFila { id: string; empleadoId: string; cuitUsuaria: string; categoria: string; puesto: string; desde: string; hasta: string | null }
export interface DatosEventual { cuitUsuaria: string; categoria: string; puesto: string; desde: string; hasta: string | null }

/** Asignaciones del trabajador eventual a empresas usuarias (Dec. 342/92): registro 05 del Libro (E99). */
export function TablaEventuales({ filas, onEliminar }: { filas: EventualFila[]; onEliminar?: (f: EventualFila) => void }) {
  return (
    <Table withTableBorder striped>
      <Table.Thead><Table.Tr><Table.Th>CUIT usuaria</Table.Th><Table.Th>Categoría</Table.Th><Table.Th>Puesto</Table.Th><Table.Th>Desde</Table.Th><Table.Th>Hasta</Table.Th><Table.Th /></Table.Tr></Table.Thead>
      <Table.Tbody>
        {filas.map((f) => (
          <Table.Tr key={f.id}>
            <Table.Td>{formatoCuil(f.cuitUsuaria)}</Table.Td><Table.Td>{f.categoria}</Table.Td><Table.Td>{f.puesto}</Table.Td><Table.Td>{formatoFecha(f.desde)}</Table.Td><Table.Td>{f.hasta ? formatoFecha(f.hasta) : 'Sin fin'}</Table.Td>
            <Table.Td>{onEliminar && <Button size="compact-xs" variant="subtle" color="red" onClick={() => onEliminar(f)}>Eliminar</Button>}</Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

export function FormEventual({ onGuardar, enviando }: { onGuardar: (d: DatosEventual) => void; enviando?: boolean }) {
  const [d, setD] = useState({ cuitUsuaria: '', categoria: '', puesto: '', desde: hoy(), hasta: '' });
  const campo = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.currentTarget.value });
  return (
    <Stack>
      <TextInput label="CUIT de la empresa usuaria" value={d.cuitUsuaria} onChange={campo('cuitUsuaria')} />
      <Group grow>
        <TextInput label="Categoría" description="Hasta 6 caracteres" maxLength={6} value={d.categoria} onChange={campo('categoria')} />
        <TextInput label="Puesto" description="Hasta 4 caracteres" maxLength={4} value={d.puesto} onChange={campo('puesto')} />
      </Group>
      <Group grow>
        <TextInput type="date" label="Desde" value={d.desde} onChange={campo('desde')} />
        <TextInput type="date" label="Hasta" description="Vacío: sin fin" value={d.hasta} onChange={campo('hasta')} />
      </Group>
      <Button loading={enviando} onClick={() => onGuardar({ ...d, hasta: d.hasta || null })}>Guardar asignación</Button>
    </Stack>
  );
}

function EventualesEmpleado({ empleadoId, editable }: { empleadoId: string; editable: boolean }) {
  const op = useOperacion();
  const qc = useQueryClient();
  const clave = ['/sueldos/empleados/eventuales', empleadoId];
  const q = useQuery({ queryKey: clave, queryFn: () => api<EventualFila[]>(`/sueldos/empleados/${empleadoId}/eventuales`) });
  const [alta, setAlta] = useState(false);
  const refrescar = () => void qc.invalidateQueries({ queryKey: clave });
  return (
    <Stack gap={4}>
      <Group justify="space-between"><Title order={5}>Asignaciones eventuales (Libro, registro 05)</Title>{editable && <Button size="compact-xs" variant="light" onClick={() => setAlta(true)}>Nueva asignación</Button>}</Group>
      {errorConsulta(q.error)}
      {op.alerta}
      {q.data && q.data.length > 0 && <TablaEventuales filas={q.data}
        onEliminar={editable ? async (f) => { if (await op.ejecutar(() => api(`/sueldos/eventuales/${f.id}`, { metodo: 'DELETE' }), () => 'Asignación eliminada')) refrescar(); } : undefined} />}
      <Modal opened={alta} onClose={() => setAlta(false)} title="Nueva asignación eventual">
        {op.alerta}
        <FormEventual enviando={op.enviando} onGuardar={async (d) => { if (await op.ejecutar(() => api(`/sueldos/empleados/${empleadoId}/eventuales`, { metodo: 'POST', body: d }), () => 'Asignación guardada')) { setAlta(false); refrescar(); } }} />
      </Modal>
    </Stack>
  );
}

function ReduccionesEmpleado({ empleadoId, editable }: { empleadoId: string; editable: boolean }) {
  const op = useOperacion();
  const qc = useQueryClient();
  const clave = ['/sueldos/empleados/reducciones', empleadoId];
  const q = useQuery({ queryKey: clave, queryFn: () => api<ReduccionFila[]>(`/sueldos/empleados/${empleadoId}/reducciones`) });
  const [alta, setAlta] = useState(false);
  const refrescar = () => void qc.invalidateQueries({ queryKey: clave });
  return (
    <Stack gap={4}>
      <Group justify="space-between"><Title order={5}>Reducciones de contribuciones</Title>{editable && <Button size="compact-xs" variant="light" onClick={() => setAlta(true)}>Nueva reducción</Button>}</Group>
      {errorConsulta(q.error)}
      {op.alerta}
      {q.data && q.data.length > 0 && <TablaReducciones filas={q.data}
        onEliminar={editable ? async (f) => { if (await op.ejecutar(() => api(`/sueldos/reducciones/${f.id}`, { metodo: 'DELETE' }), () => 'Reducción eliminada')) refrescar(); } : undefined} />}
      {q.data && q.data.length > 0 && <Text size="xs" c="dimmed">Las liquidaciones ya cerradas conservan sus contribuciones: un cambio se aplica al cerrar (o reabrir y volver a cerrar).</Text>}
      <Modal opened={alta} onClose={() => setAlta(false)} title="Nueva reducción">
        {op.alerta}
        <FormReduccion enviando={op.enviando} onGuardar={async (d) => { if (await op.ejecutar(() => api(`/sueldos/empleados/${empleadoId}/reducciones`, { metodo: 'POST', body: d }), () => 'Reducción guardada')) { setAlta(false); refrescar(); } }} />
      </Modal>
    </Stack>
  );
}

/** "Dar de baja" para cualquier empleado guardado: también inactivos con egreso cargado a mano (spec E20 §9.7); la API rechaza una segunda final. */
export const mostrarDarDeBaja = (f: { id?: string; activo?: boolean }) => !!f.id;

export function EmpleadosPage() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const op = useOperacion();
  const empleados = useEmpleados();
  const convenios = useConvenios();
  const centros = useCentrosCosto();
  const [form, setForm] = useState<Form | null>(null);
  const [baja, setBaja] = useState<Empleado | null>(null);
  const navegar = useNavigate();
  const darDeBaja = async (d: DatosBaja) => {
    const r = await op.ejecutar(() => api<{ id: string }>('/sueldos/egresos', { metodo: 'POST', body: d }), () => 'Liquidación final creada');
    if (r) { setBaja(null); setForm(null); navegar(`/sueldos/liquidaciones/${r.id}`); }
  };
  const editable = puede('sueldos.liquidar');
  const categorias = (convenios.data ?? []).flatMap((c) => c.categorias.filter((x) => x.activa).map((x) => ({ value: x.id, label: `${c.nombre} · ${x.nombre}` })));
  const editar = (e: Empleado) => setForm({ ...vacio, ...(e as Partial<Form>), cuil: formatoCuil(e.cuil), fechaEgreso: e.fechaEgreso ?? '', cbu: e.cbu ?? '' } as Form);
  const guardar = async () => {
    if (!form) return;
    const { id, ...d } = form;
    const body = { ...d, fechaEgreso: d.fechaEgreso || null, cbu: d.cbu || null, centroCostoId: d.centroCostoId || null };
    const r = await op.ejecutar(() => api(id ? `/sueldos/empleados/${id}` : '/sueldos/empleados', { metodo: id ? 'PUT' : 'POST', body }), () => 'Empleado guardado');
    if (r) { setForm(null); void qc.invalidateQueries({ queryKey: ['/sueldos/empleados'] }); }
  };
  /** Código ARCA numérico, con los valores más usados como ayuda. */
  const codigo = (k: 'codigoSituacion' | 'codigoCondicion' | 'codigoActividad' | 'codigoModalidad', etiqueta: string, opciones: [number, string][]) => form && (
    <NumberInput label={etiqueta} description={opciones.map(([, l]) => l).join(' · ')} min={0} max={999} value={form[k]} onChange={(v) => setForm({ ...form, [k]: Number(v) || 0 })} />
  );
  const campo = (k: keyof Form, etiqueta: string, tipo = 'text') => form && (
    <TextInput label={etiqueta} type={tipo} value={String(form[k] ?? '')} onChange={(e) => setForm({ ...form, [k]: e.currentTarget.value })} />
  );
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Empleados</Title>
        <Group gap="xs" align="start">
          {editable && <ImportarF572 />}
          {editable && <Button size="xs" onClick={() => setForm({ ...vacio })}>Nuevo empleado</Button>}
        </Group>
      </Group>
      {errorConsulta(empleados.error)}
      <Table withTableBorder striped highlightOnHover>
        <Table.Thead><Table.Tr><Table.Th>Legajo</Table.Th><Table.Th>Apellido y nombre</Table.Th><Table.Th>CUIL</Table.Th><Table.Th>Categoría</Table.Th><Table.Th>Ingreso</Table.Th><Table.Th>Estado</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {(empleados.data ?? []).map((e) => (
            <Table.Tr key={e.id} style={{ cursor: editable ? 'pointer' : undefined }} onClick={() => editable && editar(e)}>
              <Table.Td>{e.legajo}</Table.Td><Table.Td>{e.apellido}, {e.nombre}</Table.Td><Table.Td>{formatoCuil(e.cuil)}</Table.Td><Table.Td>{e.categoria}</Table.Td>
              <Table.Td>{formatoFecha(e.fechaIngreso)}</Table.Td>
              <Table.Td>{e.activo && !e.fechaEgreso ? <Badge color="green" variant="light">Activo</Badge> : <Badge color="gray" variant="light">{e.fechaEgreso ? `Egreso ${formatoFecha(e.fechaEgreso)}` : 'Inactivo'}</Badge>}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Modal opened={!!form} onClose={() => setForm(null)} size="lg" title={form?.id ? 'Editar empleado' : 'Nuevo empleado'}>
        {form && (
          <Stack>
            <SimpleGrid cols={2}>
              {campo('apellido', 'Apellido')}{campo('nombre', 'Nombre')}{campo('cuil', 'CUIL')}{campo('domicilio', 'Domicilio')}
              {campo('fechaIngreso', 'Fecha de ingreso', 'date')}{campo('fechaEgreso', 'Fecha de egreso', 'date')}
              <Select label="Categoría" data={categorias} value={form.categoriaId} onChange={(v) => setForm({ ...form, categoriaId: v })} searchable />
              <Select label="Centro de costo" clearable data={centros} value={form.centroCostoId} onChange={(v) => setForm({ ...form, centroCostoId: v })} />
              {campo('obraSocial', 'Obra social')}
              <Select label="Forma de pago" data={[{ value: 'TRANSFERENCIA', label: 'Transferencia bancaria' }, { value: 'EFECTIVO', label: 'Efectivo' }]} value={form.formaPago} onChange={(v) => setForm({ ...form, formaPago: (v ?? 'TRANSFERENCIA') as Form['formaPago'] })} />
              {campo('cbu', 'CBU')}
            </SimpleGrid>
            <Checkbox label="Afiliado al sindicato" checked={form.afiliadoSindicato} onChange={(e) => setForm({ ...form, afiliadoSindicato: e.currentTarget.checked })} />
            <Checkbox label="Pago quincenal (primera quincena como anticipo)" checked={form.pagoQuincenal} onChange={(e) => setForm({ ...form, pagoQuincenal: e.currentTarget.checked })} />
            {form.id && <VacacionesEmpleado empleadoId={form.id} />}
            {form.id && <EmbargosEmpleado empleadoId={form.id} editable={editable} />}
            {form.id && <ReduccionesEmpleado empleadoId={form.id} editable={editable} />}
            {form.id && <EventualesEmpleado empleadoId={form.id} editable={editable} />}
            <Title order={5}>Datos para el F.931</Title>
            <SimpleGrid cols={3}>
              {codigo('codigoSituacion', 'Situación', [[1, '1 Activo'], [13, '13 Licencia'], [5, '5 Licencia por maternidad']])}
              {codigo('codigoCondicion', 'Condición', [[1, '1 Servicios comunes mayor de 18'], [0, '0 Jubilado']])}
              {codigo('codigoActividad', 'Actividad', [[49, '49 Actividades no clasificadas'], [1, '1 Servicios comunes']])}
              {codigo('codigoModalidad', 'Modalidad de contratación', [[8, '8 Tiempo indeterminado'], [14, '14 Nuevo período de prueba'], [102, '102 Tiempo parcial indeterminado']])}
              <NumberInput label="Zona (vacío = la de la empresa)" value={form.codigoZona ?? ''} onChange={(v) => setForm({ ...form, codigoZona: v === '' ? null : Number(v) })} min={0} max={99} />
              <TextInput label="Código de obra social (RNOS)" value={form.codigoObraSocial} maxLength={6} onChange={(e) => setForm({ ...form, codigoObraSocial: e.currentTarget.value })} />
              <NumberInput label="Cantidad de hijos" value={form.cantidadHijos} min={0} onChange={(v) => setForm({ ...form, cantidadHijos: Number(v) || 0 })} />
              <NumberInput label="Adherentes de obra social" value={form.adherentesObraSocial} min={0} onChange={(v) => setForm({ ...form, adherentesObraSocial: Number(v) || 0 })} />
            </SimpleGrid>
            <Group>
              <Checkbox label="Cónyuge" checked={form.conyuge} onChange={(e) => setForm({ ...form, conyuge: e.currentTarget.checked })} />
              <Checkbox label="Trabajador convencionado" checked={form.trabajadorConvencionado} onChange={(e) => setForm({ ...form, trabajadorConvencionado: e.currentTarget.checked })} />
            </Group>
            {form.id && <Paper withBorder p="xs"><GananciasEmpleado empleadoId={form.id} editable={editable} /></Paper>}
            {form.id && <Checkbox label="Activo" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.currentTarget.checked })} />}
            {op.alerta}
            <Group justify="space-between">
              {mostrarDarDeBaja(form) ? <Button variant="subtle" color="red" onClick={() => setBaja((empleados.data ?? []).find((x) => x.id === form.id) ?? null)}>Dar de baja</Button> : <span />}
              <Button onClick={guardar} loading={op.enviando}>Guardar</Button>
            </Group>
          </Stack>
        )}
      </Modal>
      <Modal opened={!!baja} onClose={() => setBaja(null)} title="Dar de baja: liquidación final">
        {baja && <><DialogoBaja empleado={baja} onConfirmar={darDeBaja} enviando={op.enviando} />{op.alerta}</>}
      </Modal>
    </Paper>
  );
}
