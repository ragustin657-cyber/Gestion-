import { Anchor, Badge, Button, Group, Modal, NumberInput, Paper, SegmentedControl, Select, SimpleGrid, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { formatoFecha, formatoMoneda, hoy } from '../compras/formato';
import { useCentrosCosto, useTodasLasCuentas } from '../contabilidad/comun';
import { errorConsulta, useOperacion } from '../tesoreria/comun';
import { numeroCelda } from '../presupuestos/PresupuestosPage';
import { Bien, MOTIVOS, ORIGENES, TipoImpositivo, useRubros } from './comun';

interface DatosImpositivos { id: string; valorOrigen: string; vidaUtilImpositivaAnios: number | null; valorTerreno: string; rubro: { id: string; nombre: string; tipoImpositivo?: TipoImpositivo; vidaUtilImpositivaAnios?: number | null } }

/** Datos impositivos del bien (E44): vida útil impositiva (pisa al rubro) y terreno de los inmuebles; no afectan la contabilidad. */
export function DatosImpositivosBien({ bien, puedeEditar, alGuardar }: { bien: DatosImpositivos; puedeEditar: boolean; alGuardar: () => void }) {
  const op = useOperacion();
  const [vida, setVida] = useState<string | number>(bien.vidaUtilImpositivaAnios ?? '');
  const [terreno, setTerreno] = useState<number | string>(Number(bien.valorTerreno) || '');
  const inmueble = bien.rubro.tipoImpositivo === 'INMUEBLE';
  const guardar = async () => {
    const body = { vidaUtilImpositivaAnios: vida === '' ? null : Number(vida), valorTerreno: inmueble ? Number(terreno) || 0 : Number(bien.valorTerreno) || 0 };
    if (await op.ejecutar(() => api(`/bienes-uso/${bien.id}/impositivo`, { metodo: 'PUT', body }), () => 'Datos impositivos guardados')) alGuardar();
  };
  return (
    <Stack gap="xs" mb="md">
      <Title order={5}>Amortización impositiva</Title>
      <Group align="flex-end">
        <NumberInput label="Vida útil impositiva (años)" w={200} min={1} max={100} allowDecimal={false} allowNegative={false} disabled={!puedeEditar} value={vida} onChange={setVida}
          placeholder={bien.rubro.vidaUtilImpositivaAnios ? `${bien.rubro.vidaUtilImpositivaAnios} (del rubro)` : inmueble ? '50' : 'La del rubro'} />
        {inmueble && <NumberInput label="Valor del terreno" w={200} min={0} decimalScale={2} thousandSeparator="." decimalSeparator="," disabled={!puedeEditar} value={terreno} onChange={setTerreno} />}
        {puedeEditar && <Button size="xs" variant="light" loading={op.enviando} onClick={() => void guardar()}>Guardar datos impositivos</Button>}
      </Group>
      {op.alerta}
    </Stack>
  );
}

const estado = (b: { estado: string; motivoBaja: string | null }) =>
  b.estado === 'ACTIVO' ? <Badge variant="light" color="green">Activo</Badge> : <Badge variant="light" color="gray">{`Baja (${MOTIVOS[b.motivoBaja ?? ''] ?? ''})`}</Badge>;

/** E86: monedas extranjeras del maestro. */
function useMonedasExtranjeras() {
  const q = useQuery({ queryKey: ['/monedas'], queryFn: () => api<{ codigo: string; nombre: string }[]>('/monedas') });
  return (q.data ?? []).filter((m) => m.codigo !== 'ARS').map((m) => ({ value: m.codigo, label: `${m.codigo} — ${m.nombre}` }));
}

/** E83: bienes que pueden ser principales (activos y que no son componentes), sin el propio. */
function usePrincipales(excluir?: string) {
  const q = useQuery({ queryKey: ['/bienes-uso', 'principales'], queryFn: () => api<{ id: string; numero: number; descripcion: string; estado: string; bienPadreId: string | null }[]>('/bienes-uso', { query: { estado: 'ACTIVO' } }) });
  return (q.data ?? []).filter((b) => !b.bienPadreId && b.id !== excluir).map((b) => ({ value: b.id, label: `N° ${b.numero} — ${b.descripcion}` }));
}

function AltaBien({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const rubros = useRubros();
  const cuentas = useTodasLasCuentas();
  const centros = useCentrosCosto();
  const principales = usePrincipales();
  const monedas = useMonedasExtranjeras();
  const op = useOperacion();
  const [f, setF] = useState({ centroCostoId: null as string | null, bienPadreId: null as string | null, origen: 'MANUAL', descripcion: '', rubroId: null as string | null, fechaAlta: hoy(), valorOrigen: '', vidaUtilMeses: '', valorResidual: '', cuentaContrapartidaId: null as string | null, amortizacionInicial: '', fechaAmortizacionInicial: '', monedaCodigo: null as string | null, valorMonedaOrigen: '', cotizacionOrigen: '' });
  const rubro = rubros.data?.find((r) => r.id === f.rubroId);
  const guardar = async () => {
    const n = (s: string) => (s ? Number(s.replace(',', '.')) : undefined);
    const body = {
      origen: f.origen, descripcion: f.descripcion, rubroId: f.rubroId, fechaAlta: f.fechaAlta, valorOrigen: n(f.valorOrigen), vidaUtilMeses: n(f.vidaUtilMeses), valorResidual: n(f.valorResidual), centroCostoId: f.centroCostoId, bienPadreId: f.bienPadreId,
      ...(f.monedaCodigo ? { monedaCodigo: f.monedaCodigo, valorMonedaOrigen: n(f.valorMonedaOrigen), cotizacionOrigen: n(f.cotizacionOrigen) } : {}),
      ...(f.origen === 'MANUAL' ? { cuentaContrapartidaId: f.cuentaContrapartidaId } : { amortizacionInicial: n(f.amortizacionInicial) ?? 0, fechaAmortizacionInicial: f.fechaAmortizacionInicial }),
    };
    const r = await op.ejecutar(() => api<{ numero: number }>('/bienes-uso', { metodo: 'POST', body }), (x) => `Bien N° ${x.numero} dado de alta`);
    if (r) { void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('/bienes-uso') }); onClose(); }
  };
  return (
    <Stack>
      <SegmentedControl data={[{ value: 'MANUAL', label: 'Alta con asiento' }, { value: 'INICIAL', label: 'Carga inicial' }]} value={f.origen} onChange={(v) => setF({ ...f, origen: v })} />
      <Text size="sm" c="dimmed">{f.origen === 'MANUAL' ? 'Genera el asiento del alta contra la cuenta que elijas. Los bienes comprados se dan de alta desde la factura de proveedor.' : 'Para bienes que ya estaban en la apertura: no genera asiento; indicá la amortización acumulada a un fin de mes.'}</Text>
      <TextInput label="Descripción" value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.currentTarget.value })} />
      <SimpleGrid cols={2}>
        <Select label="Rubro" data={(rubros.data ?? []).map((r) => ({ value: r.id, label: r.nombre }))} value={f.rubroId} onChange={(v) => setF({ ...f, rubroId: v })} />
        <TextInput label="Fecha de alta" type="date" value={f.fechaAlta} onChange={(e) => setF({ ...f, fechaAlta: e.currentTarget.value })} />
        <TextInput label="Valor de origen" inputMode="decimal" value={f.valorOrigen} onChange={(e) => setF({ ...f, valorOrigen: e.currentTarget.value })} />
        <TextInput label="Vida útil (meses)" inputMode="numeric" placeholder={rubro ? String(rubro.vidaUtilMeses) : ''} value={f.vidaUtilMeses} onChange={(e) => setF({ ...f, vidaUtilMeses: e.currentTarget.value })} />
        <TextInput label="Valor residual" inputMode="decimal" placeholder="0" value={f.valorResidual} onChange={(e) => setF({ ...f, valorResidual: e.currentTarget.value })} />
        <Select label="Centro de costo" clearable searchable data={centros} value={f.centroCostoId} onChange={(v) => setF({ ...f, centroCostoId: v })} />
        <Select label="Componente de" clearable searchable data={principales} value={f.bienPadreId} onChange={(v) => setF({ ...f, bienPadreId: v })} />
        <Select label="Moneda extranjera" clearable data={monedas} value={f.monedaCodigo} onChange={(v) => setF({ ...f, monedaCodigo: v })} />
        {f.monedaCodigo && <>
          <TextInput label="Importe en moneda extranjera" inputMode="decimal" value={f.valorMonedaOrigen} onChange={(e) => setF({ ...f, valorMonedaOrigen: e.currentTarget.value })} />
          <TextInput label="Cotización" inputMode="decimal" value={f.cotizacionOrigen} onChange={(e) => setF({ ...f, cotizacionOrigen: e.currentTarget.value })} />
        </>}
        {f.origen === 'MANUAL'
          ? <Select label="Cuenta de contrapartida" searchable data={cuentas} value={f.cuentaContrapartidaId} onChange={(v) => setF({ ...f, cuentaContrapartidaId: v })} />
          : <>
            <TextInput label="Amortización acumulada" inputMode="decimal" value={f.amortizacionInicial} onChange={(e) => setF({ ...f, amortizacionInicial: e.currentTarget.value })} />
            <TextInput label="Acumulada al (fin de mes)" type="date" value={f.fechaAmortizacionInicial} onChange={(e) => setF({ ...f, fechaAmortizacionInicial: e.currentTarget.value })} />
          </>}
      </SimpleGrid>
      {op.alerta}
      <Group><Button loading={op.enviando} onClick={() => void guardar()}>Dar de alta</Button></Group>
    </Stack>
  );
}

