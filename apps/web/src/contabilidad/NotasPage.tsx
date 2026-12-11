import { ActionIcon, Button, Group, Modal, Paper, Select, Stack, Table, Text, Textarea, TextInput, Title } from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconDownload, IconPlus } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, descargar } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { errorConsulta, useOperacion } from '../tesoreria/comun';
import { ejercicioPorDefecto } from './comun';

interface Nota { id: string; orden: number; titulo: string; texto: string }
interface Ejercicio { id: string; numero: number; desde: string; hasta: string; estado: string }

/** Notas a los estados contables por ejercicio y descarga del juego completo en PDF. */
export function NotasPage() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const op = useOperacion();
  const ejercicios = useQuery({ queryKey: ['/contabilidad/ejercicios'], queryFn: () => api<Ejercicio[]>('/contabilidad/ejercicios') });
  const [ejercicioId, setEjercicioId] = useState<string | null>(null);
  useEffect(() => {
    if (!ejercicioId && ejercicios.data?.length) setEjercicioId(ejercicioPorDefecto(ejercicios.data)!.id);
  }, [ejercicios.data, ejercicioId]);
  const notas = useQuery({ queryKey: ['/contabilidad/notas', ejercicioId], queryFn: () => api<Nota[]>('/contabilidad/notas', { query: { ejercicioId: ejercicioId ?? '' } }), enabled: !!ejercicioId });
  const [edicion, setEdicion] = useState<Nota | 'nueva' | null>(null);
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const editar = puede('contabilidad.cerrar');
  const ejecutar = async (fn: () => Promise<unknown>, mensaje: string) => {
    const r = await op.ejecutar(fn, () => mensaje);
    void qc.invalidateQueries({ queryKey: ['/contabilidad/notas'] });
    return r;
  };
  const abrir = (n: Nota | 'nueva') => { setEdicion(n); setTitulo(n === 'nueva' ? '' : n.titulo); setTexto(n === 'nueva' ? '' : n.texto); };
  const lista = notas.data ?? [];
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Notas a los estados contables</Title>
        <Group gap="xs">
          {editar && <Button size="xs" leftSection={<IconPlus size={14} />} disabled={!ejercicioId} onClick={() => abrir('nueva')}>Nueva nota</Button>}
          {editar && <Button size="xs" variant="light" disabled={!ejercicioId} onClick={() => void ejecutar(() => api('/contabilidad/notas/copiar', { metodo: 'POST', body: { ejercicioId } }), 'Notas copiadas')}>Copiar del ejercicio anterior</Button>}
          <Button size="xs" variant="light" leftSection={<IconDownload size={14} />} disabled={!ejercicioId}
            onClick={() => void descargar('/contabilidad/estados/completo', { ejercicioId: ejercicioId ?? '' }, 'estados-contables.pdf')}>Juego completo (PDF)</Button>
        </Group>
      </Group>
      <Select label="Ejercicio" w={260} mb="md" allowDeselect={false} value={ejercicioId} onChange={setEjercicioId}
        data={(ejercicios.data ?? []).map((e) => ({ value: e.id, label: `Ejercicio ${e.numero} (${e.estado === 'CERRADO' ? 'cerrado' : 'abierto'})` }))} />
      <Text size="xs" c="dimmed" mb="sm">El juego completo reúne situación patrimonial, resultados, evolución del patrimonio neto, flujo de efectivo, estas notas, la planilla de bienes de uso y el anexo de gastos.</Text>
      {errorConsulta(notas.error)}
      {op.alerta}
      <Table withTableBorder striped>
        <Table.Thead><Table.Tr><Table.Th w={60}>Nota</Table.Th><Table.Th>Título</Table.Th>{editar && <Table.Th w={260}>Acciones</Table.Th>}</Table.Tr></Table.Thead>
        <Table.Tbody>
          {lista.map((n, i) => (
            <Table.Tr key={n.id}>
              <Table.Td>{n.orden}</Table.Td>
              <Table.Td>{n.titulo}</Table.Td>
              {editar && (
                <Table.Td>
                  <Group gap={4} wrap="nowrap">
                    <ActionIcon variant="subtle" aria-label="Subir" disabled={i === 0} onClick={() => void ejecutar(() => api(`/contabilidad/notas/${n.id}/mover`, { metodo: 'POST', body: { direccion: 'ARRIBA' } }), 'Nota movida')}><IconArrowUp size={14} /></ActionIcon>
                    <ActionIcon variant="subtle" aria-label="Bajar" disabled={i === lista.length - 1} onClick={() => void ejecutar(() => api(`/contabilidad/notas/${n.id}/mover`, { metodo: 'POST', body: { direccion: 'ABAJO' } }), 'Nota movida')}><IconArrowDown size={14} /></ActionIcon>
                    <Button size="compact-xs" variant="subtle" onClick={() => abrir(n)}>Modificar</Button>
                    <Button size="compact-xs" variant="subtle" color="red" onClick={() => { if (window.confirm(`¿Eliminar la nota ${n.orden}?`)) void ejecutar(() => api(`/contabilidad/notas/${n.id}`, { metodo: 'DELETE' }), 'Nota eliminada'); }}>Eliminar</Button>
                  </Group>
                </Table.Td>
              )}
            </Table.Tr>
          ))}
          {!lista.length && <Table.Tr><Table.Td colSpan={3}><Text size="sm" c="dimmed" ta="center">Sin notas para el ejercicio</Text></Table.Td></Table.Tr>}
        </Table.Tbody>
      </Table>
      <Modal opened={!!edicion} onClose={() => setEdicion(null)} title={edicion === 'nueva' ? 'Nueva nota' : 'Modificar nota'} size="xl">
        <Stack>
          <TextInput label="Título" value={titulo} onChange={(e) => setTitulo(e.currentTarget.value)} />
          <Textarea label="Texto" autosize minRows={8} maxRows={24} value={texto} onChange={(e) => setTexto(e.currentTarget.value)} />
          {op.alerta}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setEdicion(null)}>Cancelar</Button>
            <Button loading={op.enviando} disabled={!titulo.trim() || !texto.trim()} onClick={async () => {
              const body = { titulo, texto };
              const r = await ejecutar(() => (edicion === 'nueva'
                ? api('/contabilidad/notas', { metodo: 'POST', body: { ...body, ejercicioId } })
                : api(`/contabilidad/notas/${(edicion as Nota).id}`, { metodo: 'PUT', body })), 'Nota guardada');
              if (r) setEdicion(null);
            }}>Guardar</Button>
          </Group>
        </Stack>
      </Modal>
    </Paper>
  );
}
