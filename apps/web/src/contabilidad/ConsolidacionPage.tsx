import { Alert, Button, Group, Modal, MultiSelect, Paper, ScrollArea, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, descargar } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { formatoMoneda, hoy } from '../compras/formato';
import { errorConsulta, useOperacion } from '../tesoreria/comun';

interface Grupo { id: string; nombre: string; empresas: string[]; cuentasEliminacion: string[] }
interface Fila { codigo: string; nombre: string; nivel: number; importes: Record<string, string>; eliminacion: string; consolidado: string }
interface Bloque { filas: Fila[]; totales: Record<string, string> }
interface Balance {
  fecha: string; control: string; avisos: string[];
  empresas: { id: string; razonSocial: string; ejercicio: number | null }[];
  bloques: Record<'activo' | 'pasivo' | 'patrimonioNeto' | 'resultadosPositivos' | 'resultadosNegativos', Bloque>;
}
interface NodoCuenta { codigo: string; nombre: string; hijos: NodoCuenta[] }
const BLOQUES: [keyof Balance['bloques'], string][] = [['activo', 'Activo'], ['pasivo', 'Pasivo'], ['patrimonioNeto', 'Patrimonio neto'], ['resultadosPositivos', 'Resultados positivos'], ['resultadosNegativos', 'Resultados negativos']];
const plano = (ns: NodoCuenta[]): NodoCuenta[] => ns.flatMap((n) => [n, ...plano(n.hijos ?? [])]);