export function BienesPage() {
  const navegar = useNavigate();
  const { puede } = useAuth();
  const rubros = useRubros();
  const [rubroId, setRubroId] = useState<string | null>(null);
  const [estadoF, setEstadoF] = useState('ACTIVO');
  const [alta, setAlta] = useState(false);
  const query = { rubroId: rubroId ?? '', estado: estadoF === 'TODOS' ? '' : estadoF };
  const q = useQuery({ queryKey: ['/bienes-uso', query], queryFn: () => api<Bien[]>('/bienes-uso', { query }) });
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Bienes de uso</Title>
        {puede('bienes.gestionar') && <Button size="xs" onClick={() => setAlta(true)}>Nuevo bien</Button>}
      </Group>
      <Group mb="md" align="flex-end">
        <Select label="Rubro" clearable w={220} data={(rubros.data ?? []).map((r) => ({ value: r.id, label: r.nombre }))} value={rubroId} onChange={setRubroId} />
        <SegmentedControl data={[{ value: 'ACTIVO', label: 'Activos' }, { value: 'BAJA', label: 'Dados de baja' }, { value: 'TODOS', label: 'Todos' }]} value={estadoF} onChange={setEstadoF} />
      </Group>
      {errorConsulta(q.error)}
      <Table withTableBorder striped highlightOnHover>
        <Table.Thead><Table.Tr><Table.Th>N°</Table.Th><Table.Th>Descripción</Table.Th><Table.Th>Rubro</Table.Th><Table.Th>Componente de</Table.Th><Table.Th>Alta</Table.Th><Table.Th>Moneda</Table.Th><Table.Th ta="right">Valor de origen</Table.Th><Table.Th ta="right">Amort. acumulada</Table.Th><Table.Th ta="right">Residual</Table.Th><Table.Th>Estado</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {(q.data ?? []).map((b) => (
            <Table.Tr key={b.id} style={{ cursor: 'pointer' }} onClick={() => navegar(`/contabilidad/bienes/${b.id}`)}>
              <Table.Td>{b.numero}</Table.Td><Table.Td>{b.descripcion}</Table.Td><Table.Td>{b.rubro}</Table.Td><Table.Td>{b.bienPadre ? `N° ${b.bienPadre.numero} — ${b.bienPadre.descripcion}` : ''}</Table.Td><Table.Td>{formatoFecha(b.fechaAlta)}</Table.Td><Table.Td>{b.monedaCodigo ?? ''}</Table.Td>
              <Table.Td ta="right">{formatoMoneda(b.valorTotal ?? b.valorOrigen)}</Table.Td><Table.Td ta="right">{formatoMoneda(b.acumulada)}</Table.Td><Table.Td ta="right">{formatoMoneda(b.residual)}</Table.Td><Table.Td>{estado(b)}</Table.Td>
            </Table.Tr>
          ))}
          {q.data && !q.data.length && <Table.Tr><Table.Td colSpan={9}><Text size="sm" c="dimmed">Sin bienes</Text></Table.Td></Table.Tr>}
        </Table.Tbody>
      </Table>
      <Modal opened={alta} onClose={() => setAlta(false)} title="Nuevo bien de uso" size="lg">{alta && <AltaBien onClose={() => setAlta(false)} />}</Modal>
    </Paper>
  );
}

