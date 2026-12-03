import { ActionIcon, Alert, Badge, Button, Group, Modal, Paper, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ErrorApi } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { hoy } from '../compras/formato';
import { useDepositos } from '../stock/comun';
import { ETIQUETA_ESTADO_ORDEN, insumosDeFormula, type EstadoOrden } from './comun';
import { useArticulosStock } from './FormulasPage';

interface OrdenFila { id: string; numero: number; fecha: string; codigo: string; descripcion: string; cantidad: string; cantidadTerminada: string; estado: EstadoOrden }
interface FormulaApi { articuloId: string; activa: boolean; cantidadBase: string; renglones: { articuloId: string; cantidad: string; mermaPct: string }[] }

export const colorEstado = (e: EstadoOrden) => ({ PENDIENTE: 'gray', EN_CURSO: 'blue', TERMINADA: 'green', CERRADA: 'dark', ANULADA: 'red' })[e];

export function OrdenesProduccionPage() {
  const qc = useQueryClient();
  const navegar = useNavigate();
  const opera = useAuth().puede('stock.operar');
  const articulos = useArticulosStock();
  const depositos = (useDepositos().data ?? []).map((d) => ({ value: d.id, label: d.nombre }));
  const formulas = useQuery({ queryKey: ['/produccion/formulas'], queryFn: () => api<FormulaApi[]>('/produccion/formulas') }).data ?? [];
  const [estado, setEstado] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['/produccion/ordenes', estado], queryFn: () => api<OrdenFila[]>('/produccion/ordenes', { query: { estado } }) });
  const [nueva, setNueva] = useState<{ articuloId: string | null; cantidad: string; fecha: string; depositoInsumosId: string | null; depositoProductoId: string | null; insumos: { articuloId: string; cantidadPorUnidad: string }[] } | null>(null);
  const [error, setError] = useState('');
  const opciones = articulos.map((a) => ({ value: a.id, label: `${a.codigo} ${a.descripcion}` }));
  const elegirProducto = (articuloId: string | null) => {
    const f = formulas.find((x) => x.articuloId === articuloId && x.activa);
    setNueva({ ...nueva!, articuloId, insumos: f ? insumosDeFormula(f, 1).map((i) => ({ articuloId: i.articuloId, cantidadPorUnidad: String(i.cantidadPorUnidad) })) : [] });
  };
  const crear = async () => {
    if (!nueva) return;
    setError('');
    try {
      const o = await api<{ id: string }>('/produccion/ordenes', {
        metodo: 'POST',
        body: {
          articuloId: nueva.articuloId, cantidad: Number(nueva.cantidad), fecha: nueva.fecha, depositoInsumosId: nueva.depositoInsumosId, depositoProductoId: nueva.depositoProductoId,
          renglones: nueva.insumos.filter((i) => i.articuloId && Number(i.cantidadPorUnidad) > 0).map((i) => ({ articuloId: i.articuloId, cantidadPorUnidad: Number(i.cantidadPorUnidad) })),
        },
      });
      void qc.invalidateQueries({ queryKey: ['/produccion/ordenes'] });
      navegar(`/produccion/ordenes/${o.id}`);
    } catch (e) { setError(e instanceof ErrorApi ? e.mensaje : 'Error inesperado'); }
  };
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Órdenes de producción</Title>
        {opera && <Button leftSection={<IconPlus size={14} />} onClick={() => { setError(''); setNueva({ articuloId: null, cantidad: '', fecha: hoy(), depositoInsumosId: null, depositoProductoId: null, insumos: [] }); }}>Nueva orden</Button>}
      </Group>
      <Select label="Estado" w={200} mb="md" clearable data={Object.entries(ETIQUETA_ESTADO_ORDEN).map(([value, label]) => ({ value, label }))} value={estado} onChange={setEstado} />
      <Table withTableBorder striped highlightOnHover>
        <Table.Thead><Table.Tr><Table.Th>N°</Table.Th><Table.Th>Fecha</Table.Th><Table.Th>Producto</Table.Th><Table.Th ta="right">Terminado</Table.Th><Table.Th>Estado</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {(q.data ?? []).map((o) => (
            <Table.Tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => navegar(`/produccion/ordenes/${o.id}`)}>
              <Table.Td>{o.numero}</Table.Td>
              <Table.Td>{o.fecha.slice(0, 10).split('-').reverse().join('/')}</Table.Td>
              <Table.Td>{`${o.codigo} ${o.descripcion}`}</Table.Td>
              <Table.Td ta="right">{`${Number(o.cantidadTerminada).toLocaleString('es-AR')} / ${Number(o.cantidad).toLocaleString('es-AR')}`}</Table.Td>
              <Table.Td><Badge color={colorEstado(o.estado)}>{ETIQUETA_ESTADO_ORDEN[o.estado]}</Badge></Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {q.data && !q.data.length && <Text size="sm" c="dimmed" mt="sm">No hay órdenes.</Text>}
      <Modal opened={!!nueva} onClose={() => setNueva(null)} title="Nueva orden de producción" size="xl">
        {nueva && (
          <Stack>
            <Group align="flex-end">
              <Select label="Producto" w={320} searchable data={opciones} value={nueva.articuloId} onChange={elegirProducto} />
              <TextInput label="Cantidad" w={120} inputMode="decimal" value={nueva.cantidad} onChange={(e) => setNueva({ ...nueva, cantidad: e.currentTarget.value })} />
              <TextInput label="Fecha" type="date" value={nueva.fecha} onChange={(e) => setNueva({ ...nueva, fecha: e.currentTarget.value })} />
            </Group>
            <Group align="flex-end">
              <Select label="Depósito de los insumos" w={240} data={depositos} value={nueva.depositoInsumosId} onChange={(v) => setNueva({ ...nueva, depositoInsumosId: v })} />
              <Select label="Depósito del producto" w={240} clearable placeholder="El de los insumos" data={depositos} value={nueva.depositoProductoId} onChange={(v) => setNueva({ ...nueva, depositoProductoId: v })} />
            </Group>
            <Text fw={600} size="sm">Insumos por unidad</Text>
            {nueva.insumos.map((r, i) => (
              <Group key={i} align="flex-end">
                <Select aria-label={`Insumo ${i + 1}`} w={320} searchable data={opciones} value={r.articuloId || null} onChange={(v) => setNueva({ ...nueva, insumos: nueva.insumos.map((x, j) => (j === i ? { ...x, articuloId: v ?? '' } : x)) })} />
                <TextInput aria-label={`Cantidad por unidad del insumo ${i + 1}`} w={140} inputMode="decimal" value={r.cantidadPorUnidad} onChange={(e) => setNueva({ ...nueva, insumos: nueva.insumos.map((x, j) => (j === i ? { ...x, cantidadPorUnidad: e.currentTarget.value } : x)) })} />
                <Text size="xs" c="dimmed" mb={8}>{nueva.cantidad ? `Planificado: ${(Number(r.cantidadPorUnidad) * Number(nueva.cantidad)).toLocaleString('es-AR', { maximumFractionDigits: 4 })}` : ''}</Text>
                <ActionIcon variant="subtle" color="red" aria-label="Quitar insumo" mb={4} onClick={() => setNueva({ ...nueva, insumos: nueva.insumos.filter((_, j) => j !== i) })}><IconTrash size={14} /></ActionIcon>
              </Group>
            ))}
            <Button variant="subtle" size="xs" w="fit-content" leftSection={<IconPlus size={14} />} onClick={() => setNueva({ ...nueva, insumos: [...nueva.insumos, { articuloId: '', cantidadPorUnidad: '' }] })}>Agregar insumo</Button>
            {error && <Alert color="red">{error}</Alert>}
            <Group justify="flex-end"><Button disabled={!nueva.articuloId || !(Number(nueva.cantidad) > 0) || !nueva.depositoInsumosId} onClick={() => void crear()}>Crear orden</Button></Group>
          </Stack>
        )}
      </Modal>
    </Paper>
  );
}
