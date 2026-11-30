import { ActionIcon, Alert, Badge, Button, Group, Modal, NumberInput, Paper, Select, Stack, Table, Text, Textarea, TextInput, Title } from '@mantine/core';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, ErrorApi } from '../api/cliente';
import { formatoFecha } from '../compras/formato';
import { useDepositos } from './comun';

/** E61: lotes (con vencimiento) y números de serie en los renglones que mueven stock. */

export type ControlLote = 'NINGUNO' | 'LOTE' | 'SERIE';
export interface LoteRenglon { codigo?: string; loteId?: string; vencimiento?: string | null; cantidad: number }
export interface LotesDeRenglon { lotes?: LoteRenglon[]; series?: string[] }

export const resumenLotes = (r: LotesDeRenglon) =>
  r.series?.length ? r.series.join(', ') : (r.lotes ?? []).map((l) => `${l.codigo ?? ''} × ${Number(l.cantidad).toLocaleString('es-AR')}`).join(' · ');

/** ¿El renglón tiene lo que exige su control? En las salidas de lote, sin elegir vale (manda la propuesta del servidor). */
export function lotesCompletos(control: ControlLote | undefined, modo: 'entrada' | 'salida', cantidad: number, r: LotesDeRenglon) {
  if (!control || control === 'NINGUNO') return true;
  if (control === 'SERIE') return (r.series ?? []).length === cantidad;
  if (modo === 'salida' && !r.lotes?.length) return true;
  return Math.abs((r.lotes ?? []).reduce((s, l) => s + Number(l.cantidad), 0) - cantidad) < 1e-9;
}

/** Datos de lotes para la API: entrada `{ codigo, vencimiento, cantidad }`, salida `{ loteId, cantidad }`, o las series. */
export function lotesParaApi(r: LotesDeRenglon, modo: 'entrada' | 'salida') {
  if (r.series?.length) return { series: r.series };
  if (!r.lotes?.length) return {};
  return { lotes: r.lotes.map((l) => (modo === 'entrada' ? { codigo: l.codigo, vencimiento: l.vencimiento || null, cantidad: l.cantidad } : { loteId: l.loteId, cantidad: l.cantidad })) };
}

const seriesDeTexto = (t: string) => t.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);

export function ModalLotesEntrada({ opened, control, codigo, cantidad, valor, onChange, onClose }: {
  opened: boolean; control: ControlLote; codigo: string; cantidad: number; valor: LotesDeRenglon; onChange: (v: LotesDeRenglon) => void; onClose: () => void;
}) {
  const [filas, setFilas] = useState<{ codigo: string; vencimiento: string; cantidad: string }[]>([]);
  const [series, setSeries] = useState('');
  useEffect(() => {
    if (!opened) return;
    setFilas(valor.lotes?.length ? valor.lotes.map((l) => ({ codigo: l.codigo ?? '', vencimiento: l.vencimiento ?? '', cantidad: String(l.cantidad) })) : [{ codigo: '', vencimiento: '', cantidad: String(cantidad || '') }]);
    setSeries((valor.series ?? []).join('\n'));
  }, [opened]); // eslint-disable-line react-hooks/exhaustive-deps
  const suma = filas.reduce((s, f) => s + (Number(f.cantidad) || 0), 0);
  const lista = seriesDeTexto(series);
  const aceptar = () => {
    if (control === 'SERIE') onChange({ series: lista });
    else onChange({ lotes: filas.filter((f) => f.codigo.trim() && Number(f.cantidad) > 0).map((f) => ({ codigo: f.codigo.trim(), vencimiento: f.vencimiento || null, cantidad: Number(f.cantidad) })) });
    onClose();
  };
  return (
    <Modal opened={opened} onClose={onClose} title={control === 'SERIE' ? `Números de serie de ${codigo}` : `Lotes de ${codigo}`} size="lg">
      <Stack>
        {control === 'SERIE' ? (
          <>
            <Textarea label="Números de serie" description="Uno por línea" autosize minRows={4} value={series} onChange={(e) => setSeries(e.currentTarget.value)} />
            {lista.length !== cantidad && <Text size="sm" c="orange">{`Hay ${lista.length} números de serie y el renglón ${cantidad}`}</Text>}
          </>
        ) : (
          <>
            {filas.map((f, i) => (
              <Group key={i} align="flex-end">
                <TextInput label={`Lote ${i + 1}`} w={180} value={f.codigo} onChange={(e) => setFilas(filas.map((x, j) => (j === i ? { ...x, codigo: e.currentTarget.value } : x)))} />
                <TextInput label="Vencimiento" type="date" value={f.vencimiento} onChange={(e) => setFilas(filas.map((x, j) => (j === i ? { ...x, vencimiento: e.currentTarget.value } : x)))} />
                <TextInput label={`Cantidad del lote ${i + 1}`} w={140} inputMode="decimal" value={f.cantidad} onChange={(e) => setFilas(filas.map((x, j) => (j === i ? { ...x, cantidad: e.currentTarget.value.replace(',', '.') } : x)))} />
                <ActionIcon variant="subtle" color="red" mb={4} aria-label="Quitar lote" onClick={() => setFilas(filas.filter((_, j) => j !== i))}><IconTrash size={14} /></ActionIcon>
              </Group>
            ))}
            <Button variant="subtle" size="xs" w="fit-content" leftSection={<IconPlus size={14} />} onClick={() => setFilas([...filas, { codigo: '', vencimiento: '', cantidad: '' }])}>Agregar lote</Button>
            {Math.abs(suma - cantidad) > 1e-9 && <Text size="sm" c="orange">{`Los lotes suman ${suma.toLocaleString('es-AR')} y el renglón ${cantidad.toLocaleString('es-AR')}`}</Text>}
          </>
        )}
        <Group justify="flex-end"><Button onClick={aceptar}>Aceptar</Button></Group>
      </Stack>
    </Modal>
  );
}