type BienEditable = { id: string; origen: string; descripcion: string; vidaUtilMeses: number; valorResidual: string; fechaAlta: string; valorOrigen: string; centroCostoId?: string | null; bienPadreId?: string | null; monedaCodigo?: string | null; valorMonedaOrigen?: string | null; cotizacionOrigen?: string | null };

/** Edición: descripción, vida útil y residual; en la carga inicial también fecha y valor de origen (spec E17). */
export function FormEdicionBien({ bien, conAmortizaciones = false, onGuardado }: { bien: BienEditable; conAmortizaciones?: boolean; onGuardado: () => void }) {
  const op = useOperacion();
  const inicial = bien.origen === 'INICIAL';
  // Importes en formato argentino y leídos con las mismas reglas (sin multiplicar los centavos)
  const ar = (v: string) => Number(v).toLocaleString('es-AR', { maximumFractionDigits: 2 });
  const original = { descripcion: bien.descripcion, vidaUtilMeses: String(bien.vidaUtilMeses), valorResidual: ar(bien.valorResidual), fechaAlta: bien.fechaAlta, valorOrigen: ar(bien.valorOrigen) };
  const [f, setF] = useState(original);
  const centros = useCentrosCosto();
  const principales = usePrincipales(bien.id);
  const [centro, setCentro] = useState(bien.centroCostoId ?? null);
  const [padre, setPadre] = useState(bien.bienPadreId ?? null);
  // E86: la moneda de los bienes manuales y de carga inicial se corrige (en los de factura sale de la factura)
  const monedas = useMonedasExtranjeras();
  const ar6 = (v: string | null | undefined) => (v ? Number(v).toLocaleString('es-AR', { maximumFractionDigits: 6 }) : '');
  const monedaOriginal = { codigo: bien.monedaCodigo ?? null, importe: bien.valorMonedaOrigen ? ar(bien.valorMonedaOrigen) : '', cotizacion: ar6(bien.cotizacionOrigen) };
  const [mon, setMon] = useState(monedaOriginal);
  const guardar = async () => {
    // Solo lo modificado: con amortizaciones la API acepta cambiar la descripción y nada más
    const body: Record<string, unknown> = {};
    if (f.descripcion !== original.descripcion) body.descripcion = f.descripcion;
    if (f.vidaUtilMeses !== original.vidaUtilMeses) body.vidaUtilMeses = Number(f.vidaUtilMeses);
    if (f.valorResidual !== original.valorResidual) body.valorResidual = numeroCelda(f.valorResidual);
    if (inicial && f.fechaAlta !== original.fechaAlta) body.fechaAlta = f.fechaAlta;
    if (inicial && f.valorOrigen !== original.valorOrigen) body.valorOrigen = numeroCelda(f.valorOrigen);
    if (centro !== (bien.centroCostoId ?? null)) body.centroCostoId = centro;
    if (padre !== (bien.bienPadreId ?? null)) body.bienPadreId = padre;
    if (mon.codigo !== monedaOriginal.codigo || mon.importe !== monedaOriginal.importe || mon.cotizacion !== monedaOriginal.cotizacion || (mon.codigo && body.valorOrigen !== undefined)) {
      body.monedaCodigo = mon.codigo;
      if (mon.codigo) { body.valorMonedaOrigen = numeroCelda(mon.importe); body.cotizacionOrigen = numeroCelda(mon.cotizacion); }
    }
    if (!Object.keys(body).length) { onGuardado(); return; }
    if (await op.ejecutar(() => api(`/bienes-uso/${bien.id}`, { metodo: 'PUT', body }), () => 'Bien actualizado')) onGuardado();
  };
  return (
    <Stack>
      <TextInput label="Descripción" value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.currentTarget.value })} />
      <SimpleGrid cols={2}>
        <TextInput label="Vida útil (meses)" inputMode="numeric" disabled={conAmortizaciones} value={f.vidaUtilMeses} onChange={(e) => setF({ ...f, vidaUtilMeses: e.currentTarget.value })} />
        <TextInput label="Valor residual" inputMode="decimal" disabled={conAmortizaciones} value={f.valorResidual} onChange={(e) => setF({ ...f, valorResidual: e.currentTarget.value })} />
        {inicial && <TextInput label="Fecha de alta" type="date" disabled={conAmortizaciones} value={f.fechaAlta} onChange={(e) => setF({ ...f, fechaAlta: e.currentTarget.value })} />}
        {inicial && <TextInput label="Valor de origen" inputMode="decimal" disabled={conAmortizaciones} value={f.valorOrigen} onChange={(e) => setF({ ...f, valorOrigen: e.currentTarget.value })} />}
        <Select label="Centro de costo" clearable searchable data={centros} value={centro} onChange={setCentro} />
        <Select label="Componente de" clearable searchable data={principales} value={padre} onChange={setPadre} />
        {bien.origen !== 'FACTURA' && <>
          <Select label="Moneda extranjera" clearable data={monedas} value={mon.codigo} onChange={(v) => setMon({ ...mon, codigo: v })} />
          {mon.codigo && <>
            <TextInput label="Importe en moneda extranjera" inputMode="decimal" value={mon.importe} onChange={(e) => setMon({ ...mon, importe: e.currentTarget.value })} />
            <TextInput label="Cotización" inputMode="decimal" value={mon.cotizacion} onChange={(e) => setMon({ ...mon, cotizacion: e.currentTarget.value })} />
          </>}
        </>}
      </SimpleGrid>
      <Text size="xs" c="dimmed">Con amortizaciones contabilizadas solo se cambian la descripción, el centro de costo y el bien principal.</Text>
      {op.alerta}
      <Group><Button loading={op.enviando} onClick={() => void guardar()}>Guardar</Button></Group>
    </Stack>
  );
}

