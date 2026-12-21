import { Badge, Button, Group, Paper, Select, Table, Text, TextInput, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { errorConsulta } from '../tesoreria/comun';

export interface CorreoEnviado { id: string; tipo: string; destinatario: string; asunto: string; estado: 'ENVIADO' | 'ERROR'; error: string | null; leidoEn: string | null; enviadoEn: string }
export const TIPOS_CORREO = [
  { value: 'COMPROBANTE', label: 'Comprobante' }, { value: 'RECIBO', label: 'Recibo' }, { value: 'RESUMEN_CUENTA', label: 'Resumen de cuenta' },
  { value: 'INFORME', label: 'Informe programado' }, { value: 'PRUEBA', label: 'Prueba' },
];
/** E124: Prueba e Informe solo los ve quien configura el correo (el servidor los oculta a los demás). */
export const tiposCorreoVisibles = (configura: boolean) => (configura ? TIPOS_CORREO : TIPOS_CORREO.filter((t) => t.value !== 'PRUEBA' && t.value !== 'INFORME'));
const ZONA = 'America/Argentina/Buenos_Aires';
/** Fecha (y hora) en la zona argentina: un mail de las 23 no aparece con la fecha del día siguiente. */
const fechaAR = (s: string) => new Date(s).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: ZONA });
const hora = (s: string) => new Date(s).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', timeZone: ZONA });

/** E117: registro de los mails que salieron por la configuración de la empresa. */
export function CorreosEnviadosPage() {
  const [f, setF] = useState<{ tipo: string | null; desde: string; hasta: string }>({ tipo: null, desde: '', hasta: '' });
  const [pagina, setPagina] = useState(1);
  const { puede } = useAuth();
  const q = useQuery({ queryKey: ['/correo/enviados', f, pagina], queryFn: () => api<{ items: CorreoEnviado[]; total: number }>('/correo/enviados', { query: { ...f, pagina } }) });
  const total = q.data?.total ?? 0;
  const cambiar = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setPagina(1); };
  return (
    <Paper withBorder p="md" radius="md">
      <Title order={3} mb="md">Correos enviados</Title>
      <Group align="flex-end" mb="md">
        <Select label="Tipo" w={200} clearable data={tiposCorreoVisibles(puede('correo.configurar'))} value={f.tipo} onChange={(v) => cambiar({ tipo: v })} />
        <TextInput label="Desde" type="date" value={f.desde} onChange={(e) => cambiar({ desde: e.currentTarget.value })} />
        <TextInput label="Hasta" type="date" value={f.hasta} onChange={(e) => cambiar({ hasta: e.currentTarget.value })} />
      </Group>
      {errorConsulta(q.error)}
      <Table withTableBorder striped>
        <Table.Thead><Table.Tr><Table.Th>Fecha</Table.Th><Table.Th>Tipo</Table.Th><Table.Th>Destinatario</Table.Th><Table.Th>Asunto</Table.Th><Table.Th>Estado</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {(q.data?.items ?? []).map((c) => (
            <Table.Tr key={c.id}>
              <Table.Td>{fechaAR(c.enviadoEn)} {hora(c.enviadoEn)}</Table.Td>
              <Table.Td>{TIPOS_CORREO.find((t) => t.value === c.tipo)?.label ?? c.tipo}</Table.Td>
              <Table.Td>{c.destinatario}</Table.Td>
              <Table.Td>{c.asunto}</Table.Td>
              <Table.Td>
                {c.estado === 'ERROR' ? <Badge color="red" size="sm">Error</Badge> : <Badge color="green" size="sm">Enviado</Badge>}
                {c.error && <Text size="xs" c="red">{c.error}</Text>}
                {c.leidoEn && <Text size="xs" c="dimmed">{`Leído ${fechaAR(c.leidoEn)} ${hora(c.leidoEn)}`}</Text>}
              </Table.Td>
            </Table.Tr>
          ))}
          {q.data && !q.data.items.length && <Table.Tr><Table.Td colSpan={5}><Text c="dimmed" size="sm">No hay correos en el período</Text></Table.Td></Table.Tr>}
        </Table.Tbody>
      </Table>
      {total > 50 && (
        <Group justify="flex-end" mt="sm">
          <Button size="xs" variant="default" disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>Anterior</Button>
          <Text size="sm">{`Página ${pagina} de ${Math.ceil(total / 50)}`}</Text>
          <Button size="xs" variant="default" disabled={pagina * 50 >= total} onClick={() => setPagina(pagina + 1)}>Siguiente</Button>
        </Group>
      )}
    </Paper>
  );
}