interface Propuesta { lotes: { loteId: string; codigo: string; vencimiento: string | null; cantidad: string }[]; faltante: string; disponibles: { loteId: string; codigo: string; vencimiento: string | null; cantidad: string; vencido: boolean }[] }

export function ModalLotesSalida({ opened, control, articuloId, depositoId, fecha, codigo, cantidad, valor, onChange, onClose }: {
  opened: boolean; control: ControlLote; articuloId: string; depositoId: string | null; fecha: string; codigo: string; cantidad: number;
  valor: LotesDeRenglon; onChange: (v: LotesDeRenglon) => void; onClose: () => void;
}) {
  const [sacar, setSacar] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const q = useQuery({
    queryKey: ['/stock/lotes/propuesta', articuloId, depositoId, cantidad, fecha],
    queryFn: () => api<Propuesta>('/stock/lotes/propuesta', { query: { articuloId, depositoId, cantidad, fecha } }),
    enabled: opened && !!depositoId && cantidad > 0,
  });
  useEffect(() => {
    if (!opened || !q.data) return;
    const elegidos = control === 'SERIE'
      ? [...(valor.series ?? []).map((s) => q.data!.disponibles.find((d) => d.codigo === s)?.loteId), ...(valor.lotes ?? []).map((l) => l.loteId)].filter((x): x is string => !!x).map((id) => [id, '1'])
      : valor.lotes?.length ? valor.lotes.map((l) => [l.loteId!, String(l.cantidad)]) : q.data.lotes.map((l) => [l.loteId, String(Number(l.cantidad))]);
    setSacar(Object.fromEntries(elegidos));
  }, [opened, q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (q.error) setError(q.error instanceof ErrorApi ? q.error.mensaje : 'Error al cargar los lotes'); }, [q.error]);
  const disponibles = q.data?.disponibles ?? [];
  const suma = Object.values(sacar).reduce((s, v) => s + (Number(v) || 0), 0);
  const aceptar = () => {
    const elegidos = disponibles.filter((d) => Number(sacar[d.loteId]) > 0);
    if (control === 'SERIE') onChange({ series: elegidos.map((d) => d.codigo) });
    else onChange({ lotes: elegidos.map((d) => ({ loteId: d.loteId, codigo: d.codigo, cantidad: Number(sacar[d.loteId]) })) });
    onClose();
  };
  return (
    <Modal opened={opened} onClose={onClose} title={control === 'SERIE' ? `Números de serie de ${codigo}` : `Lotes de ${codigo}`} size="lg">
      <Stack>
        {!depositoId && <Alert color="yellow">Elija el depósito para ver los lotes.</Alert>}
        {error && <Alert color="red">{error}</Alert>}
        {depositoId && !disponibles.length && !q.isLoading && <Text size="sm" c="dimmed">No hay lotes con stock en el depósito.</Text>}
        {disponibles.length > 0 && (
          <Table withTableBorder>
            <Table.Thead><Table.Tr><Table.Th>{control === 'SERIE' ? 'Serie' : 'Lote'}</Table.Th><Table.Th>Vencimiento</Table.Th><Table.Th ta="right">Disponible</Table.Th><Table.Th w={130}>A sacar</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {disponibles.map((d) => (
                <Table.Tr key={d.loteId}>
                  <Table.Td>{d.codigo}</Table.Td>
                  <Table.Td>{d.vencimiento ? formatoFecha(d.vencimiento) : '—'} {d.vencido && <Badge color="red" size="xs">Vencido</Badge>}</Table.Td>
                  <Table.Td ta="right">{Number(d.cantidad).toLocaleString('es-AR')}</Table.Td>
                  <Table.Td>
                    {control === 'SERIE'
                      ? <Button size="compact-xs" variant={sacar[d.loteId] ? 'filled' : 'light'} aria-label={`Sacar ${d.codigo}`} onClick={() => setSacar({ ...sacar, [d.loteId]: sacar[d.loteId] ? '' : '1' })}>{sacar[d.loteId] ? 'Elegida' : 'Elegir'}</Button>
                      : <TextInput size="xs" aria-label={`Sacar de ${d.codigo}`} inputMode="decimal" value={sacar[d.loteId] ?? ''} onChange={(e) => setSacar({ ...sacar, [d.loteId]: e.currentTarget.value.replace(',', '.') })} />}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
        {Math.abs(suma - cantidad) > 1e-9 && disponibles.length > 0 && <Text size="sm" c="orange">{`Se eligieron ${suma.toLocaleString('es-AR')} y el renglón es de ${cantidad.toLocaleString('es-AR')}`}</Text>}
        <Group justify="flex-end"><Button onClick={aceptar}>Aceptar</Button></Group>
      </Stack>
    </Modal>
  );
}

/** Botón *Lotes* del renglón: abre el modal de entrada o de salida y muestra el resumen. */
export function BotonLotes({ control, modo, codigo, articuloId, depositoId, fecha, cantidad, valor, onChange }: {
  control: ControlLote | undefined; modo: 'entrada' | 'salida'; codigo: string; articuloId: string; depositoId?: string | null; fecha: string; cantidad: number; valor: LotesDeRenglon; onChange: (v: LotesDeRenglon) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  if (!control || control === 'NINGUNO') return null;
  const ok = lotesCompletos(control, modo, cantidad, valor);
  const resumen = resumenLotes(valor);
  return (
    <>
      <Button size="compact-xs" variant="light" color={ok ? undefined : 'orange'} aria-label={`Lotes de ${codigo}`} onClick={() => setAbierto(true)}>
        {resumen || (control === 'SERIE' ? 'Series' : modo === 'salida' ? 'Lotes (automático)' : 'Lotes')}
      </Button>
      {modo === 'entrada'
        ? <ModalLotesEntrada opened={abierto} control={control} codigo={codigo} cantidad={cantidad} valor={valor} onChange={onChange} onClose={() => setAbierto(false)} />
        : <ModalLotesSalida opened={abierto} control={control} articuloId={articuloId} depositoId={depositoId ?? null} fecha={fecha} codigo={codigo} cantidad={cantidad} valor={valor} onChange={onChange} onClose={() => setAbierto(false)} />}
    </>
  );
}

interface FilaLote { articuloId: string; codigo: string; descripcion: string; loteId: string; lote: string; vencimiento: string | null; deposito: string; cantidad: string; diasParaVencer: number | null }

export function LotesVencimientosPage() {
  const [dias, setDias] = useState<string | number>('');
  const [depositoId, setDepositoId] = useState<string | null>(null);
  const depositos = (useDepositos().data ?? []).map((d) => ({ value: d.id, label: d.nombre }));
  const q = useQuery({
    queryKey: ['/stock/lotes', dias, depositoId],
    queryFn: () => (dias === '' ? api<FilaLote[]>('/stock/lotes', { query: { depositoId } }) : api<FilaLote[]>('/stock/vencimientos', { query: { dias, depositoId } })),
  });
  return (
    <Paper withBorder p="md" radius="md">
      <Title order={3} mb="md">Lotes y vencimientos</Title>
      <Group align="flex-end" mb="md">
        <NumberInput label="Vencen en los próximos días" description="Vacío: todos los lotes con stock" w={240} min={0} value={dias} onChange={setDias} />
        <Select label="Depósito" w={220} clearable data={depositos} value={depositoId} onChange={setDepositoId} />
      </Group>
      {q.error && <Alert color="red">{q.error instanceof ErrorApi ? q.error.mensaje : 'Error al cargar'}</Alert>}
      <Table withTableBorder striped>
        <Table.Thead><Table.Tr><Table.Th>Artículo</Table.Th><Table.Th>Lote / serie</Table.Th><Table.Th>Vencimiento</Table.Th><Table.Th ta="right">Días</Table.Th><Table.Th>Depósito</Table.Th><Table.Th ta="right">Cantidad</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {(q.data ?? []).map((f) => (
            <Table.Tr key={`${f.loteId}-${f.deposito}`}>
              <Table.Td>{`${f.codigo} ${f.descripcion}`}</Table.Td>
              <Table.Td>{f.lote}</Table.Td>
              <Table.Td c={f.diasParaVencer !== null && f.diasParaVencer < 0 ? 'red' : undefined}>{f.vencimiento ? formatoFecha(f.vencimiento) : '—'}</Table.Td>
              <Table.Td ta="right" c={f.diasParaVencer !== null && f.diasParaVencer < 0 ? 'red' : undefined}>{f.diasParaVencer ?? ''}</Table.Td>
              <Table.Td>{f.deposito}</Table.Td>
              <Table.Td ta="right">{Number(f.cantidad).toLocaleString('es-AR')}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {q.data && !q.data.length && <Text size="sm" c="dimmed" mt="sm">No hay lotes para mostrar.</Text>}
    </Paper>
  );
}

interface Trazabilidad { lote: { id: string; codigo: string; vencimiento: string | null; articulo: string; descripcion: string; control: ControlLote }; movimientos: { id: string; fecha: string; documento: string; tercero: string; deposito: string; cantidad: string; anulacion: boolean }[] }

function TablaTrazabilidad({ t }: { t: Trazabilidad }) {
  return (
    <Paper withBorder p="sm" mb="md">
      <Text fw={600} mb="xs">{`${t.lote.control === 'SERIE' ? 'Serie' : 'Lote'} ${t.lote.codigo} · ${t.lote.articulo} ${t.lote.descripcion}${t.lote.vencimiento ? ` · vence ${formatoFecha(t.lote.vencimiento)}` : ''}`}</Text>
      <Table withTableBorder>
        <Table.Thead><Table.Tr><Table.Th>Fecha</Table.Th><Table.Th>Documento</Table.Th><Table.Th>Proveedor / cliente</Table.Th><Table.Th>Depósito</Table.Th><Table.Th ta="right">Cantidad</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {t.movimientos.map((m) => (
            <Table.Tr key={m.id}>
              <Table.Td>{formatoFecha(m.fecha)}</Table.Td>
              <Table.Td>{m.documento}{m.anulacion ? ' (anulación)' : ''}</Table.Td>
              <Table.Td>{m.tercero}</Table.Td>
              <Table.Td>{m.deposito}</Table.Td>
              <Table.Td ta="right">{Number(m.cantidad).toLocaleString('es-AR')}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Paper>
  );
}

export function TrazabilidadPage() {
  const [loteId, setLoteId] = useState<string | null>(null);
  const [serie, setSerie] = useState('');
  const [buscada, setBuscada] = useState('');
  const lotes = useQuery({ queryKey: ['/stock/lotes', 'todos'], queryFn: () => api<FilaLote[]>('/stock/lotes', { query: { conStock: 'false' } }) }).data ?? [];
  const opciones = [...new Map(lotes.map((l) => [l.loteId, { value: l.loteId, label: `${l.codigo} · ${l.lote}` }])).values()];
  const traz = useQuery({ queryKey: ['/stock/lotes/trazabilidad', loteId], queryFn: () => api<Trazabilidad>(`/stock/lotes/${loteId}/trazabilidad`), enabled: !!loteId });
  const series = useQuery({ queryKey: ['/stock/series', buscada], queryFn: () => api<Trazabilidad[]>('/stock/series', { query: { numero: buscada } }), enabled: !!buscada });
  return (
    <Paper withBorder p="md" radius="md">
      <Title order={3} mb="md">Trazabilidad</Title>
      <Group align="flex-end" mb="md">
        <Select label="Artículo y lote" w={360} searchable clearable data={opciones} value={loteId} onChange={(v) => { setLoteId(v); setBuscada(''); }} />
        <TextInput label="Número de serie" w={220} value={serie} onChange={(e) => setSerie(e.currentTarget.value)} />
        <Button variant="light" disabled={!serie.trim()} onClick={() => { setLoteId(null); setBuscada(serie.trim()); }}>Buscar serie</Button>
      </Group>
      {traz.data && <TablaTrazabilidad t={traz.data} />}
      {series.data?.map((t) => <TablaTrazabilidad key={t.lote.id} t={t} />)}
      {series.data && !series.data.length && <Text size="sm" c="dimmed">No se encontró ese número de serie.</Text>}
    </Paper>
  );
}
