import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { CompositeChart } from '@mantine/charts';
import { Alert, Button, Checkbox, Group, Modal, Paper, SegmentedControl, Select, Table, Text, TextInput, Title } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, descargar } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { formatoFecha, formatoMoneda, hoy } from '../compras/formato';
import { errorConsulta } from './comun';
import { EditorEscenario, type Escenario } from './EditorEscenario';

type Ingresos = { cheques: string; transferencias: string; cobranzas: string; vencidoACobrar: string; otrosIngresos?: string };
type Egresos = { chequesPropios: string; ordenesPago: string; proveedores: string; vencidoAPagar: string; sueldos?: string; cargasSociales?: string; impuestos?: string; otrosEgresos?: string };
export interface FilaFlujo { desde: string; hasta: string; etiqueta: string; ingresos: Ingresos; egresos: Egresos; totalIngresos: string; totalEgresos: string; saldo: string }
export interface Flujo { desde: string; hasta: string; agrupar: string; incluirVencidos: boolean; saldoInicial: string; filas: FilaFlujo[]; primerNegativo: string | null; escenario?: { id: string; nombre: string } | null }
interface ItemDetalle { concepto: string; fecha: string; descripcion: string; tercero: string; importe: string }
type Periodo = { desde: string; hasta: string; etiqueta: string };

const COL_ING: [keyof Ingresos, string][] = [['cheques', 'Cheques'], ['transferencias', 'Transferencias'], ['cobranzas', 'Cobranzas'], ['vencidoACobrar', 'Vencido a cobrar'], ['otrosIngresos', 'Otros ingresos']];
const COL_EGR: [keyof Egresos, string][] = [['chequesPropios', 'Cheques propios'], ['ordenesPago', 'OP aprobadas'], ['proveedores', 'Proveedores'], ['vencidoAPagar', 'Vencido a pagar'], ['sueldos', 'Sueldos'], ['cargasSociales', 'Cargas sociales'], ['impuestos', 'Impuestos'], ['otrosEgresos', 'Otros egresos']];
/** E82: columnas que solo aparecen con un escenario que les da importe. */
const DE_ESCENARIO = new Set<string>(['otrosIngresos', 'sueldos', 'cargasSociales', 'impuestos', 'otrosEgresos']);
const NOMBRES: Record<string, string> = Object.fromEntries([...COL_ING, ...COL_EGR].map(([k, v]) => [k, v]));

/** Datos del gráfico: ingresos y egresos por período con el saldo. */
export const serieFlujo = (filas: FilaFlujo[]) => filas.map((f) => ({ periodo: f.etiqueta, ingresos: Number(f.totalIngresos), egresos: Number(f.totalEgresos), saldo: Number(f.saldo) }));