interface Ficha extends Omit<Bien, 'rubro' | 'acumulada' | 'residual'> {
  rubro: { id: string; nombre: string; tipoImpositivo?: TipoImpositivo; vidaUtilImpositivaAnios?: number | null }; vidaUtilImpositivaAnios: number | null; valorTerreno: string; amortizaciones: { mes: string; importe: string; asientoId: string }[]; amortizacionContabilizada: string; residualContable: string; asientoAltaId: string | null; asientoBajaId: string | null; amortizacionInicial: string; fechaAmortizacionInicial: string | null;
  centroCostoId: string | null; bienPadreId: string | null; bienPadre: { id: string; numero: number; descripcion: string } | null;
  componentes: { id: string; numero: number; descripcion: string; estado: string }[];
  valorTotal: string; finVida: string; mejoras: { id: string; tipo?: 'MEJORA' | 'REVALUO'; fecha: string; descripcion: string; importe: string; mesesAdicionales: number; asientoId: string | null }[];
}

/** E85: revalúo técnico — el valor residual según el tasador a la fecha. */
function FormRevaluo({ bienId, residual, onGuardado }: { bienId: string; residual: string; onGuardado: () => void }) {
  const op = useOperacion();
  const cuentas = useTodasLasCuentas();
  const [f, setF] = useState({ fecha: hoy(), valor: '', meses: '0', cuenta: null as string | null });
  const guardar = async () => {
    const body = { fecha: f.fecha, valorRevaluado: numeroCelda(f.valor), mesesAdicionales: Number(f.meses) || 0, cuentaContrapartidaId: f.cuenta };
    if (await op.ejecutar(() => api(`/bienes-uso/${bienId}/revaluos`, { metodo: 'POST', body }), () => 'Revalúo registrado')) onGuardado();
  };
  return (
    <Stack>
      <SimpleGrid cols={2}>
        <TextInput label="Fecha" type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.currentTarget.value })} />
        <TextInput label="Valor revaluado" inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.currentTarget.value })} />
        <TextInput label="Meses que agrega" inputMode="numeric" value={f.meses} onChange={(e) => setF({ ...f, meses: e.currentTarget.value })} />
        <Select label="Cuenta de contrapartida" searchable data={cuentas} value={f.cuenta} onChange={(v) => setF({ ...f, cuenta: v })} />
      </SimpleGrid>
      <Text size="sm">Residual contable actual: {formatoMoneda(residual)}</Text>
      <Text size="xs" c="dimmed">La diferencia con el residual contable va contra la cuenta elegida (normalmente Saldo por revalúo, en el patrimonio neto). Desde ese mes se amortiza el valor revaluado en la vida útil que queda.</Text>
      {op.alerta}
      <Group><Button loading={op.enviando} disabled={!f.valor || !f.cuenta} onClick={() => void guardar()}>Guardar revalúo</Button></Group>
    </Stack>
  );
}

