import { Badge, Paper, Stack, Switch, Table, Text, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Maestro } from '../abm/Maestro';
import { api } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { hoy } from '../compras/formato';
import { type MonedaWeb, useMonedas } from '../monedas/useMonedas';
import { errorConsulta, useOperacion } from '../tesoreria/comun';

interface Cotizacion { id: string; monedaCodigo: string; fecha: string; valor: string }
const fecha = (s: string) => s.slice(0, 10).split('-').reverse().join('/');
const SIEMPRE = ['ARS', 'USD'];

/** E118: catálogo de monedas; la empresa habilita las que usa además de ARS y USD. */
function CatalogoMonedas() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const op = useOperacion();
  const q = useQuery({ queryKey: ['/monedas', 'todas'], queryFn: () => api<MonedaWeb[]>('/monedas', { query: { todas: 'true' } }) });
  const cambiar = async (m: MonedaWeb, habilitada: boolean) => {
    if (await op.ejecutar(() => api(`/monedas/${m.codigo}`, { metodo: 'PUT', body: { habilitada } }), () => (habilitada ? `${m.nombre} habilitada` : `${m.nombre} deshabilitada`)))
      void qc.invalidateQueries({ queryKey: ['/monedas'] });
  };
  return (
    <Paper withBorder p="md" radius="md">
      <Title order={3} mb="xs">Monedas</Title>
      <Text size="sm" c="dimmed" mb="md">ARS y USD están siempre habilitadas. Deshabilitar una moneda impide documentos nuevos en ella; lo ya cargado no cambia.</Text>
      {op.alerta}
      {errorConsulta(q.error)}
      <Table withTableBorder striped>
        <Table.Thead><Table.Tr><Table.Th>Código</Table.Th><Table.Th>Moneda</Table.Th><Table.Th>Símbolo</Table.Th><Table.Th>Código ARCA</Table.Th><Table.Th>Habilitada</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {(q.data ?? []).map((m) => (
            <Table.Tr key={m.codigo}>
              <Table.Td>{m.codigo}</Table.Td>
              <Table.Td>{m.nombre}</Table.Td>
              <Table.Td>{m.simbolo}</Table.Td>
              <Table.Td>{m.codigoArca}</Table.Td>
              <Table.Td>
                {SIEMPRE.includes(m.codigo) && <Badge size="xs" variant="light" mr="xs">Siempre</Badge>}
                <Switch aria-label={`Habilitar ${m.codigo}`} display="inline-block" checked={m.habilitada} disabled={SIEMPRE.includes(m.codigo) || !puede('moneda.editar') || op.enviando} onChange={(e) => void cambiar(m, e.currentTarget.checked)} />
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Paper>
  );
}

export function MonedasPage() {
  const extranjeras = useMonedas().filter((o) => o.value !== 'ARS');
  return (
    <Stack>
      <CatalogoMonedas />
      <Maestro<Cotizacion>
        config={{
          titulo: 'Cotizaciones',
          ruta: '/cotizaciones',
          soloAlta: true,
          permisoEditar: 'moneda.editar',
          valoresNuevos: { monedaCodigo: 'USD', fecha: hoy() },
          campos: [
            { nombre: 'monedaCodigo', etiqueta: 'Moneda', tipo: 'select', requerido: true, opciones: extranjeras },
            { nombre: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', requerido: true },
            { nombre: 'valor', etiqueta: 'Cotización (pesos por unidad)', tipo: 'numero', requerido: true },
          ],
          columnas: [
            { campo: 'fecha', titulo: 'Fecha', render: (c) => fecha(c.fecha) },
            { campo: 'monedaCodigo', titulo: 'Moneda' },
            { campo: 'valor', titulo: 'Cotización', render: (c) => `$ ${Number(c.valor).toLocaleString('es-AR', { minimumFractionDigits: 2 })}` },
          ],
        }}
      />
    </Stack>
  );
}