export function TablaFlujo({ datos, onPeriodo }: { datos: Flujo; onPeriodo: (p: Periodo) => void }) {
  const celda = (v: string | undefined) => (Number(v ?? 0) ? formatoMoneda(v!) : '—');
  const visible = <K extends string>(lado: 'ingresos' | 'egresos') => ([k]: [K, string]) => !DE_ESCENARIO.has(k) || datos.filas.some((f) => Number((f[lado] as Record<string, string | undefined>)[k] ?? 0) !== 0);
  const colIng = COL_ING.filter(visible('ingresos')), colEgr = COL_EGR.filter(visible('egresos'));
  return <>
    {datos.primerNegativo && <Alert color="red" mb="sm">{`El saldo queda negativo en ${datos.primerNegativo}`}</Alert>}
    <Table.ScrollContainer minWidth={1300}>
      <Table withTableBorder striped highlightOnHover>
        <Table.Thead>
          <Table.Tr><Table.Th>Período</Table.Th>{colIng.map(([k, t]) => <Table.Th key={k} ta="right" c="teal">{t}</Table.Th>)}{colEgr.map(([k, t]) => <Table.Th key={k} ta="right" c="red">{t}</Table.Th>)}<Table.Th ta="right">Total ingresos</Table.Th><Table.Th ta="right">Total egresos</Table.Th><Table.Th ta="right">Saldo</Table.Th></Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          <Table.Tr><Table.Td fw={600}>Saldo inicial</Table.Td>{[...colIng, ...colEgr].map(([k]) => <Table.Td key={k} />)}<Table.Td /><Table.Td /><Table.Td ta="right" fw={600}>{formatoMoneda(datos.saldoInicial)}</Table.Td></Table.Tr>
          {datos.filas.map((f) => (
            <Table.Tr key={f.desde} style={{ cursor: 'pointer' }} onClick={() => onPeriodo({ desde: f.desde, hasta: f.hasta, etiqueta: f.etiqueta })}>
              <Table.Td>{f.etiqueta}</Table.Td>
              {colIng.map(([k]) => <Table.Td key={k} ta="right" c={k === 'vencidoACobrar' && !datos.incluirVencidos ? 'dimmed' : undefined}>{celda(f.ingresos[k])}</Table.Td>)}
              {colEgr.map(([k]) => <Table.Td key={k} ta="right" c={k === 'vencidoAPagar' && !datos.incluirVencidos ? 'dimmed' : undefined}>{celda(f.egresos[k])}</Table.Td>)}
              <Table.Td ta="right">{formatoMoneda(f.totalIngresos)}</Table.Td>
              <Table.Td ta="right">{formatoMoneda(f.totalEgresos)}</Table.Td>
              <Table.Td ta="right" fw={600} c={Number(f.saldo) < 0 ? 'red' : undefined} data-negativo={Number(f.saldo) < 0 ? 'true' : 'false'}>{formatoMoneda(f.saldo)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  </>;
}

/** Hoy en Argentina (como la API), sin importar la zona horaria del navegador. */
const hoyAR = () => hoyEn(ZONA_ARGENTINA);
const enSemanas = (n: number) => { const d = new Date(`${hoyAR()}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n * 7); return d.toISOString().slice(0, 10); };
/** "Hasta" por defecto según la agrupación: 4 semanas por día, 8 por semana, 26 por mes. */
export const hastaPorDefecto = (agrupar: string) => enSemanas(agrupar === 'dia' ? 4 : agrupar === 'mes' ? 26 : 8);

export function FlujoFondosPage() {
  const [agrupar, setAgrupar] = useState('semana');
  const [hasta, setHasta] = useState(hastaPorDefecto('semana'));
  const [incluirVencidos, setIncluirVencidos] = useState(true);
  const [periodo, setPeriodo] = useState<Periodo | null>(null);
  const [escenarioId, setEscenarioId] = useState<string | null>(null);
  const [editor, setEditor] = useState<'nuevo' | Escenario | null>(null);
  const { puede } = useAuth();
  const escenarios = useQuery({ queryKey: ['/tesoreria/escenarios'], queryFn: () => api<Escenario[]>('/tesoreria/escenarios') });
  const elegido = escenarios.data?.find((e) => e.id === escenarioId) ?? null;
  const query = { hasta, agrupar, incluirVencidos: String(incluirVencidos), ...(elegido ? { escenarioId: elegido.id } : {}) };
  const q = useQuery({ queryKey: ['/tesoreria/flujo', query], queryFn: () => api<Flujo>('/tesoreria/flujo', { query }), enabled: !!hasta });
  const detalle = useQuery({
    queryKey: ['/tesoreria/flujo/detalle', periodo, incluirVencidos, elegido?.id ?? null],
    queryFn: () => api<ItemDetalle[]>('/tesoreria/flujo/detalle', { query: { desde: periodo!.desde, hasta: periodo!.hasta, incluirVencidos: String(incluirVencidos), ...(elegido ? { escenarioId: elegido.id } : {}) } }), enabled: !!periodo,
  });
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Flujo de fondos proyectado</Title>
        <Group gap="xs">
          <Button variant="light" size="xs" leftSection={<IconDownload size={14} />} onClick={() => void descargar('/tesoreria/flujo', { ...query, formato: 'xlsx' }, `flujo-${hoy()}.xlsx`)}>Excel</Button>
          <Button variant="light" size="xs" leftSection={<IconDownload size={14} />} onClick={() => void descargar('/tesoreria/flujo', { ...query, formato: 'pdf' }, `flujo-${hoy()}.pdf`)}>PDF</Button>
        </Group>
      </Group>
      <Group align="flex-end" mb="xs">
        <SegmentedControl data={[{ value: 'dia', label: 'Día' }, { value: 'semana', label: 'Semana' }, { value: 'mes', label: 'Mes' }]} value={agrupar}
          onChange={(v) => { setAgrupar(v); setHasta(hastaPorDefecto(v)); }} />
        <TextInput label="Hasta" type="date" w={170} value={hasta} onChange={(e) => setHasta(e.currentTarget.value)} />
        <Checkbox label="Incluir vencidos" checked={incluirVencidos} onChange={(e) => setIncluirVencidos(e.currentTarget.checked)} mb={8} />
        <Select label="Escenario" w={220} placeholder="Sin escenario" clearable data={(escenarios.data ?? []).map((e) => ({ value: e.id, label: e.nombre }))} value={elegido?.id ?? null} onChange={setEscenarioId} />
        {puede('tesoreria.operar') && <>
          {elegido && <Button variant="subtle" size="xs" mb={6} onClick={() => setEditor(elegido)}>Modificar escenario</Button>}
          <Button variant="subtle" size="xs" mb={6} onClick={() => setEditor('nuevo')}>Nuevo escenario</Button>
        </>}
      </Group>
      <Text size="xs" c="dimmed" mb="md">En pesos (dólares a la cotización del día). Saldo de bancos y cajas, cheques en cartera y en tránsito, transferencias a acreditar y cobranzas por vencimiento, menos cheques propios diferidos, OP aprobadas y facturas de proveedores por vencimiento. Lo vencido va al primer período.</Text>
      {errorConsulta(q.error)}
      {q.data && <>
        <CompositeChart h={240} mb="md" dataKey="periodo" data={serieFlujo(q.data.filas)} valueFormatter={(v) => formatoMoneda(v)} withLegend
          series={[{ name: 'ingresos', label: 'Ingresos', color: 'teal.5', type: 'bar' }, { name: 'egresos', label: 'Egresos', color: 'red.5', type: 'bar' }, { name: 'saldo', label: 'Saldo', color: 'indigo.6', type: 'line' }]} />
        <TablaFlujo datos={q.data} onPeriodo={setPeriodo} />
      </>}
      {editor && <EditorEscenario key={editor === 'nuevo' ? 'nuevo' : editor.id} escenario={editor === 'nuevo' ? null : editor} abierto cerrar={() => setEditor(null)} guardado={(id) => { setEditor(null); setEscenarioId(id); }} />}
      <Modal opened={!!periodo} onClose={() => setPeriodo(null)} title={`Detalle ${periodo?.etiqueta ?? ''}`} size="xl">
        {errorConsulta(detalle.error)}
        <Table withTableBorder striped>
          <Table.Thead><Table.Tr><Table.Th>Concepto</Table.Th><Table.Th>Fecha</Table.Th><Table.Th>Comprobante / valor</Table.Th><Table.Th>Tercero</Table.Th><Table.Th ta="right">Importe</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {(detalle.data ?? []).map((d, i) => <Table.Tr key={i}><Table.Td>{NOMBRES[d.concepto] ?? d.concepto}</Table.Td><Table.Td>{formatoFecha(d.fecha)}</Table.Td><Table.Td>{d.descripcion}</Table.Td><Table.Td>{d.tercero}</Table.Td><Table.Td ta="right">{formatoMoneda(d.importe)}</Table.Td></Table.Tr>)}
            {detalle.data && !detalle.data.length && <Table.Tr><Table.Td colSpan={5}><Text size="sm" c="dimmed">Sin movimientos en el período</Text></Table.Td></Table.Tr>}
          </Table.Tbody>
        </Table>
      </Modal>
    </Paper>
  );
}