/** E84: alta de una mejora (suma valor y meses de vida útil desde su fecha). */
function FormMejora({ bienId, onGuardado }: { bienId: string; onGuardado: () => void }) {
  const op = useOperacion();
  const cuentas = useTodasLasCuentas();
  const [f, setF] = useState({ fecha: hoy(), descripcion: '', importe: '', meses: '0', cuenta: null as string | null });
  const guardar = async () => {
    const body = { fecha: f.fecha, descripcion: f.descripcion, importe: numeroCelda(f.importe), mesesAdicionales: Number(f.meses) || 0, cuentaContrapartidaId: f.cuenta };
    if (await op.ejecutar(() => api(`/bienes-uso/${bienId}/mejoras`, { metodo: 'POST', body }), () => 'Mejora registrada')) onGuardado();
  };
  return (
    <Stack>
      <TextInput label="Descripción de la mejora" value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.currentTarget.value })} />
      <SimpleGrid cols={2}>
        <TextInput label="Fecha" type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.currentTarget.value })} />
        <TextInput label="Importe" inputMode="decimal" value={f.importe} onChange={(e) => setF({ ...f, importe: e.currentTarget.value })} />
        <TextInput label="Meses que agrega" inputMode="numeric" value={f.meses} onChange={(e) => setF({ ...f, meses: e.currentTarget.value })} />
        <Select label="Cuenta de contrapartida" searchable data={cuentas} value={f.cuenta} onChange={(v) => setF({ ...f, cuenta: v })} />
      </SimpleGrid>
      <Text size="xs" c="dimmed">Desde el mes de la mejora, lo que falta amortizar se reparte en la vida útil que queda (con los meses que agrega).</Text>
      {op.alerta}
      <Group><Button loading={op.enviando} disabled={!f.descripcion.trim() || !f.importe || !f.cuenta} onClick={() => void guardar()}>Guardar mejora</Button></Group>
    </Stack>
  );
}

