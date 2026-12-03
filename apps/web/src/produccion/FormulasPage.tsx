import { ActionIcon, Alert, Badge, Button, Group, Modal, Paper, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useCuentasImputables } from '../abm/opciones';
import { api, ErrorApi } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { cuerpoFormula, type FormulaForm } from './comun';

interface Formula { id: string; articuloId: string; codigo: string; descripcion: string; cantidadBase: string; costoConversion: string; cuentaConversionId: string | null; activa: boolean; renglones: { articuloId: string; cantidad: string; mermaPct: string }[] }
interface Articulo { id: string; codigo: string; descripcion: string; controlaStock: boolean }

export const useArticulosStock = () =>
  (useQuery({ queryKey: ['/articulos', 'produccion'], queryFn: () => api<{ items: Articulo[] }>('/articulos', { query: { porPagina: 200 } }) }).data?.items ?? []).filter((a) => a.controlaStock);

const vacia = (): FormulaForm => ({ articuloId: null, cantidadBase: '1', costoConversion: '', cuentaConversionId: null, renglones: [{ articuloId: '', cantidad: '', mermaPct: '' }] });

export function FormulasPage() {
  const qc = useQueryClient();
  const opera = useAuth().puede('stock.operar');
  const articulos = useArticulosStock();
  const cuentas = useCuentasImputables();
  const q = useQuery({ queryKey: ['/produccion/formulas'], queryFn: () => api<Formula[]>('/produccion/formulas') });
  const [editar, setEditar] = useState<{ id?: string; f: FormulaForm } | null>(null);
  const [error, setError] = useState('');
  const opciones = articulos.map((a) => ({ value: a.id, label: `${a.codigo} ${a.descripcion}` }));
  const guardar = async () => {
    if (!editar) return;
    setError('');
    try {
      await api(editar.id ? `/produccion/formulas/${editar.id}` : '/produccion/formulas', { metodo: editar.id ? 'PUT' : 'POST', body: cuerpoFormula(editar.f) });
      notifications.show({ color: 'green', message: 'Fórmula guardada' });
      setEditar(null);
      void qc.invalidateQueries({ queryKey: ['/produccion/formulas'] });
    } catch (e) { setError(e instanceof ErrorApi ? e.mensaje : 'Error inesperado'); }
  };
  const activar = async (f: Formula) => {
    try {
      await api(`/produccion/formulas/${f.id}/activa`, { metodo: 'PATCH', body: { activa: !f.activa } });
      void qc.invalidateQueries({ queryKey: ['/produccion/formulas'] });
    } catch (e) {
      notifications.show({ color: 'red', message: e instanceof ErrorApi ? e.mensaje : 'Error inesperado' });
    }
  };
  const set = (c: Partial<FormulaForm>) => editar && setEditar({ ...editar, f: { ...editar.f, ...c } });
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Fórmulas</Title>
        {opera && <Button leftSection={<IconPlus size={14} />} onClick={() => { setError(''); setEditar({ f: vacia() }); }}>Nueva fórmula</Button>}
      </Group>
      <Table withTableBorder striped>
        <Table.Thead><Table.Tr><Table.Th>Producto</Table.Th><Table.Th ta="right">Rinde</Table.Th><Table.Th ta="right">Insumos</Table.Th><Table.Th ta="right">Conversión por unidad</Table.Th><Table.Th>Estado</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>
          {(q.data ?? []).map((f) => (
            <Table.Tr key={f.id}>
              <Table.Td>{`${f.codigo} ${f.descripcion}`}</Table.Td>
              <Table.Td ta="right">{Number(f.cantidadBase).toLocaleString('es-AR')}</Table.Td>
              <Table.Td ta="right">{f.renglones.length}</Table.Td>
              <Table.Td ta="right">{Number(f.costoConversion).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</Table.Td>
              <Table.Td>{f.activa ? <Badge color="green">Activa</Badge> : <Badge color="gray">Inactiva</Badge>}</Table.Td>
              <Table.Td>
                {opera && <Group gap={4}>
                  <Button size="compact-xs" variant="light" onClick={() => { setError(''); setEditar({ id: f.id, f: { articuloId: f.articuloId, cantidadBase: String(Number(f.cantidadBase)), costoConversion: String(Number(f.costoConversion)), cuentaConversionId: f.cuentaConversionId, renglones: f.renglones.map((r) => ({ articuloId: r.articuloId, cantidad: String(Number(r.cantidad)), mermaPct: String(Number(r.mermaPct)) })) } }); }}>Editar</Button>
                  <Button size="compact-xs" variant="subtle" onClick={() => void activar(f)}>{f.activa ? 'Desactivar' : 'Activar'}</Button>
                </Group>}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {q.data && !q.data.length && <Text size="sm" c="dimmed" mt="sm">No hay fórmulas.</Text>}
      <Modal opened={!!editar} onClose={() => setEditar(null)} title={editar?.id ? 'Editar fórmula' : 'Nueva fórmula'} size="xl">
        {editar && (
          <Stack>
            <Group align="flex-end">
              <Select label="Producto" w={320} searchable data={opciones} value={editar.f.articuloId} onChange={(v) => set({ articuloId: v })} />
              <TextInput label="Rinde (cantidad base)" w={160} inputMode="decimal" value={editar.f.cantidadBase} onChange={(e) => set({ cantidadBase: e.currentTarget.value })} />
            </Group>
            <Text fw={600} size="sm">Insumos</Text>
            {editar.f.renglones.map((r, i) => (
              <Group key={i} align="flex-end">
                <Select aria-label={`Insumo ${i + 1}`} w={320} searchable data={opciones} value={r.articuloId || null} onChange={(v) => set({ renglones: editar.f.renglones.map((x, j) => (j === i ? { ...x, articuloId: v ?? '' } : x)) })} />
                <TextInput aria-label={`Cantidad del insumo ${i + 1}`} placeholder="Cantidad" w={120} inputMode="decimal" value={r.cantidad} onChange={(e) => set({ renglones: editar.f.renglones.map((x, j) => (j === i ? { ...x, cantidad: e.currentTarget.value } : x)) })} />
                <TextInput aria-label={`Merma del insumo ${i + 1}`} placeholder="Merma %" w={100} inputMode="decimal" value={r.mermaPct} onChange={(e) => set({ renglones: editar.f.renglones.map((x, j) => (j === i ? { ...x, mermaPct: e.currentTarget.value } : x)) })} />
                <ActionIcon variant="subtle" color="red" aria-label="Quitar insumo" mb={4} onClick={() => set({ renglones: editar.f.renglones.filter((_, j) => j !== i) })}><IconTrash size={14} /></ActionIcon>
              </Group>
            ))}
            <Button variant="subtle" size="xs" w="fit-content" leftSection={<IconPlus size={14} />} onClick={() => set({ renglones: [...editar.f.renglones, { articuloId: '', cantidad: '', mermaPct: '' }] })}>Agregar insumo</Button>
            <Group align="flex-end">
              <TextInput label="Costo de conversión por unidad" description="Mano de obra y gastos" w={220} inputMode="decimal" value={editar.f.costoConversion} onChange={(e) => set({ costoConversion: e.currentTarget.value })} />
              <Select label="Cuenta del costo de conversión" w={340} searchable clearable data={cuentas} value={editar.f.cuentaConversionId} onChange={(v) => set({ cuentaConversionId: v })} />
            </Group>
            {error && <Alert color="red">{error}</Alert>}
            <Group justify="flex-end"><Button onClick={() => void guardar()}>Guardar</Button></Group>
          </Stack>
        )}
      </Modal>
    </Paper>
  );
}