function TablaBloque({ titulo, b, empresas }: { titulo: string; b: Bloque; empresas: Balance['empresas'] }) {
  return (
    <ScrollArea mb="sm">
      <Table withTableBorder miw={360 + 150 * (empresas.length + 2)}>
        <Table.Thead><Table.Tr><Table.Th>{titulo}</Table.Th>{empresas.map((e) => <Table.Th key={e.id} ta="right">{e.razonSocial}</Table.Th>)}<Table.Th ta="right">Eliminaciones</Table.Th><Table.Th ta="right">Consolidado</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {b.filas.map((f) => (
            <Table.Tr key={f.codigo}>
              <Table.Td><Text size="sm" pl={(f.nivel - 1) * 12} fw={f.nivel <= 2 ? 700 : 400}>{f.codigo} {f.nombre}</Text></Table.Td>
              {empresas.map((e) => <Table.Td key={e.id} ta="right">{formatoMoneda(f.importes[e.id] ?? '0')}</Table.Td>)}
              <Table.Td ta="right" c={f.eliminacion !== '0' ? 'orange' : undefined}>{formatoMoneda(f.eliminacion)}</Table.Td>
              <Table.Td ta="right" fw={600}>{formatoMoneda(f.consolidado)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
        <Table.Tfoot><Table.Tr><Table.Th>Total {titulo.toLowerCase()}</Table.Th>{empresas.map((e) => <Table.Th key={e.id} ta="right">{formatoMoneda(b.totales[e.id] ?? '0')}</Table.Th>)}<Table.Th ta="right">{formatoMoneda(b.totales.eliminacion)}</Table.Th><Table.Th ta="right">{formatoMoneda(b.totales.consolidado)}</Table.Th></Table.Tr></Table.Tfoot>
      </Table>
    </ScrollArea>
  );
}

/** Balance consolidado de un grupo de empresas (la empresa actual es la controlante). */
export function ConsolidacionPage() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const op = useOperacion();
  const grupos = useQuery({ queryKey: ['/contabilidad/consolidacion/grupos'], queryFn: () => api<Grupo[]>('/contabilidad/consolidacion/grupos') });
  const [grupoId, setGrupoId] = useState<string | null>(null);
  useEffect(() => {
    if (!grupoId && grupos.data?.length) setGrupoId(grupos.data[0].id);
  }, [grupos.data, grupoId]);
  const [fecha, setFecha] = useState(hoy());
  const [nivel, setNivel] = useState<string | null>('3');
  const query = { fecha, nivel: nivel ?? undefined };
  const balance = useQuery({ queryKey: ['/contabilidad/consolidacion/balance', grupoId, query], queryFn: () => api<Balance>(`/contabilidad/consolidacion/grupos/${grupoId}/balance`, { query }), enabled: !!grupoId && !!fecha });
  const editar = puede('contabilidad.cerrar');
  const [edicion, setEdicion] = useState<Grupo | 'nuevo' | null>(null);
  const [nombre, setNombre] = useState('');
  const [empresas, setEmpresas] = useState<string[]>([]);
  const [cuentas, setCuentas] = useState<string[]>([]);
  const accesibles = useQuery({ queryKey: ['/contabilidad/consolidacion/empresas'], queryFn: () => api<{ id: string; razonSocial: string }[]>('/contabilidad/consolidacion/empresas'), enabled: !!edicion });
  const plan = useQuery({ queryKey: ['/plan-cuentas'], queryFn: () => api<NodoCuenta[]>('/plan-cuentas'), enabled: !!edicion });
  const abrir = (g: Grupo | 'nuevo') => {
    op.setError('');
    setEdicion(g);
    setNombre(g === 'nuevo' ? '' : g.nombre);
    setEmpresas(g === 'nuevo' ? [] : g.empresas);
    setCuentas(g === 'nuevo' ? [] : g.cuentasEliminacion);
  };
  const actual = grupos.data?.find((g) => g.id === grupoId);
  // Grupos y balances: las claves empiezan con /contabilidad/consolidacion (no se comparan por prefijo de texto en TanStack).
  const refrescar = () => qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('/contabilidad/consolidacion') });
  const b = balance.data;
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Consolidación</Title>
        <Group gap="xs">
          {editar && <Button size="xs" onClick={() => abrir('nuevo')}>Nuevo grupo</Button>}
          {editar && actual && <Button size="xs" variant="light" onClick={() => abrir(actual)}>Modificar grupo</Button>}
          <Button size="xs" variant="light" leftSection={<IconDownload size={14} />} disabled={!grupoId}
            onClick={() => void descargar(`/contabilidad/consolidacion/grupos/${grupoId}/balance`, { ...query, formato: 'pdf' }, 'balance-consolidado.pdf')}>PDF</Button>
        </Group>
      </Group>
      <Group mb="md">
        <Select label="Grupo" w={260} allowDeselect={false} value={grupoId} onChange={setGrupoId} data={(grupos.data ?? []).map((g) => ({ value: g.id, label: g.nombre }))} />
        <TextInput label="Al" type="date" value={fecha} onChange={(e) => setFecha(e.currentTarget.value)} />
        <Select label="Nivel" w={100} value={nivel} onChange={setNivel} data={['1', '2', '3', '4', '5']} />
      </Group>
      <Text size="xs" c="dimmed" mb="sm">La empresa actual es la controlante. Se suman las cuentas por código, al 100 %; los saldos de las cuentas de eliminación (saldos entre empresas del grupo) se eliminan completos.</Text>
      {errorConsulta(grupos.error)}
      {errorConsulta(balance.error)}
      {!grupos.isLoading && !grupos.data?.length && <Text c="dimmed" size="sm">No hay grupos de consolidación. {editar ? 'Cree uno con las empresas del grupo.' : ''}</Text>}
      {b && (
        <Stack gap={0}>
          {b.avisos.map((a) => <Alert key={a} color="orange" mb="xs">{a}</Alert>)}
          {BLOQUES.map(([k, t]) => <TablaBloque key={k} titulo={t} b={b.bloques[k]} empresas={b.empresas} />)}
          <Text size="sm" c={b.control === '0' ? 'green' : 'red'} data-testid="control-consolidado">Control (activo − pasivo − PN − resultado): {formatoMoneda(b.control)}</Text>
        </Stack>
      )}
      <Modal opened={!!edicion} onClose={() => setEdicion(null)} title={edicion === 'nuevo' ? 'Nuevo grupo de consolidación' : 'Modificar grupo'} size="lg">
        <Stack>
          <TextInput label="Nombre" value={nombre} onChange={(e) => setNombre(e.currentTarget.value)} />
          <MultiSelect label="Otras empresas del grupo" searchable value={empresas} onChange={setEmpresas}
            data={(accesibles.data ?? []).map((e) => ({ value: e.id, label: e.razonSocial }))} description="Solo las empresas en las que usted puede ver la contabilidad" />
          <MultiSelect label="Cuentas a eliminar (saldos entre empresas del grupo)" searchable value={cuentas} onChange={setCuentas}
            data={plano(plan.data ?? []).map((c) => ({ value: c.codigo, label: `${c.codigo} ${c.nombre}` }))} />
          {op.alerta}
          <Group justify="flex-end">
            {edicion !== 'nuevo' && edicion && <Button color="red" variant="subtle" mr="auto" onClick={async () => {
              if (!window.confirm(`¿Eliminar el grupo ${edicion.nombre}?`)) return;
              if (await op.ejecutar(() => api(`/contabilidad/consolidacion/grupos/${edicion.id}`, { metodo: 'DELETE' }), () => 'Grupo eliminado')) {
                setEdicion(null); setGrupoId(null); void refrescar();
              }
            }}>Eliminar</Button>}
            <Button variant="default" onClick={() => setEdicion(null)}>Cancelar</Button>
            <Button loading={op.enviando} disabled={!nombre.trim() || !empresas.length} onClick={async () => {
              const body = { nombre, empresas, cuentasEliminacion: cuentas };
              const r = await op.ejecutar(() => (edicion === 'nuevo'
                ? api<Grupo>('/contabilidad/consolidacion/grupos', { metodo: 'POST', body })
                : api<Grupo>(`/contabilidad/consolidacion/grupos/${(edicion as Grupo).id}`, { metodo: 'PUT', body })), () => 'Grupo guardado');
              if (r) {
                setEdicion(null);
                setGrupoId(r.id);
                void refrescar();
              }
            }}>Guardar</Button>
          </Group>
        </Stack>
      </Modal>
    </Paper>
  );
}