export function FichaBienPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const { puede } = useAuth();
  const op = useOperacion();
  const [baja, setBaja] = useState<{ fecha: string; motivo: string } | null>(null);
  const [editando, setEditando] = useState(false);
  const [mejorando, setMejorando] = useState(false);
  const [revaluando, setRevaluando] = useState(false);
  const navegar = useNavigate();
  const eliminar = async () => {
    if (!window.confirm('¿Eliminar el bien? Se anula su asiento de alta.')) return;
    if (await op.ejecutar(() => api(`/bienes-uso/${id}`, { metodo: 'DELETE' }), () => 'Bien eliminado')) { refrescar(); navegar('/contabilidad/bienes'); }
  };
  const q = useQuery({ queryKey: ['/bienes-uso', id], queryFn: () => api<Ficha>(`/bienes-uso/${id}`) });
  const refrescar = () => void qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('/bienes-uso') });
  const darBaja = async () => {
    if (await op.ejecutar(() => api(`/bienes-uso/${id}/baja`, { metodo: 'POST', body: baja }), () => 'Bien dado de baja')) { setBaja(null); refrescar(); }
  };
  const anularBaja = async () => {
    if (await op.ejecutar(() => api(`/bienes-uso/${id}/baja/anular`, { metodo: 'POST' }), () => 'Baja anulada')) refrescar();
  };
  const b = q.data;
  const centros = useCentrosCosto();
  const eliminarMejora = async (m: { id: string; descripcion: string }) => {
    if (!window.confirm(`¿Eliminar la mejora "${m.descripcion}"? Se anula su asiento.`)) return;
    if (await op.ejecutar(() => api(`/bienes-uso/${id}/mejoras/${m.id}`, { metodo: 'DELETE' }), () => 'Mejora eliminada')) refrescar();
  };
  return (
    <Paper withBorder p="md" radius="md">
      {errorConsulta(q.error)}
      {b && <>
        <Group justify="space-between" mb="md">
          <Title order={3}>{`Bien N° ${b.numero} — ${b.descripcion}`}</Title>
          {puede('bienes.gestionar') && <Group gap="xs">
            {b.estado === 'ACTIVO' && <Button size="xs" variant="default" onClick={() => setEditando(true)}>Editar</Button>}
            {b.estado === 'ACTIVO' && b.origen !== 'FACTURA' && !b.amortizaciones.length && !b.mejoras.length && <Button size="xs" variant="subtle" color="red" onClick={() => void eliminar()}>Eliminar</Button>}
            {b.estado === 'ACTIVO'
              ? <Button size="xs" color="red" variant="light" onClick={() => setBaja({ fecha: hoy(), motivo: 'DESUSO' })}>Dar de baja</Button>
              : b.motivoBaja !== 'VENTA' && <Button size="xs" variant="default" onClick={() => void anularBaja()}>Anular baja</Button>}
          </Group>}
        </Group>
        {op.alerta}
        <SimpleGrid cols={{ base: 2, md: 4 }} mb="md">
          <Text size="sm"><b>Rubro:</b> {b.rubro.nombre}</Text>
          <Text size="sm"><b>Alta:</b> {formatoFecha(b.fechaAlta)} ({ORIGENES[b.origen]})</Text>
          <Text size="sm"><b>Valor de origen:</b> {formatoMoneda(b.valorOrigen)}</Text>
          {b.monedaCodigo && <Text size="sm"><b>Valor en moneda de origen:</b> {b.monedaCodigo} {formatoMoneda(b.valorMonedaOrigen ?? '0').replace(/^\$\s?/, '')} (cotización {Number(b.cotizacionOrigen ?? 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 6 })})</Text>}
          <Text size="sm"><b>Vida útil:</b> {b.vidaUtilMeses} meses</Text>
          <Text size="sm"><b>Valor residual:</b> {formatoMoneda(b.valorResidual)}</Text>
          {b.mejoras.length > 0 && <Text size="sm"><b>Valor con mejoras y revalúos:</b> {formatoMoneda(b.valorTotal)}</Text>}
          <Text size="sm"><b>Fin de la vida útil:</b> {`${b.finVida.slice(5, 7)}/${b.finVida.slice(0, 4)}`}</Text>
          <Text size="sm"><b>Amortización contabilizada:</b> {formatoMoneda(b.amortizacionContabilizada)}</Text>
          <Text size="sm"><b>Residual contable:</b> {formatoMoneda(b.residualContable)}</Text>
          <Text size="sm"><b>Estado:</b> {estado(b)} {b.fechaBaja ? formatoFecha(b.fechaBaja) : ''}</Text>
          {b.centroCostoId && <Text size="sm"><b>Centro de costo:</b> {centros.find((c) => c.value === b.centroCostoId)?.label ?? ''}</Text>}
          {b.bienPadre && <Text size="sm"><b>Componente de:</b> <Anchor size="sm" component={Link} to={`/contabilidad/bienes/${b.bienPadre.id}`}>{`N° ${b.bienPadre.numero} — ${b.bienPadre.descripcion}`}</Anchor></Text>}
        </SimpleGrid>
        {b.componentes.length > 0 && <>
          <Title order={5} mb="xs">Componentes</Title>
          <Stack gap={2} mb="md">
            {b.componentes.map((c) => <Group key={c.id} gap="xs"><Anchor size="sm" component={Link} to={`/contabilidad/bienes/${c.id}`}>{`N° ${c.numero} — ${c.descripcion}`}</Anchor>{c.estado === 'BAJA' && <Badge size="xs" variant="light" color="gray">Baja</Badge>}</Group>)}
          </Stack>
        </>}
        <DatosImpositivosBien key={`${b.id}-${b.vidaUtilImpositivaAnios}-${b.valorTerreno}`} bien={b} puedeEditar={puede('bienes.gestionar')} alGuardar={refrescar} />
        <Group justify="space-between" mb="xs">
          <Title order={5}>Mejoras y revalúos</Title>
          {puede('bienes.gestionar') && b.estado === 'ACTIVO' && <Group gap="xs">
            <Button size="xs" variant="light" onClick={() => setMejorando(true)}>Agregar mejora</Button>
            <Button size="xs" variant="light" onClick={() => setRevaluando(true)}>Revalúo técnico</Button>
          </Group>}
        </Group>
        {b.mejoras.length > 0 ? <Table withTableBorder striped mb="md">
          <Table.Thead><Table.Tr><Table.Th>Fecha</Table.Th><Table.Th>Tipo</Table.Th><Table.Th>Descripción</Table.Th><Table.Th ta="right">Importe</Table.Th><Table.Th ta="right">Meses que agrega</Table.Th><Table.Th /></Table.Tr></Table.Thead>
          <Table.Tbody>
            {b.mejoras.map((m, i) => <Table.Tr key={m.id}>
              <Table.Td>{formatoFecha(m.fecha)}</Table.Td><Table.Td>{m.tipo === 'REVALUO' ? 'Revalúo' : 'Mejora'}</Table.Td><Table.Td>{m.descripcion}</Table.Td><Table.Td ta="right">{formatoMoneda(m.importe)}</Table.Td><Table.Td ta="right">{m.mesesAdicionales}</Table.Td>
              <Table.Td>{puede('bienes.gestionar') && b.estado === 'ACTIVO' && i === b.mejoras.length - 1 && <Button size="compact-xs" variant="subtle" color="red" aria-label={`Eliminar ${m.tipo === 'REVALUO' ? 'revalúo' : 'mejora'} ${m.descripcion}`} onClick={() => void eliminarMejora(m)}>Eliminar</Button>}</Table.Td>
            </Table.Tr>)}
          </Table.Tbody>
        </Table> : <Text size="sm" c="dimmed" mb="md">Sin mejoras ni revalúos</Text>}
        <Title order={5} mb="xs">Amortizaciones</Title>
        <Table withTableBorder striped>
          <Table.Thead><Table.Tr><Table.Th>Mes</Table.Th><Table.Th ta="right">Importe</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {Number(b.amortizacionInicial) > 0 && <Table.Tr><Table.Td>{`Acumulada al ${formatoFecha(b.fechaAmortizacionInicial)}`}</Table.Td><Table.Td ta="right">{formatoMoneda(b.amortizacionInicial)}</Table.Td></Table.Tr>}
            {b.amortizaciones.map((a) => <Table.Tr key={`${a.mes}-${a.asientoId}`}><Table.Td>{`${a.mes.slice(5, 7)}/${a.mes.slice(0, 4)}`}</Table.Td><Table.Td ta="right">{formatoMoneda(a.importe)}</Table.Td></Table.Tr>)}
          </Table.Tbody>
        </Table>
      </>}
      <Modal opened={editando} onClose={() => setEditando(false)} title="Editar bien" size="lg">
        {editando && b && <FormEdicionBien bien={{ id: b.id, origen: b.origen, descripcion: b.descripcion, vidaUtilMeses: b.vidaUtilMeses, valorResidual: b.valorResidual, fechaAlta: b.fechaAlta, valorOrigen: b.valorOrigen, centroCostoId: b.centroCostoId, bienPadreId: b.bienPadreId, monedaCodigo: b.monedaCodigo, valorMonedaOrigen: b.valorMonedaOrigen, cotizacionOrigen: b.cotizacionOrigen }} conAmortizaciones={b.amortizaciones.length > 0 || b.mejoras.length > 0} onGuardado={() => { setEditando(false); refrescar(); }} />}
      </Modal>
      <Modal opened={mejorando} onClose={() => setMejorando(false)} title="Agregar mejora" size="lg">
        {mejorando && b && <FormMejora bienId={b.id} onGuardado={() => { setMejorando(false); refrescar(); }} />}
      </Modal>
      <Modal opened={revaluando} onClose={() => setRevaluando(false)} title="Revalúo técnico" size="lg">
        {revaluando && b && <FormRevaluo bienId={b.id} residual={b.residualContable} onGuardado={() => { setRevaluando(false); refrescar(); }} />}
      </Modal>
      <Modal opened={!!baja} onClose={() => setBaja(null)} title="Dar de baja">
        {baja && <Stack>
          <TextInput label="Fecha" type="date" value={baja.fecha} onChange={(e) => setBaja({ ...baja, fecha: e.currentTarget.value })} />
          <Select label="Motivo" allowDeselect={false} data={[{ value: 'DESUSO', label: 'Desuso' }, { value: 'SINIESTRO', label: 'Siniestro' }, { value: 'ROBO', label: 'Robo' }]} value={baja.motivo} onChange={(v) => setBaja({ ...baja, motivo: v ?? 'DESUSO' })} />
          <Text size="sm" c="dimmed">El residual contable va a Bajas de bienes de uso. Para vender un bien, usá un comprobante de venta con el renglón "Bien de uso".</Text>
          {op.alerta}
          <Group><Button color="red" loading={op.enviando} onClick={() => void darBaja()}>Dar de baja</Button></Group>
        </Stack>}
      </Modal>
    </Paper>
  );
}
