import { Badge, Button, Checkbox, Group, Modal, NumberInput, Paper, SegmentedControl, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api/cliente';
import { SelectorArticulo } from '../articulos/SelectorArticulo';
import { useAuth } from '../auth/AuthContext';
import { formatoMoneda } from '../compras/formato';
import { ejercicioPorDefecto, useEjercicios } from '../contabilidad/comun';
import { SelectorTercero } from '../terceros/SelectorTercero';
import { errorConsulta, useOperacion } from '../tesoreria/comun';
import { enBorrador, EstadoPresupuesto, mmaaaa, pctTexto, PresupuestoLista } from './comun';

interface FilaVenta { id: string | null; nombre: string; presupuesto: string; real: string; desvio: string; desvioPct: string | null; sinPresupuesto: boolean }
interface Ventas {
  presupuesto: { id: string; nombre: string; estado: EstadoPresupuesto }; por: 'articulo' | 'cliente'; desde: string; hasta: string;
  moneda: 'NOMINAL' | 'HOY'; indiceBase: string | null; filas: FilaVenta[]; totales: Omit<FilaVenta, 'id' | 'nombre' | 'sinPresupuesto'>;
}

/** E78: presupuesto de ventas por artículo o por cliente contra lo facturado. */
export function VentasPresupuestoPage() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const op = useOperacion();
  const ejercicios = useEjercicios();
  const [ejercicioId, setEjercicioId] = useState<string | null>(null);
  useEffect(() => { if (!ejercicioId && ejercicios.data?.length) setEjercicioId(ejercicioPorDefecto(ejercicios.data)!.id); }, [ejercicios.data, ejercicioId]);
  const lista = useQuery({ queryKey: ['/presupuestos', ejercicioId], queryFn: () => api<PresupuestoLista[]>('/presupuestos', { query: { ejercicioId: ejercicioId! } }), enabled: !!ejercicioId });
  const [id, setId] = useState<string | null>(null);
  useEffect(() => { if (lista.data && !lista.data.some((p) => p.id === id)) setId((lista.data.find((p) => p.vigente) ?? lista.data[0])?.id ?? null); }, [lista.data, id]);
  const [por, setPor] = useState<'articulo' | 'cliente'>('articulo');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [hoy, setHoy] = useState(false);
  const query = { por, ...(desde ? { desde } : {}), ...(hasta ? { hasta } : {}), ...(hoy ? { moneda: 'hoy' } : {}) };
  const q = useQuery({ queryKey: ['/presupuestos/ventas', id, query], queryFn: () => api<Ventas>(`/presupuestos/${id}/ventas`, { query }), enabled: !!id });
  const d = q.data;
  const editable = puede('presupuesto.editar') && enBorrador(d?.presupuesto.estado);
  const [modal, setModal] = useState(false);
  const [elegido, setElegido] = useState<string | null>(null);
  const [total, setTotal] = useState<number | string>('');
  const refrescar = () => void qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('/presupuestos') });
  const clave = (x: string) => (por === 'articulo' ? { articuloId: x } : { terceroId: x });
  const guardar = async () => {
    if (await op.ejecutar(() => api(`/presupuestos/${id}/ventas`, { metodo: 'PUT', body: { ...clave(elegido!), total: Number(total) } }), () => 'Línea guardada')) { setModal(false); refrescar(); }
  };
  const quitar = async (f: FilaVenta) => {
    if (!f.id || !window.confirm(`¿Quitar ${f.nombre} del presupuesto de ventas?`)) return;
    if (await op.ejecutar(() => api(`/presupuestos/${id}/ventas`, { metodo: 'DELETE', query: clave(f.id!) }), () => 'Línea quitada')) refrescar();
  };
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Presupuesto de ventas</Title>
        {editable && <Button size="xs" onClick={() => { op.setError(''); setElegido(null); setTotal(''); setModal(true); }}>Agregar o cambiar línea</Button>}
      </Group>
      <Group mb="md" align="flex-end">
        <Select label="Ejercicio" w={180} allowDeselect={false} value={ejercicioId} onChange={(v) => { setEjercicioId(v); setId(null); setDesde(''); setHasta(''); }}
          data={(ejercicios.data ?? []).map((e) => ({ value: e.id, label: `Ejercicio ${e.numero} (${e.desde.slice(0, 4)})` }))} />
        <Select label="Presupuesto" w={220} allowDeselect={false} value={id} onChange={(v) => { setId(v); setDesde(''); setHasta(''); }} data={(lista.data ?? []).map((p) => ({ value: p.id, label: `${p.nombre}${p.vigente ? ' (vigente)' : ''}` }))} />
        <SegmentedControl data={[{ value: 'articulo', label: 'Por artículo' }, { value: 'cliente', label: 'Por cliente' }]} value={por} onChange={(v) => setPor(v as 'articulo' | 'cliente')} />
        <TextInput label="Desde" type="month" w={150} value={desde || d?.desde || ''} onChange={(e) => setDesde(e.currentTarget.value)} />
        <TextInput label="Hasta" type="month" w={150} value={hasta || d?.hasta || ''} onChange={(e) => setHasta(e.currentTarget.value)} />
        <Checkbox label="En moneda de hoy" checked={hoy} onChange={(e) => setHoy(e.currentTarget.checked)} mb={8} />
      </Group>
      {op.alerta}
      {errorConsulta(lista.error)}
      {errorConsulta(q.error)}
      {lista.data && !lista.data.length && <Text c="dimmed" size="sm">No hay presupuestos en el ejercicio.</Text>}
      {d && <>
        {d.indiceBase && <Text size="sm" c="dimmed" mb="xs">Importes en moneda de {mmaaaa(d.indiceBase)}</Text>}
        <Table withTableBorder striped>
          <Table.Thead><Table.Tr><Table.Th>{por === 'articulo' ? 'Artículo' : 'Cliente'}</Table.Th><Table.Th ta="right">Presupuesto</Table.Th><Table.Th ta="right">Facturado</Table.Th><Table.Th ta="right">Desvío</Table.Th><Table.Th ta="right">Desvío %</Table.Th><Table.Th /></Table.Tr></Table.Thead>
          <Table.Tbody>
            {d.filas.map((f) => (
              <Table.Tr key={f.id ?? 'sin'}>
                <Table.Td>{f.nombre} {f.sinPresupuesto && <Badge size="xs" variant="light" color="gray">Sin presupuestar</Badge>}</Table.Td>
                <Table.Td ta="right">{formatoMoneda(f.presupuesto)}</Table.Td><Table.Td ta="right">{formatoMoneda(f.real)}</Table.Td>
                <Table.Td ta="right" c={Number(f.desvio) < 0 ? 'red' : 'green'}>{formatoMoneda(f.desvio)}</Table.Td><Table.Td ta="right">{pctTexto(f.desvioPct)}</Table.Td>
                <Table.Td>{editable && f.id && !f.sinPresupuesto && <Button size="xs" variant="subtle" color="red" onClick={() => void quitar(f)}>Quitar</Button>}</Table.Td>
              </Table.Tr>
            ))}
            {!d.filas.length && <Table.Tr><Table.Td colSpan={6}><Text size="sm" c="dimmed">Sin presupuesto ni ventas en el período.</Text></Table.Td></Table.Tr>}
          </Table.Tbody>
          <Table.Tfoot><Table.Tr data-testid="total-ventas"><Table.Th>Total</Table.Th><Table.Th ta="right">{formatoMoneda(d.totales.presupuesto)}</Table.Th><Table.Th ta="right">{formatoMoneda(d.totales.real)}</Table.Th><Table.Th ta="right">{formatoMoneda(d.totales.desvio)}</Table.Th><Table.Th ta="right">{pctTexto(d.totales.desvioPct)}</Table.Th><Table.Th /></Table.Tr></Table.Tfoot>
        </Table>
        <Text size="xs" c="dimmed" mt="xs">Neto de IVA en pesos; las notas de crédito restan. El total anual se reparte en partes iguales entre los meses del ejercicio.</Text>
      </>}
      <Modal opened={modal} onClose={() => setModal(false)} title={por === 'articulo' ? 'Presupuesto de un artículo' : 'Presupuesto de un cliente'}>
        <Stack>
          {por === 'articulo'
            ? <SelectorArticulo label="Artículo" value={elegido} onChange={(a) => setElegido(a?.id ?? null)} />
            : <SelectorTercero tipo="cliente" label="Cliente" value={elegido} onChange={(t) => setElegido(t?.id ?? null)} />}
          <NumberInput label="Total anual" decimalSeparator="," thousandSeparator="." min={0} value={total} onChange={setTotal} />
          {op.alerta}
          <Group><Button loading={op.enviando} disabled={!elegido || total === '' || Number(total) < 0} onClick={() => void guardar()}>Guardar</Button></Group>
        </Stack>
      </Modal>
    </Paper>
  );
}
