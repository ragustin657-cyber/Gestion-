import { SelectorTercero } from '../terceros/SelectorTercero';
import { ActionIcon, Alert, Badge, Button, Checkbox, Group, Modal, NumberInput, Paper, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { IconChevronDown, IconChevronRight, IconFileTypePdf, IconTrash } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { api, descargar, ErrorApi } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { formatoFecha, formatoMoneda, hoy } from '../compras/formato';
import { useEmpleados } from '../sueldos/comun';
import { useOperacionVentas } from './comun';

export interface Vendedor { id: string; nombre: string; tipo?: 'EMPLEADO' | 'EXTERNO'; porcentaje?: string; baseComision?: string; momentoComision?: string; escalas?: { desde: string; porcentaje: string }[]; empleadoId?: string | null; proveedorId?: string | null; activo: boolean; empleado?: string | null; proveedor?: string | null }
interface DetalleComision { tipo: 'COBRO' | 'ANULACION' | 'RECHAZO' | 'FACTURA' | 'NOTA_CREDITO' | 'ESCALA' | 'OBJETIVO'; fecha: string; cliente: string; comprobante: string; cobro: string; cobrado: string; neto: string; porcentaje: string; comision: string }
export interface FilaComision { vendedorId: string; nombre: string; tipo: string; renglones: number; ventas?: string; neto: string; comision: string; liquidable: boolean; detalle: DetalleComision[] }
interface LiquidacionComisiones { id: string; numero: number; anio: number; mes: number; fecha: string; estado: 'CONFIRMADA' | 'ANULADA'; total: string; motivoAnulacion: string | null; asientoNumero?: number | null; externos: { vendedorId: string; nombre: string }[] }

export const useVendedores = () => useQuery({ queryKey: ['/ventas/vendedores'], queryFn: () => api<Vendedor[]>('/ventas/vendedores') }).data ?? [];

/** Selector de vendedor: solo los activos (más el elegido, aunque esté inactivo) y "Sin vendedor". */
export function SelectorVendedor({ vendedores, value, onChange, disabled, w = 220 }: { vendedores: Vendedor[]; value: string | null; onChange: (v: string | null) => void; disabled?: boolean; w?: number }) {
  const data = [{ value: '', label: 'Sin vendedor' }, ...vendedores.filter((v) => v.activo || v.id === value).map((v) => ({ value: v.id, label: v.nombre }))];
  return <Select label="Vendedor" w={w} data={data} value={value ?? ''} onChange={(v) => onChange(v || null)} disabled={disabled} allowDeselect={false} />;
}

/** E110: vendedores que comparten la comisión de la factura con el principal. */
export interface AdicionalForm { vendedorId: string | null; participacion: number | string }

/** E130: filas de vendedores adicionales a enviar; una con participación y sin vendedor es un error (antes se descartaba sin avisar). */
export function adicionalesParaEnviar(filas: AdicionalForm[]): { vendedorId: string; participacion: number }[] {
  // E131: una participación vacía o 0 sin vendedor es una fila vacía
  if (filas.some((a) => !a.vendedorId && String(a.participacion).trim() !== '' && Number(a.participacion) !== 0)) throw new ErrorApi(400, 'Elija el vendedor de cada fila de vendedores adicionales (o quite la fila)');
  // E133: un vendedor sin participación no se manda como 0; E134: tampoco con 0 (la API lo rechaza igual)
  if (filas.some((a) => a.vendedorId && !(Number(String(a.participacion).trim() || 0) > 0))) {
    // E135: vacío o 0 pide la participación; negativo o texto dice que tiene que ser mayor que 0
    const vacia = filas.some((a) => a.vendedorId && (String(a.participacion).trim() === '' || Number(a.participacion) === 0));
    throw new ErrorApi(400, vacia ? 'Indique la participación de cada vendedor adicional' : 'La participación de cada vendedor adicional tiene que ser mayor que 0');
  }
  return filas.filter((a) => a.vendedorId).map((a) => ({ vendedorId: a.vendedorId!, participacion: Number(a.participacion) }));
}
export function EditorVendedoresAdicionales({ vendedores, principalId, value, onChange, disabled }: { vendedores: Vendedor[]; principalId: string | null; value: AdicionalForm[]; onChange: (v: AdicionalForm[]) => void; disabled?: boolean }) {
  if (!principalId) return null;
  const principal = vendedores.find((v) => v.id === principalId);
  const resto = 100 - value.reduce((s, a) => s + (Number(a.participacion) || 0), 0);
  const cambiar = (i: number, a: Partial<AdicionalForm>) => onChange(value.map((x, j) => (j === i ? { ...x, ...a } : x)));
  return (
    <Stack gap={4}>
      {value.map((a, i) => (
        <Group key={i} gap="xs" wrap="nowrap">
          <Select aria-label="Vendedor adicional" placeholder="Vendedor adicional" w={200} disabled={disabled} value={a.vendedorId} onChange={(v) => cambiar(i, { vendedorId: v })}
            data={vendedores.filter((v) => v.id !== principalId && (v.activo || v.id === a.vendedorId)).map((v) => ({ value: v.id, label: v.nombre }))} />
          <NumberInput aria-label="Participación (%)" placeholder="%" w={90} min={0} max={100} decimalScale={2} decimalSeparator="," disabled={disabled} value={a.participacion} onChange={(v) => cambiar(i, { participacion: v })} />
          {!disabled && <ActionIcon variant="subtle" color="red" aria-label="Quitar vendedor" onClick={() => onChange(value.filter((_, j) => j !== i))}><IconTrash size={14} /></ActionIcon>}
        </Group>
      ))}
      <Group gap="xs">
        {value.length > 0 && <Text size="xs" c={resto > 0 ? 'dimmed' : 'red'}>{principal?.nombre ?? 'Principal'} (principal): {resto.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %</Text>}
        {!disabled && value.length < 5 && <Button size="compact-xs" variant="subtle" onClick={() => onChange([...value, { vendedorId: null, participacion: '' }])}>Agregar vendedor</Button>}
      </Group>
    </Stack>
  );
}

const TIPOS: Record<string, string> = { EMPLEADO: 'Empleado', EXTERNO: 'Externo' };
/** Porcentaje del vendedor en el mes: el único de sus renglones, o "varios" si cambió entre facturas. */
const porcentaje = (detalle: { porcentaje: string }[]) => {
  const distintos = [...new Set(detalle.map((d) => Number(d.porcentaje)))];
  return distintos.length === 1 ? distintos[0].toLocaleString('es-AR', { minimumFractionDigits: 2 }) : distintos.length ? 'varios' : '';
};
const TIPOS_RENGLON: Record<string, string> = { COBRO: 'Cobro', ANULACION: 'Cobro anulado', RECHAZO: 'Cheque rechazado', FACTURA: 'Factura', NOTA_CREDITO: 'Nota de crédito', ESCALA: 'Escala', OBJETIVO: 'Objetivo' };

/** Comisiones pendientes del mes por vendedor, con el detalle desplegable. */
export function TablaComisiones({ vendedores, puedeLiquidar, onConfirmar, enviando }: { vendedores: FilaComision[]; puedeLiquidar: boolean; onConfirmar: () => void; enviando?: boolean }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const hayLiquidables = vendedores.some((v) => v.liquidable);
  return (
    <Stack>
      <Table withTableBorder striped>
        <Table.Thead><Table.Tr><Table.Th w={30} /><Table.Th>Vendedor</Table.Th><Table.Th>Tipo</Table.Th><Table.Th ta="right">Renglones</Table.Th><Table.Th ta="right">Ventas del mes</Table.Th><Table.Th ta="right">Neto comisionado</Table.Th><Table.Th ta="right">%</Table.Th><Table.Th ta="right">Comisión</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {vendedores.map((v) => (
            <Fragment key={v.vendedorId}>
              <Table.Tr style={{ cursor: 'pointer' }} onClick={() => setAbierto(abierto === v.vendedorId ? null : v.vendedorId)}>
                <Table.Td>{abierto === v.vendedorId ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}</Table.Td>
                <Table.Td>{v.nombre}</Table.Td><Table.Td>{TIPOS[v.tipo] ?? v.tipo}</Table.Td><Table.Td ta="right">{v.renglones}</Table.Td>
                <Table.Td ta="right">{formatoMoneda(v.ventas ?? '0')}</Table.Td><Table.Td ta="right">{formatoMoneda(v.neto)}</Table.Td>
                <Table.Td ta="right">{porcentaje(v.detalle)}</Table.Td>
                <Table.Td ta="right">{formatoMoneda(v.comision)}{!v.liquidable && <Text size="xs" c="dimmed">Queda para el mes siguiente</Text>}</Table.Td>
              </Table.Tr>
              {abierto === v.vendedorId && (
                <Table.Tr><Table.Td colSpan={8}>
                  <Table withRowBorders={false} fz="xs">
                    <Table.Thead><Table.Tr><Table.Th>Fecha</Table.Th><Table.Th>Cliente</Table.Th><Table.Th>Comprobante</Table.Th><Table.Th>Cobro</Table.Th><Table.Th>Tipo</Table.Th><Table.Th ta="right">Cobrado</Table.Th><Table.Th ta="right">Neto</Table.Th><Table.Th ta="right">%</Table.Th><Table.Th ta="right">Comisión</Table.Th></Table.Tr></Table.Thead>
                    <Table.Tbody>
                      {v.detalle.map((d, i) => (
                        <Table.Tr key={i}>
                          <Table.Td>{formatoFecha(d.fecha)}</Table.Td><Table.Td>{d.cliente}</Table.Td><Table.Td>{d.comprobante}</Table.Td><Table.Td>{d.cobro}</Table.Td><Table.Td>{TIPOS_RENGLON[d.tipo]}</Table.Td>
                          <Table.Td ta="right">{formatoMoneda(d.cobrado)}</Table.Td><Table.Td ta="right">{formatoMoneda(d.neto)}</Table.Td><Table.Td ta="right">{Number(d.porcentaje).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</Table.Td><Table.Td ta="right">{formatoMoneda(d.comision)}</Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Table.Td></Table.Tr>
              )}
            </Fragment>
          ))}
        </Table.Tbody>
      </Table>
      <Group justify="space-between">
        {hayLiquidables ? <span /> : <Text c="dimmed">Sin comisiones para liquidar</Text>}
        {puedeLiquidar && <Button disabled={!hayLiquidables} loading={enviando} onClick={onConfirmar}>Confirmar liquidación</Button>}
      </Group>
    </Stack>
  );
}

/** E109: tramos de la escala del vendedor (porcentaje adicional sobre las ventas del mes). */
export interface TramoForm { desde: number | string; porcentaje: number | string }
export function EditorEscalas({ value, onChange }: { value: TramoForm[]; onChange: (v: TramoForm[]) => void }) {
  const cambiar = (i: number, t: Partial<TramoForm>) => onChange(value.map((x, j) => (j === i ? { ...x, ...t } : x)));
  return (
    <Stack gap={4}>
      <Text size="sm" fw={500}>Escala por ventas del mes</Text>
      <Text size="xs" c="dimmed">Porcentaje adicional sobre todas las ventas del mes según el mayor tramo alcanzado</Text>
      {value.map((t, i) => (
        <Group key={i} gap="xs" wrap="nowrap">
          <NumberInput aria-label="Desde" placeholder="Ventas desde" min={0} decimalScale={2} decimalSeparator="," thousandSeparator="." value={t.desde} onChange={(v) => cambiar(i, { desde: v })} />
          <NumberInput aria-label="Porcentaje adicional" placeholder="%" w={90} min={0} max={100} decimalScale={2} decimalSeparator="," value={t.porcentaje} onChange={(v) => cambiar(i, { porcentaje: v })} />
          <ActionIcon variant="subtle" color="red" aria-label="Quitar tramo" onClick={() => onChange(value.filter((_, j) => j !== i))}><IconTrash size={14} /></ActionIcon>
        </Group>
      ))}
      <Button size="compact-xs" variant="subtle" w="fit-content" onClick={() => onChange([...value, { desde: '', porcentaje: '' }])}>Agregar tramo</Button>
    </Stack>
  );
}

/** E109: objetivos de venta del mes, con el avance de cada vendedor. */
export interface ObjetivoMes { id: string; vendedorId: string; vendedor: string; monto: string; premio: string; ventas: string; alcanzado: boolean }
export function TablaObjetivos({ objetivos, vendedores, puedeEditar, onGuardar, onBorrar, enviando }: {
  objetivos: ObjetivoMes[]; vendedores: Vendedor[]; puedeEditar: boolean; onGuardar: (d: { vendedorId: string; monto: number; premio: number }) => void; onBorrar: (id: string) => void; enviando?: boolean;
}) {
  const [nuevo, setNuevo] = useState<{ vendedorId: string | null; monto: number | string; premio: number | string }>({ vendedorId: null, monto: '', premio: '' });
  return (
    <Stack>
      <Table withTableBorder striped>
        <Table.Thead><Table.Tr><Table.Th>Vendedor</Table.Th><Table.Th ta="right">Objetivo</Table.Th><Table.Th ta="right">Ventas del mes</Table.Th><Table.Th ta="right">Premio</Table.Th><Table.Th>Estado</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>
          {objetivos.map((o) => (
            <Table.Tr key={o.id}>
              <Table.Td>{o.vendedor}</Table.Td><Table.Td ta="right">{formatoMoneda(o.monto)}</Table.Td><Table.Td ta="right">{formatoMoneda(o.ventas)}</Table.Td><Table.Td ta="right">{formatoMoneda(o.premio)}</Table.Td>
              <Table.Td>{o.alcanzado ? <Badge color="green" variant="light">Alcanzado</Badge> : <Badge color="gray" variant="light">Pendiente</Badge>}</Table.Td>
              <Table.Td>{puedeEditar && <ActionIcon variant="subtle" color="red" aria-label={`Borrar objetivo de ${o.vendedor}`} disabled={enviando} onClick={() => onBorrar(o.id)}><IconTrash size={14} /></ActionIcon>}</Table.Td>
            </Table.Tr>
          ))}
          {!objetivos.length && <Table.Tr><Table.Td colSpan={6}><Text c="dimmed" size="sm">Sin objetivos en el mes</Text></Table.Td></Table.Tr>}
        </Table.Tbody>
      </Table>
      {puedeEditar && (
        <Group align="flex-end">
          <Select label="Vendedor" w={200} data={vendedores.filter((v) => v.activo).map((v) => ({ value: v.id, label: v.nombre }))} value={nuevo.vendedorId} onChange={(v) => setNuevo({ ...nuevo, vendedorId: v })} />
          <NumberInput label="Monto del objetivo" w={160} min={0} decimalScale={2} decimalSeparator="," thousandSeparator="." value={nuevo.monto} onChange={(v) => setNuevo({ ...nuevo, monto: v })} />
          <NumberInput label="Premio" w={130} min={0} decimalScale={2} decimalSeparator="," thousandSeparator="." value={nuevo.premio} onChange={(v) => setNuevo({ ...nuevo, premio: v })} />
          <Button loading={enviando} disabled={!nuevo.vendedorId || !(Number(nuevo.monto) > 0) || !(Number(nuevo.premio) > 0)}
            onClick={() => { onGuardar({ vendedorId: nuevo.vendedorId!, monto: Number(nuevo.monto), premio: Number(nuevo.premio) }); setNuevo({ vendedorId: null, monto: '', premio: '' }); }}>Guardar objetivo</Button>
        </Group>
      )}
      <Text size="xs" c="dimmed">Guardar el objetivo de un vendedor que ya tiene uno en el mes lo reemplaza</Text>
    </Stack>
  );
}

/** E111: confirmación de la liquidación, con los avisos (p. ej. sin asiento por falta de cuentas). */
export const mensajeConfirmacion = (r: { numero: number; avisos?: string[] }) => [`Liquidación de comisiones N° ${r.numero} confirmada`, ...(r.avisos ?? [])].join('. ');

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export function ComisionesPage() {
  const { puede } = useAuth();
  const op = useOperacionVentas();
  const [anio, setAnio] = useState(Number(hoy().slice(0, 4)));
  const [mes, setMes] = useState(Number(hoy().slice(5, 7)));
  const vendedores = useVendedores();
  const consulta = useQuery({ queryKey: ['/ventas/comisiones', anio, mes], queryFn: () => api<{ vendedores: FilaComision[] }>('/ventas/comisiones', { query: { anio, mes } }) });
  const objetivos = useQuery({ queryKey: ['/ventas/comisiones/objetivos', anio, mes], queryFn: () => api<ObjetivoMes[]>('/ventas/comisiones/objetivos', { query: { anio, mes } }) });
  const historial = useQuery({ queryKey: ['/ventas/comisiones/liquidaciones'], queryFn: () => api<LiquidacionComisiones[]>('/ventas/comisiones/liquidaciones') });
  const [pdf, setPdf] = useState<LiquidacionComisiones | null>(null);
  const mm = (l: { anio: number; mes: number }) => `${String(l.mes).padStart(2, '0')}/${l.anio}`;
  return (
    <Stack>
      <Paper withBorder p="md" radius="md">
        <Group justify="space-between" mb="md">
          <Title order={3}>Comisiones de {String(mes).padStart(2, '0')}/{anio}</Title>
          <Group>
            <Select aria-label="Mes" w={140} data={MESES.map((m, i) => ({ value: String(i + 1), label: m }))} value={String(mes)} onChange={(v) => setMes(Number(v) || mes)} allowDeselect={false} />
            <NumberInput aria-label="Año" w={100} value={anio} onChange={(v) => setAnio(Number(v) || anio)} min={2000} max={2100} />
          </Group>
        </Group>
        {op.error && <Alert color="red" mb="sm">{op.error}</Alert>}
        <TablaComisiones vendedores={consulta.data?.vendedores ?? []} puedeLiquidar={puede('comisiones.liquidar')} enviando={op.enviando}
          onConfirmar={() => void op.ejecutar(() => api<{ numero: number; avisos?: string[] }>('/ventas/comisiones', { metodo: 'POST', body: { anio, mes } }), mensajeConfirmacion)} />
      </Paper>
      <Paper withBorder p="md" radius="md">
        <Title order={4} mb="sm">Objetivos del mes</Title>
        <TablaObjetivos objetivos={objetivos.data ?? []} vendedores={vendedores} puedeEditar={puede('venta.maestros')} enviando={op.enviando}
          onGuardar={(d) => void op.ejecutar(() => api('/ventas/comisiones/objetivos', { metodo: 'PUT', body: { ...d, anio, mes } }), () => 'Objetivo guardado')}
          onBorrar={(id) => void op.ejecutar(() => api(`/ventas/comisiones/objetivos/${id}`, { metodo: 'DELETE' }), () => 'Objetivo borrado')} />
      </Paper>
      <Paper withBorder p="md" radius="md">
        <Title order={4} mb="sm">Liquidaciones</Title>
        <Text size="xs" c="dimmed" mb="xs">Las comisiones de externos se devengan en Comisiones a pagar: impute ahí la factura del vendedor</Text>
        <Table withTableBorder striped>
          <Table.Thead><Table.Tr><Table.Th>N°</Table.Th><Table.Th>Mes</Table.Th><Table.Th ta="right">Total</Table.Th><Table.Th>Asiento</Table.Th><Table.Th>Estado</Table.Th><Table.Th /></Table.Tr></Table.Thead>
          <Table.Tbody>
            {(historial.data ?? []).map((l) => (
              <Table.Tr key={l.id}>
                <Table.Td>{l.numero}</Table.Td><Table.Td>{mm(l)}</Table.Td><Table.Td ta="right">{formatoMoneda(l.total)}</Table.Td><Table.Td>{l.asientoNumero ?? ''}</Table.Td>
                <Table.Td>{l.estado === 'ANULADA' ? <Badge color="gray" variant="light">Anulada</Badge> : <Badge color="green" variant="light">Confirmada</Badge>}</Table.Td>
                <Table.Td>
                  <Group gap="xs" justify="flex-end">
                    {l.externos.length > 0 && <Button size="compact-xs" variant="subtle" leftSection={<IconFileTypePdf size={14} />} onClick={() => setPdf(l)}>PDF</Button>}
                    {puede('comisiones.liquidar') && l.estado === 'CONFIRMADA' && (
                      <Button size="compact-xs" variant="subtle" color="red" disabled={op.enviando} onClick={() => {
                        const motivo = window.prompt(`Motivo de la anulación de las comisiones de ${mm(l)}`);
                        if (motivo) void op.ejecutar(() => api(`/ventas/comisiones/liquidaciones/${l.id}/anular`, { metodo: 'POST', body: { motivo } }), () => 'Liquidación de comisiones anulada');
                      }}>Anular</Button>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Paper>
      <Modal opened={!!pdf} onClose={() => setPdf(null)} title="Liquidación para el vendedor externo">
        <Stack>
          {(pdf?.externos ?? []).map((v) => (
            <Button key={v.vendedorId} variant="light" leftSection={<IconFileTypePdf size={14} />} onClick={() => void descargar(`/ventas/comisiones/liquidaciones/${pdf!.id}/pdf`, { vendedorId: v.vendedorId }, `comisiones-${pdf!.anio}-${pdf!.mes}-${v.nombre}.pdf`).catch(() => op.setError(`No se pudo descargar el PDF de ${v.nombre}`))}>{v.nombre}</Button>
          ))}
        </Stack>
      </Modal>
    </Stack>
  );
}

/** Maestro de vendedores. */
/** E107: base de la comisión del vendedor. */
/** E108: momento de la comisión del vendedor. */
export const MOMENTOS_COMISION = [{ value: 'COBRADO', label: 'Sobre lo cobrado' }, { value: 'FACTURADO', label: 'Sobre lo facturado' }];

export const BASES_COMISION = [{ value: 'NETO', label: 'Sobre el neto' }, { value: 'MARGEN', label: 'Sobre el margen (neto − costo)' }];

export function VendedoresPage() {
  const op = useOperacionVentas();
  const vendedores = useVendedores();
  const empleados = useEmpleados().data ?? [];
  const [form, setForm] = useState<{ id?: string; nombre: string; tipo: 'EMPLEADO' | 'EXTERNO'; porcentaje: number | string; baseComision: string; momentoComision: string; escalas: TramoForm[]; empleadoId: string | null; proveedorId: string | null; activo: boolean } | null>(null);
  const guardar = async () => {
    if (!form) return;
    const body = { nombre: form.nombre, tipo: form.tipo, porcentaje: Number(form.porcentaje), baseComision: form.baseComision, momentoComision: form.momentoComision, escalas: form.escalas.map((t) => ({ desde: Number(t.desde), porcentaje: Number(t.porcentaje) })), empleadoId: form.tipo === 'EMPLEADO' ? form.empleadoId : null, proveedorId: form.tipo === 'EXTERNO' ? form.proveedorId : null, activo: form.activo };
    if (await op.ejecutar(() => api(form.id ? `/ventas/vendedores/${form.id}` : '/ventas/vendedores', { metodo: form.id ? 'PUT' : 'POST', body }), () => 'Vendedor guardado')) setForm(null);
  };
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md"><Title order={3}>Vendedores</Title><Button size="xs" onClick={() => { op.setError(''); setForm({ nombre: '', tipo: 'EMPLEADO', porcentaje: '', baseComision: 'NETO', momentoComision: 'COBRADO', escalas: [], empleadoId: null, proveedorId: null, activo: true }); }}>Nuevo vendedor</Button></Group>
      <Table withTableBorder striped highlightOnHover>
        <Table.Thead><Table.Tr><Table.Th>Nombre</Table.Th><Table.Th>Tipo</Table.Th><Table.Th>Empleado o proveedor</Table.Th><Table.Th ta="right">Comisión</Table.Th><Table.Th>Estado</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {vendedores.map((v) => (
            <Table.Tr key={v.id} style={{ cursor: 'pointer' }} onClick={() => { op.setError(''); setForm({ id: v.id, nombre: v.nombre, tipo: v.tipo ?? 'EMPLEADO', porcentaje: Number(v.porcentaje), baseComision: v.baseComision ?? 'NETO', momentoComision: v.momentoComision ?? 'COBRADO', escalas: (v.escalas ?? []).map((t) => ({ desde: Number(t.desde), porcentaje: Number(t.porcentaje) })), empleadoId: v.empleadoId ?? null, proveedorId: v.proveedorId ?? null, activo: v.activo }); }}>
              <Table.Td>{v.nombre}</Table.Td><Table.Td>{TIPOS[v.tipo ?? '']}</Table.Td><Table.Td>{v.empleado ?? v.proveedor}</Table.Td>
              <Table.Td ta="right">{Number(v.porcentaje).toLocaleString('es-AR', { minimumFractionDigits: 2 })} %</Table.Td>
              <Table.Td>{v.activo ? <Badge color="green" variant="light">Activo</Badge> : <Badge color="gray" variant="light">Inactivo</Badge>}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Modal opened={!!form} onClose={() => setForm(null)} title={form?.id ? 'Editar vendedor' : 'Nuevo vendedor'}>
        {form && (
          <Stack>
            <TextInput label="Nombre" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.currentTarget.value })} />
            <Select label="Tipo" data={[{ value: 'EMPLEADO', label: 'Empleado (cobra en el recibo de sueldo)' }, { value: 'EXTERNO', label: 'Externo (factura su comisión)' }]} value={form.tipo} onChange={(v) => setForm({ ...form, tipo: (v ?? 'EMPLEADO') as 'EMPLEADO' | 'EXTERNO' })} allowDeselect={false} />
            {form.tipo === 'EMPLEADO'
              ? <Select label="Empleado" searchable data={empleados.map((e) => ({ value: e.id, label: `${e.apellido}, ${e.nombre}` }))} value={form.empleadoId} onChange={(v) => setForm({ ...form, empleadoId: v })} />
              : <SelectorTercero tipo="proveedor" soloActivos label="Proveedor" value={form.proveedorId} onChange={(t) => setForm({ ...form, proveedorId: t?.id ?? null })} />}
            <NumberInput label="Comisión (%)" min={0} max={100} decimalScale={2} decimalSeparator="," value={form.porcentaje} onChange={(v) => setForm({ ...form, porcentaje: v })} />
            <Select label="Base de la comisión" data={BASES_COMISION} value={form.baseComision} onChange={(v) => setForm({ ...form, baseComision: v ?? 'NETO' })} allowDeselect={false} description="El porcentaje del artículo o de su rubro prevalece sobre el del vendedor" />
            <Select label="Momento de la comisión" data={MOMENTOS_COMISION} value={form.momentoComision} onChange={(v) => setForm({ ...form, momentoComision: v ?? 'COBRADO' })} allowDeselect={false} description="Se fija en cada comprobante al emitirlo" />
            <EditorEscalas value={form.escalas} onChange={(escalas) => setForm({ ...form, escalas })} />
            <Checkbox label="Activo" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.currentTarget.checked })} />
            {op.error && <Alert color="red">{op.error}</Alert>}
            <Button onClick={() => void guardar()} loading={op.enviando} disabled={!form.nombre || form.porcentaje === ''}>Guardar</Button>
          </Stack>
        )}
      </Modal>
    </Paper>
  );
}
